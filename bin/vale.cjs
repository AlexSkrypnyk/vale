#!/usr/bin/env node
let node_child_process = require("node:child_process");
let node_path = require("node:path");
let fs_extra = require("fs-extra");
//#region src/shared.ts
const isWindows = process.platform === "win32";
const outputPath = (0, node_path.join)(__dirname, "..", "native");
const outputBinName = isWindows ? "vale.exe" : "vale";
const outputBin = (0, node_path.join)(outputPath, outputBinName);
//#endregion
//#region src/vale.ts
if ((0, fs_extra.existsSync)(outputBin)) {
	const result = (0, node_child_process.spawnSync)(outputBin, process.argv.slice(2), { stdio: "inherit" });
	if (result.signal) console.error(`Process failed with signal: ${result.signal}`);
	if (result.error) console.error(`Failed to run Vale, process exited with error: ${result.error.message}`);
	process.exit(result.status ?? 1);
}
console.error("Missing Vale binary. Did you run the postinstall?");
process.exit(1);
//#endregion
