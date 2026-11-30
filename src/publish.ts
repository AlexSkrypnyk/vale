import { createGitHubSource, errorMessage, type ReleaseSource, resolveRelease } from "@/src/bump";
import { getPublishState } from "@/src/registry";
import type { MetaFile } from "@/src/types";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

export type PackageFile = { name: string; version: string; [key: string]: unknown };

export type Store = {
  readMeta(): MetaFile;
  writeMeta(meta: MetaFile): void;
  readPackage(): PackageFile;
  writePackage(pkg: PackageFile): void;
};

// Rejects when the command exits with a non-zero status.
export type Runner = (command: string, args: string[]) => Promise<void>;

export type Logger = {
  notice(message: string): void;
  warning(message: string): void;
  error(message: string): void;
};

export type Deps = {
  source: ReleaseSource;
  store: Store;
  run: Runner;
  fetch: typeof fetch;
  log: Logger;
};

export type Outcome =
  | { status: "up-to-date"; tag: string }
  | { status: "quarantined"; tag: string }
  | { status: "failed"; tag: string; message: string }
  | { status: "published"; tag: string }
  | { status: "reconciled"; tag: string };

const PERSISTED_FILES = ["meta.json", "package.json"];

async function commit(run: Runner, message: string): Promise<void> {
  await run("git", ["add", ...PERSISTED_FILES]);
  await run("git", ["commit", "-m", message]);
}

async function push(deps: Deps): Promise<void> {
  try {
    await deps.run("git", ["push"]);
  }
  catch (error) {
    deps.log.warning(`Push rejected, rebasing onto the remote branch: ${errorMessage(error)}`);
    await deps.run("git", ["pull", "--rebase"]);
    await deps.run("git", ["push"]);
  }
}

export async function publish(deps: Deps): Promise<Outcome> {
  const meta = deps.store.readMeta();
  const resolution = await resolveRelease(meta, deps.source);
  const { tag } = resolution;

  if (resolution.kind === "published") {
    deps.log.notice(`Release ${tag} is already published.`);

    return { status: "up-to-date", tag };
  }

  if (resolution.kind === "quarantined") {
    deps.log.warning(`Release ${tag} is skipped after ${resolution.entry.skip_count} failed attempts.`);

    return { status: "quarantined", tag };
  }

  if (resolution.kind === "failed") {
    deps.log.error(resolution.message);
    meta.versions[tag] = resolution.entry;
    deps.store.writeMeta(meta);
    await commit(deps.run, `Recorded failed attempt ${resolution.entry.skip_count} for ${tag}.`);
    await push(deps);

    return { status: "failed", tag, message: resolution.message };
  }

  const pkg = deps.store.readPackage();
  const state = await getPublishState(pkg.name, tag, resolution.version, resolution.entry, deps.fetch);

  meta.versions[tag] = resolution.entry;
  deps.store.writeMeta(meta);
  deps.store.writePackage({ ...pkg, version: resolution.version });
  await commit(deps.run, `Bump: ${resolution.version}`);

  if (state === "absent") {
    await deps.run("pnpm", ["publish", "--access", "public", "--provenance", "--no-git-checks"]);
  }
  else {
    deps.log.notice(`${pkg.name}@${resolution.version} is already on npm and matches ${tag}; recording it without republishing.`);
  }

  await push(deps);

  return { status: state === "absent" ? "published" : "reconciled", tag };
}

function writeJson(path: string, data: unknown): void {
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
}

export function createFileStore(dir = "."): Store {
  return {
    readMeta: () => JSON.parse(readFileSync(`${dir}/meta.json`, "utf-8")),
    writeMeta: (meta) => writeJson(`${dir}/meta.json`, meta),
    readPackage: () => JSON.parse(readFileSync(`${dir}/package.json`, "utf-8")),
    writePackage: (pkg) => writeJson(`${dir}/package.json`, pkg),
  };
}

export const run: Runner = (command, args) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit" });

    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`${command} ${args.join(" ")} exited with ${code}`))));
  });

// Messages are printed as GitHub Actions workflow commands, so they show up
// as annotations on the run summary.
export const githubLogger: Logger = {
  notice: (message) => console.log(`::notice::${message}`),
  warning: (message) => console.log(`::warning::${message}`),
  error: (message) => console.log(`::error::${message}`),
};

if (import.meta.main) {
  try {
    const outcome = await publish({ source: createGitHubSource(), store: createFileStore(), run, fetch, log: githubLogger });

    process.exitCode = outcome.status === "failed" ? 1 : 0;
  }
  catch (error) {
    githubLogger.error(errorMessage(error));
    process.exitCode = 1;
  }
}
