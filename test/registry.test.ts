import { UpstreamError } from "@/src/bump";
import { ArtifactMismatchError, findMissingBins, getPublishState, getTarballUrl, PUBLISHED_ENTRY, readTarballFile } from "@/src/registry";
import { describe, expect, test } from "bun:test";
import { expectedEntry, makeFetch, makeTarball, MANIFEST_URL, PACKAGE_NAME, publishedBundle, publishedRoutes, TARBALL_URL, VERSION } from "./fixtures";

describe("readTarballFile", () => {
  test("returns the content of the requested entry", async () => {
    const tarball = makeTarball({ "package/package.json": "{}", [PUBLISHED_ENTRY]: "x".repeat(1500) });

    expect(await readTarballFile(tarball, PUBLISHED_ENTRY)).toBe("x".repeat(1500));
  });

  test("returns null when the entry is absent", async () => {
    expect(await readTarballFile(makeTarball({ "package/package.json": "{}" }), PUBLISHED_ENTRY)).toBeNull();
  });
});

describe("findMissingBins", () => {
  test("returns nothing when every checksum and URL is embedded", () => {
    expect(findMissingBins(publishedBundle(), expectedEntry())).toEqual([]);
  });

  test.each([
    { field: "checksum" as const },
    { field: "url" as const },
  ])("reports platforms whose $field is not embedded", ({ field }) => {
    const published = expectedEntry();

    published.bins["macOS_arm64"][field] = "something-else";

    expect(findMissingBins(publishedBundle(published), expectedEntry())).toEqual(["macOS_arm64"]);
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
    expect(await getPublishState(PACKAGE_NAME, VERSION, expectedEntry(), makeFetch())).toBe("absent");
  });

  test("returns matching when the published bundle embeds the release binaries", async () => {
    expect(await getPublishState(PACKAGE_NAME, VERSION, expectedEntry(), makeFetch(publishedRoutes()))).toBe("matching");
  });

  test("throws a mismatch when the published bundle was built from other binaries", async () => {
    const published = expectedEntry();

    published.bins["Windows_arm64"].checksum = "0000";

    const promise = getPublishState(PACKAGE_NAME, VERSION, expectedEntry(), makeFetch(publishedRoutes(publishedBundle(published))));

    await expect(promise).rejects.toThrow(new ArtifactMismatchError(`${PACKAGE_NAME}@${VERSION} on npm does not match the release binaries for: Windows_arm64.`));
  });

  test("throws a mismatch when the published tarball has no bundle", async () => {
    const routes = { ...publishedRoutes(), [TARBALL_URL]: () => new Response(makeTarball({ "package/package.json": "{}" })) };

    await expect(getPublishState(PACKAGE_NAME, VERSION, expectedEntry(), makeFetch(routes))).rejects.toBeInstanceOf(ArtifactMismatchError);
  });

  test("throws an upstream error when the tarball download fails", async () => {
    const routes = { ...publishedRoutes(), [TARBALL_URL]: () => new Response("", { status: 500 }) };

    await expect(getPublishState(PACKAGE_NAME, VERSION, expectedEntry(), makeFetch(routes))).rejects.toBeInstanceOf(UpstreamError);
  });
});
