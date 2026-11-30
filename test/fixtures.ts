import type { ReleaseSource } from "@/src/bump";
import type { Logger, PackageFile, Runner, Store } from "@/src/publish";
import { platformMap } from "@/src/shared";
import type { MetaFile, NamedSubject, Release, ReleaseAsset, Success, UpstreamAsset, UriSubject, VerificationResult } from "@/src/types";
import { Header } from "tar";
import { gzipSync } from "node:zlib";

export const TAG = "v3.28.1";
export const VERSION = "3.28.1";
export const PACKAGE_NAME = "@vvago/vale";
export const MANIFEST_URL = "https://registry.npmjs.org/%40vvago%2Fvale/3.28.1";
export const TARBALL_URL = "https://registry.npmjs.org/@vvago/vale/-/vale-3.28.1.tgz";

export const PLATFORMS = Object.values(platformMap);

export function assetName(platform: UpstreamAsset, version = VERSION): string {
  return `vale_${version}_${platform}.${platform.startsWith("Windows") ? "zip" : "tar.gz"}`;
}

export function checksumOf(name: string): string {
  return `sha256-of-${name}`;
}

export function urlOf(name: string): string {
  return `https://api.github.com/repos/vale-cli/vale/releases/assets/${name}`;
}

export const PLATFORM_ASSETS = PLATFORMS.map((platform) => assetName(platform));

// Assets attached to Vale releases from 3.26.0 onward that this package does not ship.
export const EXTRA_ASSETS = [`vale_${VERSION}_checksums.txt`, `vale_${VERSION}_wasm.tar.gz`, "grammar-bash.zip", "grammar-python.zip"];

export function makeAsset(name: string): ReleaseAsset {
  return { name, url: urlOf(name), size: name.length * 1000 } as ReleaseAsset;
}

export function makeRelease(names: string[] = [...PLATFORM_ASSETS, ...EXTRA_ASSETS], tag = TAG): Release {
  return { tag_name: tag, assets: names.map(makeAsset) } as Release;
}

export function makeVerification(names: string[] = [...PLATFORM_ASSETS, ...EXTRA_ASSETS]): VerificationResult {
  const subjects: Array<NamedSubject | UriSubject> = names.map((name) => ({ name, digest: { sha256: checksumOf(name) } }));

  subjects.push({ uri: "pkg:github/vale-cli/vale@v3.28.1", digest: { sha: "abc123" } });

  return { verificationResult: { statement: { subject: subjects } } } as VerificationResult;
}

export function expectedEntry(): Success {
  const bins = Object.fromEntries(PLATFORMS.map((platform) => {
    const name = assetName(platform);

    return [platform, { url: urlOf(name), checksum: checksumOf(name), size: name.length * 1000 }];
  }));

  return { skip: false, bins } as Success;
}

export function makeSource(options: { release?: Release; verification?: VerificationResult; verifyError?: Error; releaseError?: Error } = {}): ReleaseSource {
  return {
    async getLatestRelease() {
      if (options.releaseError) {
        throw options.releaseError;
      }

      return options.release ?? makeRelease();
    },
    async verifyRelease() {
      if (options.verifyError) {
        throw options.verifyError;
      }

      return options.verification ?? makeVerification();
    },
  };
}

export function emptyMeta(): MetaFile {
  return { versions: {} };
}

export type MemoryStore = Store & { meta: MetaFile; pkg: PackageFile; writes: string[] };

export function makeStore(meta: MetaFile = emptyMeta(), pkg: PackageFile = { name: PACKAGE_NAME, version: "3.17.1" }): MemoryStore {
  const store: MemoryStore = {
    meta: structuredClone(meta),
    pkg: structuredClone(pkg),
    writes: [],
    readMeta: () => structuredClone(store.meta),
    writeMeta(next) {
      store.meta = structuredClone(next);
      store.writes.push("meta.json");
    },
    readPackage: () => structuredClone(store.pkg),
    writePackage(next) {
      store.pkg = structuredClone(next);
      store.writes.push("package.json");
    },
  };

  return store;
}

export type RecordingRunner = Runner & { calls: string[] };

// Rejects every call whose rendered command line is listed in `failing`, and
// only the first call of each line listed in `failingOnce`.
export function makeRunner(failing: string[] = [], failingOnce: string[] = []): RecordingRunner {
  const calls: string[] = [];
  const runner = (async (command: string, args: string[]) => {
    const line = [command, ...args].join(" ");
    const isFirst = !calls.includes(line);

    calls.push(line);

    if (failing.includes(line) || (isFirst && failingOnce.includes(line))) {
      throw new Error(`${line} failed`);
    }
  }) as RecordingRunner;

  runner.calls = calls;

  return runner;
}

export type RecordingLogger = Logger & { lines: string[] };

export function makeLogger(): RecordingLogger {
  const lines: string[] = [];

  return {
    lines,
    notice: (message) => lines.push(`notice: ${message}`),
    warning: (message) => lines.push(`warning: ${message}`),
    error: (message) => lines.push(`error: ${message}`),
  };
}

export type Route = Response | Error | (() => Response);

export function makeFetch(routes: Record<string, Route> = {}): typeof fetch & { requests: string[] } {
  const requests: string[] = [];
  const fetchFn = (async (input: string | URL | Request) => {
    const url = String(input);
    const route = routes[url];

    requests.push(url);

    if (route instanceof Error) {
      throw route;
    }

    if (typeof route === "function") {
      return route();
    }

    return route ?? new Response("Not Found", { status: 404, statusText: "Not Found" });
  }) as typeof fetch & { requests: string[] };

  fetchFn.requests = requests;

  return fetchFn;
}

export function makeTarball(files: Record<string, string>): Uint8Array {
  const blocks: Buffer[] = [];

  for (const [path, content] of Object.entries(files)) {
    const body = Buffer.from(content);
    const header = Buffer.alloc(512);

    new Header({ path, mode: 0o644, size: body.length, mtime: new Date(0), type: "File" }).encode(header, 0);
    blocks.push(header, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }

  blocks.push(Buffer.alloc(1024));

  return new Uint8Array(gzipSync(Buffer.concat(blocks)));
}

export function publishedBundle(entry: Success = expectedEntry()): string {
  return `var meta_default = { versions: ${JSON.stringify({ [TAG]: entry }, null, 2)} };\n`;
}

// Routes for an npm registry that already holds the version with `bundle` as
// its built entry point.
export function publishedRoutes(bundle: string = publishedBundle()): Record<string, Route> {
  return {
    [MANIFEST_URL]: () => Response.json({ name: PACKAGE_NAME, version: VERSION, dist: { tarball: TARBALL_URL } }),
    [TARBALL_URL]: () => new Response(makeTarball({ "package/package.json": "{}", "package/dist/index.cjs": bundle })),
  };
}
