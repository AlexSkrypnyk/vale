import { UpstreamError } from "@/src/bump";
import { ArtifactMismatchError, findMismatchedBins, getPublishState, getTarballUrl, PUBLISHED_ENTRY, readTarballFile } from "@/src/registry";
import { describe, expect, test } from "bun:test";
import { expectedEntry, makeFetch, makeTarball, MANIFEST_URL, PACKAGE_NAME, publishedBundle, publishedRoutes, TAG, TARBALL_URL, VERSION } from "./fixtures";

describe("readTarballFile", () => {
  test("returns the content of the requested entry", async () => {
    const tarball = makeTarball({ "package/package.json": "{}", [PUBLISHED_ENTRY]: "x".repeat(1500) });

    expect(await readTarballFile(tarball, PUBLISHED_ENTRY)).toBe("x".repeat(1500));
  });

  test("returns null when the entry is absent", async () => {
    expect(await readTarballFile(makeTarball({ "package/package.json": "{}" }), PUBLISHED_ENTRY)).toBeNull();
  });
});

describe("findMismatchedBins", () => {
  test("returns nothing when every platform matches", () => {
    expect(findMismatchedBins(publishedBundle(), TAG, expectedEntry())).toEqual([]);
  });

  test("ignores entries of other versions in the bundle", () => {
    const bundle = `var meta = { versions: ${JSON.stringify({ "v3.17.1": { skip: false, bins: {} }, [TAG]: expectedEntry() })} };`;

    expect(findMismatchedBins(bundle, TAG, expectedEntry())).toEqual([]);
  });

  test.each([
    { field: "checksum" as const, value: "something-else" },
    { field: "url" as const, value: "something-else" },
    { field: "size" as const, value: 1 },
  ])("reports platforms whose $field differs", ({ field, value }) => {
    const published = expectedEntry();

    Object.assign(published.bins["macOS_arm64"], { [field]: value });

    expect(findMismatchedBins(publishedBundle(published), TAG, expectedEntry())).toEqual(["macOS_arm64"]);
  });

  test("reports platforms whose checksums were swapped", () => {
    const published = expectedEntry();
    const linux = published.bins["Linux_64-bit"].checksum;

    published.bins["Linux_64-bit"].checksum = published.bins["Windows_64-bit"].checksum;
    published.bins["Windows_64-bit"].checksum = linux;

    expect(findMismatchedBins(publishedBundle(published), TAG, expectedEntry())).toEqual(["Linux_64-bit", "Windows_64-bit"]);
  });

  test.each([
    { name: "has no entry for the tag", bundle: `var meta = { versions: {} };` },
    { name: "has an unparsable entry", bundle: `var meta = { versions: { "${TAG}": { skip: false, bins: {} } } };` },
    { name: "has an unterminated entry", bundle: `var meta = { versions: { "${TAG}": { "skip": false` },
  ])("reports every platform when the bundle $name", ({ bundle }) => {
    expect(findMismatchedBins(bundle, TAG, expectedEntry())).toHaveLength(6);
  });
});

describe("getTarballUrl", () => {
  test("returns null when the version is not on npm", async () => {
    expect(await getTarballUrl(PACKAGE_NAME, VERSION, makeFetch())).toBeNull();
  });

  test("returns the tarball URL of a published version", async () => {
    expect(await getTarballUrl(PACKAGE_NAME, VERSION, makeFetch(publishedRoutes()))).toBe(TARBALL_URL);
  });

  test.each([
    { name: "a server error", route: new Response("", { status: 503 }) },
    { name: "a network error", route: new TypeError("fetch failed") },
    { name: "a manifest without a tarball", route: Response.json({ dist: {} }) },
  ])("throws an upstream error on $name", async ({ route }) => {
    await expect(getTarballUrl(PACKAGE_NAME, VERSION, makeFetch({ [MANIFEST_URL]: route }))).rejects.toBeInstanceOf(UpstreamError);
  });
});

describe("getPublishState", () => {
  test("returns absent when the version is not on npm", async () => {
    expect(await getPublishState(PACKAGE_NAME, TAG, VERSION, expectedEntry(), makeFetch())).toBe("absent");
  });

  test("returns matching when the published bundle embeds the release binaries", async () => {
    expect(await getPublishState(PACKAGE_NAME, TAG, VERSION, expectedEntry(), makeFetch(publishedRoutes()))).toBe("matching");
  });

  test("throws a mismatch when the published bundle was built from other binaries", async () => {
    const published = expectedEntry();

    published.bins["Windows_arm64"].checksum = "0000";

    const promise = getPublishState(PACKAGE_NAME, TAG, VERSION, expectedEntry(), makeFetch(publishedRoutes(publishedBundle(published))));

    await expect(promise).rejects.toThrow(new ArtifactMismatchError(`${PACKAGE_NAME}@${VERSION} on npm does not match the release binaries for: Windows_arm64.`));
  });

  test("throws a mismatch when the published tarball has no bundle", async () => {
    const routes = { ...publishedRoutes(), [TARBALL_URL]: () => new Response(makeTarball({ "package/package.json": "{}" })) };

    await expect(getPublishState(PACKAGE_NAME, TAG, VERSION, expectedEntry(), makeFetch(routes))).rejects.toBeInstanceOf(ArtifactMismatchError);
  });

  test("throws an upstream error when the tarball download fails", async () => {
    const routes = { ...publishedRoutes(), [TARBALL_URL]: () => new Response("", { status: 500 }) };

    await expect(getPublishState(PACKAGE_NAME, TAG, VERSION, expectedEntry(), makeFetch(routes))).rejects.toBeInstanceOf(UpstreamError);
  });
});
