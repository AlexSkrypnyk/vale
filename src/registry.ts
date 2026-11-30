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

export function findMissingBins(source: string, entry: Success): string[] {
  return Object.entries(entry.bins)
    .filter(([, bin]) => !source.includes(bin.checksum) || !source.includes(bin.url))
    .map(([platform]) => platform);
}

// Throws when the version exists on npm but was built from other binaries,
// because npm never allows a published version to be replaced.
export async function getPublishState(name: string, version: string, entry: Success, fetchFn: typeof fetch = fetch): Promise<PublishState> {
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

  const missing = findMissingBins(source, entry);

  if (missing.length > 0) {
    throw new ArtifactMismatchError(`${name}@${version} on npm does not match the release binaries for: ${missing.join(", ")}.`);
  }

  return "matching";
}
