import { collectBins, collectChecksums, createGitHubSource, resolveRelease, SKIP_THRESHOLD, UpstreamError } from "@/src/bump";
import { SkipReason } from "@/src/types";
import { describe, expect, test } from "bun:test";
import { emptyMeta, EXTRA_ASSETS, expectedEntry, makeFetch, makeRelease, makeSource, makeVerification, PLATFORM_ASSETS, TAG, VERSION } from "./fixtures";

const LATEST_URL = "https://api.github.com/repos/vale-cli/vale/releases/latest";

describe("collectChecksums", () => {
  test("ignores URI subjects and assets outside the 6 platform archives", () => {
    const checksums = collectChecksums(makeVerification().verificationResult.statement.subject);

    expect(Object.keys(checksums).sort()).toEqual(Object.keys(expectedEntry().bins).sort());
  });
});

describe("collectBins", () => {
  test("skips platform archives without an attested checksum", () => {
    const checksums = collectChecksums(makeVerification(PLATFORM_ASSETS.slice(1)).verificationResult.statement.subject);
    const bins = collectBins(makeRelease().assets, checksums);

    expect(Object.keys(bins)).toHaveLength(5);
    expect(bins["Linux_64-bit"]).toBeUndefined();
  });
});

describe("resolveRelease", () => {
  test("returns a ready entry when the release carries extra assets", async () => {
    const resolution = await resolveRelease(emptyMeta(), makeSource());

    expect(resolution).toEqual({ kind: "ready", tag: TAG, version: VERSION, entry: expectedEntry() });
  });

  test("returns published when the tag already has bins", async () => {
    const resolution = await resolveRelease({ versions: { [TAG]: expectedEntry() } }, makeSource({ verifyError: new Error("must not verify") }));

    expect(resolution).toEqual({ kind: "published", tag: TAG });
  });

  test.each([
    { count: SKIP_THRESHOLD, kind: "quarantined" },
    { count: SKIP_THRESHOLD + 2, kind: "quarantined" },
    { count: SKIP_THRESHOLD - 1, kind: "ready" },
  ])("returns $kind with skip_count $count", async ({ count, kind }) => {
    const meta = { versions: { [TAG]: { skip: SkipReason.UNVERIFIED, skip_count: count } } };
    const resolution = await resolveRelease(meta, makeSource());

    expect(resolution.kind).toBe(kind as typeof resolution.kind);
  });

  test.each([
    { name: "first attempt", previous: undefined, expected: 1 },
    { name: "retry", previous: 1, expected: 2 },
  ])("records an unverified failure on the $name", async ({ previous, expected }) => {
    const meta = previous === undefined ? emptyMeta() : { versions: { [TAG]: { skip: SkipReason.INCOMPLETE, skip_count: previous } } };
    const resolution = await resolveRelease(meta, makeSource({ verifyError: new Error("attestation not found") }));

    expect(resolution).toMatchObject({ kind: "failed", tag: TAG, entry: { skip: SkipReason.UNVERIFIED, skip_count: expected } });
    expect(resolution.kind === "failed" && resolution.message).toContain("attestation not found");
  });

  test.each([
    { name: "attestation", source: makeSource({ verification: makeVerification([...PLATFORM_ASSETS.slice(0, 5), ...EXTRA_ASSETS]) }) },
    { name: "release assets", source: makeSource({ release: makeRelease([...PLATFORM_ASSETS.slice(0, 5), ...EXTRA_ASSETS]) }) },
  ])("records an incomplete failure when a platform archive is missing from the $name", async ({ source }) => {
    const resolution = await resolveRelease(emptyMeta(), source);

    expect(resolution).toMatchObject({ kind: "failed", tag: TAG, entry: { skip: SkipReason.INCOMPLETE, skip_count: 1 } });
  });

  test("propagates upstream errors", async () => {
    const promise = resolveRelease(emptyMeta(), makeSource({ releaseError: new UpstreamError("down") }));

    await expect(promise).rejects.toBeInstanceOf(UpstreamError);
  });
});

describe("createGitHubSource", () => {
  test("sends the token as a bearer token", async () => {
    let headers: HeadersInit | undefined;
    const fetchFn = (async (_url: string, init?: RequestInit) => {
      headers = init?.headers;

      return Response.json(makeRelease());
    }) as unknown as typeof fetch;

    const release = await createGitHubSource(fetchFn, "secret").getLatestRelease();

    expect(release.tag_name).toBe(TAG);
    expect(headers).toMatchObject({ Authorization: "Bearer secret" });
  });

  test.each([
    { status: 401 },
    { status: 403 },
    { status: 404 },
    { status: 500 },
    { status: 502 },
  ])("throws an upstream error on HTTP $status", async ({ status }) => {
    const source = createGitHubSource(makeFetch({ [LATEST_URL]: new Response("", { status }) }), "");

    await expect(source.getLatestRelease()).rejects.toThrow(`Failed to get the latest Vale release: ${status}`);
  });

  test("throws an upstream error when the API is unreachable", async () => {
    const source = createGitHubSource(makeFetch({ [LATEST_URL]: new TypeError("fetch failed") }), "");

    await expect(source.getLatestRelease()).rejects.toBeInstanceOf(UpstreamError);
  });
});
