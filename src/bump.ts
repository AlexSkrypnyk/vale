import { platformMap } from "@/src/shared";
import {
  Binary,
  Failure,
  MetaFile,
  NamedSubject,
  Release,
  ReleaseAsset,
  SkipReason,
  Success,
  UpstreamAsset,
  UriSubject,
  VerificationResult,
} from "@/src/types";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const ASSET_REGEX = /^vale_[^_]+_(.+?)\.(?:tar\.gz|zip)$/;
const LATEST_RELEASE_URL = "https://api.github.com/repos/vale-cli/vale/releases/latest";
const VALID_ARCH = new Set<string>(Object.values(platformMap));

// Maximum number of failed attempts on a release before it is skipped.
export const SKIP_THRESHOLD = 3;

export class UpstreamError extends Error {
  override name = "UpstreamError";
}

export type ReleaseSource = {
  getLatestRelease(): Promise<Release>;
  verifyRelease(tag: string): Promise<VerificationResult>;
};

export type Resolution =
  | { kind: "published"; tag: string }
  | { kind: "quarantined"; tag: string; entry: Failure }
  | { kind: "failed"; tag: string; entry: Failure; message: string }
  | { kind: "ready"; tag: string; version: string; entry: Success };

function toVersion(tag: string): string {
  return tag.replace(/^v/, "");
}

function platformOf(name: string): UpstreamAsset | null {
  const match = name.match(ASSET_REGEX);

  if (!match || !VALID_ARCH.has(match[1])) {
    return null;
  }

  return match[1] as UpstreamAsset;
}

function fail(previous: Failure | undefined, reason: SkipReason): Failure {
  return { skip: reason, skip_count: (previous?.skip_count ?? 0) + 1 };
}

// Releases also carry assets this package does not ship, such as the wasm
// build and grammars, so only the 6 platform archives are collected.
export function collectChecksums(subjects: Array<NamedSubject | UriSubject>): Partial<Record<UpstreamAsset, string>> {
  const checksums: Partial<Record<UpstreamAsset, string>> = {};

  for (const subject of subjects) {
    if (!("name" in subject)) {
      continue;
    }

    const platform = platformOf(subject.name);

    if (platform) {
      checksums[platform] = subject.digest.sha256;
    }
  }

  return checksums;
}

export function collectBins(assets: ReleaseAsset[], checksums: Partial<Record<UpstreamAsset, string>>): Partial<Record<UpstreamAsset, Binary>> {
  const bins: Partial<Record<UpstreamAsset, Binary>> = {};

  for (const asset of assets) {
    const platform = platformOf(asset.name);

    if (platform && checksums[platform]) {
      bins[platform] = { url: asset.url, checksum: checksums[platform], size: asset.size };
    }
  }

  return bins;
}

export async function resolveRelease(meta: MetaFile, source: ReleaseSource): Promise<Resolution> {
  const release = await source.getLatestRelease();
  const tag = release.tag_name;
  const existing = meta.versions[tag];

  if (existing?.skip === false) {
    return { kind: "published", tag };
  }

  const previous = existing as Failure | undefined;

  if (previous && previous.skip_count >= SKIP_THRESHOLD) {
    return { kind: "quarantined", tag, entry: previous };
  }

  let verification: VerificationResult;

  try {
    verification = await source.verifyRelease(tag);
  }
  catch (error) {
    return { kind: "failed", tag, entry: fail(previous, SkipReason.UNVERIFIED), message: `Verification failed on release ${tag}: ${errorMessage(error)}` };
  }

  const checksums = collectChecksums(verification.verificationResult.statement.subject);

  if (Object.keys(checksums).length !== VALID_ARCH.size) {
    return { kind: "failed", tag, entry: fail(previous, SkipReason.INCOMPLETE), message: `Attestation of release ${tag} lacks platform archives. Collected: ${JSON.stringify(checksums)}` };
  }

  const bins = collectBins(release.assets, checksums);

  if (Object.keys(bins).length !== VALID_ARCH.size) {
    return { kind: "failed", tag, entry: fail(previous, SkipReason.INCOMPLETE), message: `Release ${tag} lacks platform archives. Collected: ${JSON.stringify(bins)}` };
  }

  return { kind: "ready", tag, version: toVersion(tag), entry: { skip: false, bins: bins as Success["bins"] } };
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createGitHubSource(fetchFn: typeof fetch = fetch, token = process.env.GITHUB_TOKEN): ReleaseSource {
  const execFileAsync = promisify(execFile);

  return {
    async getLatestRelease() {
      const headers: Record<string, string> = { Accept: "application/vnd.github+json" };

      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      let res: Response;

      try {
        res = await fetchFn(LATEST_RELEASE_URL, { headers });
      }
      catch (error) {
        throw new UpstreamError(`Failed to reach the GitHub API: ${errorMessage(error)}`);
      }

      if (!res.ok) {
        throw new UpstreamError(`Failed to get the latest Vale release: ${res.status} ${res.statusText}`);
      }

      return (await res.json()) as Release;
    },

    async verifyRelease(tag) {
      const { stdout } = await execFileAsync("gh", ["release", "verify", tag, "-R", "vale-cli/vale", "--format", "json"]);

      return JSON.parse(stdout) as VerificationResult;
    },
  };
}
