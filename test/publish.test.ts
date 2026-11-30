import { type ReleaseSource, SKIP_THRESHOLD, UpstreamError } from "@/src/bump";
import { publish } from "@/src/publish";
import { ArtifactMismatchError } from "@/src/registry";
import { SkipReason } from "@/src/types";
import { describe, expect, test } from "bun:test";
import { expectedEntry, makeFetch, makeLogger, makeRelease, makeRunner, makeSource, makeStore, type MemoryStore, PLATFORM_ASSETS, publishedBundle, publishedRoutes, type Route, TAG, VERSION } from "./fixtures";

const PUBLISH = "pnpm publish --access public --provenance --no-git-checks";
const ADD = "git add meta.json package.json";
const BUMP_COMMIT = `git commit -m Bump: ${VERSION}`;
const PUSH = "git push";
const REBASE = "git pull --rebase";

type SetupOptions = { store?: MemoryStore; source?: ReleaseSource; failing?: string[]; failingOnce?: string[]; routes?: Record<string, Route> };

function setup(options: SetupOptions = {}) {
  const deps = {
    source: options.source ?? makeSource(),
    store: options.store ?? makeStore(),
    run: makeRunner(options.failing, options.failingOnce),
    fetch: makeFetch(options.routes),
    log: makeLogger(),
  };

  return { deps, run: () => publish(deps) };
}

describe("publish", () => {
  test("publishes a new release, then pushes the bump commit", async () => {
    const { deps, run } = setup();

    expect(await run()).toEqual({ status: "published", tag: TAG });
    expect(deps.run.calls).toEqual([ADD, BUMP_COMMIT, PUBLISH, PUSH]);
    expect(deps.store.meta.versions[TAG]).toEqual(expectedEntry());
    expect(deps.store.pkg.version).toBe(VERSION);
  });

  test("does nothing when the release is already recorded", async () => {
    const { deps, run } = setup({ store: makeStore({ versions: { [TAG]: expectedEntry() } }) });

    expect(await run()).toEqual({ status: "up-to-date", tag: TAG });
    expect(deps.run.calls).toEqual([]);
    expect(deps.store.writes).toEqual([]);
  });

  test("warns without failing when the release is quarantined", async () => {
    const { deps, run } = setup({ store: makeStore({ versions: { [TAG]: { skip: SkipReason.UNVERIFIED, skip_count: SKIP_THRESHOLD } } }) });

    expect(await run()).toEqual({ status: "quarantined", tag: TAG });
    expect(deps.run.calls).toEqual([]);
    expect(deps.log.lines).toEqual([`warning: Release ${TAG} is skipped after ${SKIP_THRESHOLD} failed attempts.`]);
  });

  test("writes nothing when the upstream is unreachable", async () => {
    const { deps, run } = setup({ source: makeSource({ releaseError: new UpstreamError("down") }) });

    await expect(run()).rejects.toBeInstanceOf(UpstreamError);
    expect(deps.run.calls).toEqual([]);
    expect(deps.store.writes).toEqual([]);
  });

  test.each([
    { name: "verification failure", source: makeSource({ verifyError: new Error("no attestation") }), reason: SkipReason.UNVERIFIED },
    { name: "missing platform archive", source: makeSource({ release: makeRelease(PLATFORM_ASSETS.slice(0, 5)) }), reason: SkipReason.INCOMPLETE },
  ])("persists the retry counter on a $name without publishing", async ({ source, reason }) => {
    const store = makeStore({ versions: { [TAG]: { skip: SkipReason.UNVERIFIED, skip_count: 1 } } });
    const { deps, run } = setup({ source, store });

    expect(await run()).toMatchObject({ status: "failed", tag: TAG });
    expect(deps.store.meta.versions[TAG]).toEqual({ skip: reason, skip_count: 2 });
    expect(deps.store.pkg.version).toBe("3.17.1");
    expect(deps.store.writes).toEqual(["meta.json"]);
    expect(deps.run.calls).toEqual([ADD, `git commit -m Recorded failed attempt 2 for ${TAG}.`, PUSH]);
    expect(deps.log.lines[0]).toStartWith("error: ");
  });

  test("still reports the failure when its record cannot be pushed", async () => {
    const { deps, run } = setup({ source: makeSource({ verifyError: new Error("no attestation") }), failing: [PUSH] });

    await expect(run()).rejects.toThrow(`${PUSH} failed`);
    expect(deps.log.lines[0]).toContain("no attestation");
  });

  test("rebases and retries once when the push is rejected", async () => {
    const { deps, run } = setup({ failingOnce: [PUSH] });

    expect(await run()).toEqual({ status: "published", tag: TAG });
    expect(deps.run.calls).toEqual([ADD, BUMP_COMMIT, PUBLISH, PUSH, REBASE, PUSH]);
  });

  test("recovers a release that reached npm but whose push failed", async () => {
    const first = setup({ failing: [PUSH] });

    await expect(first.run()).rejects.toThrow(`${PUSH} failed`);
    expect(first.deps.run.calls).toEqual([ADD, BUMP_COMMIT, PUBLISH, PUSH, REBASE, PUSH]);

    // The runner is discarded with the unpushed commit, so the next run
    // starts again from the metadata on the remote branch.
    const second = setup({ routes: publishedRoutes() });

    expect(await second.run()).toEqual({ status: "reconciled", tag: TAG });
    expect(second.deps.run.calls).toEqual([ADD, BUMP_COMMIT, PUSH]);
    expect(second.deps.store.meta.versions[TAG]).toEqual(expectedEntry());
    expect(second.deps.store.pkg.version).toBe(VERSION);
  });

  test("refuses to record a release when npm holds a different build of the version", async () => {
    const published = expectedEntry();

    published.bins["Linux_arm64"].checksum = "0000";

    const { deps, run } = setup({ routes: publishedRoutes(publishedBundle(published)) });

    await expect(run()).rejects.toBeInstanceOf(ArtifactMismatchError);
    expect(deps.run.calls).toEqual([]);
    expect(deps.store.writes).toEqual([]);
  });

  test("does not push when npm publish fails", async () => {
    const { deps, run } = setup({ failing: [PUBLISH] });

    await expect(run()).rejects.toThrow(`${PUBLISH} failed`);
    expect(deps.run.calls).toEqual([ADD, BUMP_COMMIT, PUBLISH]);
  });
});
