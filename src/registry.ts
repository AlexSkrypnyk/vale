import { errorMessage, UpstreamError } from "@/src/bump";
import type { Success } from "@/src/types";
import { Parser, type ReadEntry } from "tar";

const REGISTRY_URL = "https://registry.npmjs.org";

// tsdown bundles meta.json into this file, so it carries the published bins.
export const PUBLISHED_ENTRY = "package/dist/index.cjs";

export type PublishState = "absent" | "matching";

export class ArtifactMismatchError extends Error {
  override name = "ArtifactMismatchError";
}

async function request(fetchFn: typeof fetch, url: string): Promise<Response> {
  try {
    return await fetchFn(url);
  }
  catch (error) {
    throw new UpstreamError(`Failed to reach ${url}: ${errorMessage(error)}`);
  }
}

export async function getTarballUrl(name: string, version: string, fetchFn: typeof fetch = fetch): Promise<string | null> {
  const res = await request(fetchFn, `${REGISTRY_URL}/${encodeURIComponent(name)}/${encodeURIComponent(version)}`);

  if (res.status === 404) {
    return null;
  }

  if (!res.ok) {
    throw new UpstreamError(`Failed to look up ${name}@${version} on npm: ${res.status} ${res.statusText}`);
  }

  const manifest = (await res.json()) as { dist?: { tarball?: string } };

  if (!manifest.dist?.tarball) {
    throw new UpstreamError(`npm manifest of ${name}@${version} has no tarball URL.`);
  }

  return manifest.dist.tarball;
}

export function readTarballFile(tarball: Uint8Array, path: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let found = false;

    const parser = new Parser({
      onReadEntry(entry: ReadEntry) {
        if (entry.path !== path) {
          entry.resume();

          return;
        }

        found = true;
        entry.on("data", (chunk: Buffer) => chunks.push(chunk));
      },
    });

    parser.on("error", reject);
    parser.on("end", () => resolve(found ? Buffer.concat(chunks).toString("utf-8") : null));
    parser.end(Buffer.from(tarball));
  });
}

// The bundle embeds meta.json as JSON text, so the object that follows the
// quoted tag parses as the version entry. Returns null when it does not.
export function extractVersionEntry(source: string, tag: string): Partial<Success> | null {
  const key = source.indexOf(`${JSON.stringify(tag)}:`);
  const start = key === -1 ? -1 : source.indexOf("{", key);

  if (start === -1) {
    return null;
  }

  let depth = 0;

  for (let i = start; i < source.length; i++) {
    if (source[i] === "{") {
      depth++;
    }
    else if (source[i] === "}" && --depth === 0) {
      try {
        return JSON.parse(source.slice(start, i + 1));
      }
      catch {
        return null;
      }
    }
  }

  return null;
}

export function findMismatchedBins(source: string, tag: string, entry: Success): string[] {
  const published = extractVersionEntry(source, tag)?.bins;

  return Object.entries(entry.bins)
    .filter(([platform, bin]) => {
      const candidate = published?.[platform as keyof Success["bins"]];

      return candidate?.url !== bin.url || candidate?.checksum !== bin.checksum || candidate?.size !== bin.size;
    })
    .map(([platform]) => platform);
}

// Throws when the version exists on npm but was built from other binaries,
// because npm never allows a published version to be replaced.
export async function getPublishState(name: string, tag: string, version: string, entry: Success, fetchFn: typeof fetch = fetch): Promise<PublishState> {
  const tarballUrl = await getTarballUrl(name, version, fetchFn);

  if (tarballUrl === null) {
    return "absent";
  }

  const res = await request(fetchFn, tarballUrl);

  if (!res.ok) {
    throw new UpstreamError(`Failed to download ${tarballUrl}: ${res.status} ${res.statusText}`);
  }

  const source = await readTarballFile(new Uint8Array(await res.arrayBuffer()), PUBLISHED_ENTRY);

  if (source === null) {
    throw new ArtifactMismatchError(`${name}@${version} on npm has no ${PUBLISHED_ENTRY}.`);
  }

  const mismatched = findMismatchedBins(source, tag, entry);

  if (mismatched.length > 0) {
    throw new ArtifactMismatchError(`${name}@${version} on npm does not match the release binaries for: ${mismatched.join(", ")}.`);
  }

  return "matching";
}
