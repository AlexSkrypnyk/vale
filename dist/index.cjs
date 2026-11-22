let node_crypto = require("node:crypto");
let node_fs = require("node:fs");
let node_path = require("node:path");
let node_stream_promises = require("node:stream/promises");
let fs_extra = require("fs-extra");
let node_os = require("node:os");

//#region meta.json
var versions = {
	"v3.17.1": {
		"skip": false,
		"bins": {
			"Linux_64-bit": {
				"url": "https://api.github.com/repos/vale-cli/vale/releases/assets/502877340",
				"checksum": "db947f89f2292e6a0381a61de155f6a5f5cb4cb460ca178ea412ef605559cefd",
				"size": 11004294
			},
			"Linux_arm64": {
				"url": "https://api.github.com/repos/vale-cli/vale/releases/assets/502877338",
				"checksum": "92d91ebf9ee69ec077379be95cd09e6710ab33d3d5bab66bb482e66ebc80dc23",
				"size": 10232459
			},
			"macOS_64-bit": {
				"url": "https://api.github.com/repos/vale-cli/vale/releases/assets/502877339",
				"checksum": "b37ab999dfd1414d041bd2e94ced103292d634da76f954c385bf789dc7f5f939",
				"size": 11013258
			},
			"macOS_arm64": {
				"url": "https://api.github.com/repos/vale-cli/vale/releases/assets/502877337",
				"checksum": "80cacf85ef23f53cfdd77355ec41a6ef99aec136f15dfb3517723482f35593f9",
				"size": 10540282
			},
			"Windows_64-bit": {
				"url": "https://api.github.com/repos/vale-cli/vale/releases/assets/502877363",
				"checksum": "0be3fead4e845fc7e740ad8a7e744eee3041ef8c874748a947b7adb63250a642",
				"size": 11276001
			},
			"Windows_arm64": {
				"url": "https://api.github.com/repos/vale-cli/vale/releases/assets/502877356",
				"checksum": "6fe10e873b09cf31feab2780ac9738ba42d69fb00fac491faadd3cb97c040587",
				"size": 10411473
			}
		}
	},
	"v3.25.1": {
		"skip": false,
		"bins": {
			"Linux_64-bit": {
				"url": "https://api.github.com/repos/vale-cli/vale/releases/assets/667037022",
				"checksum": "4bf5c5176b682b1da0830f471584d3494f1c2e27ee3029e1ad6f6661d4962182",
				"size": 13080706
			},
			"Linux_arm64": {
				"url": "https://api.github.com/repos/vale-cli/vale/releases/assets/667037026",
				"checksum": "2a69755b68118c612c455fc0c5ea1b9438519aa1c852e3fb303b3ad97141bbb0",
				"size": 12328808
			},
			"macOS_64-bit": {
				"url": "https://api.github.com/repos/vale-cli/vale/releases/assets/667037025",
				"checksum": "e27097e84a812d45546de8d6a4ffa75538cab39c96f79b153b601240f8cefaf9",
				"size": 13076019
			},
			"macOS_arm64": {
				"url": "https://api.github.com/repos/vale-cli/vale/releases/assets/667037030",
				"checksum": "fbcaa68d9b9e229b9c8dc918f209e93572ce943039700b7e04a423ff12f684cd",
				"size": 12739811
			},
			"Windows_64-bit": {
				"url": "https://api.github.com/repos/vale-cli/vale/releases/assets/667037103",
				"checksum": "5f4b5cefee5d0f7ee0621d7cc035886515888fd732c4e8add36d3c922f2adc68",
				"size": 13359702
			},
			"Windows_arm64": {
				"url": "https://api.github.com/repos/vale-cli/vale/releases/assets/667037097",
				"checksum": "d9182694306dfb9f8f22c27504822cd7829c42d969e13a20f2302bc989e93005",
				"size": 12502440
			}
		}
	}
};

//#endregion
//#region package.json
var name = "@vvago/vale";
var version = "3.25.1";

//#endregion
//#region src/shared.ts
const platformMap = {
	"linux-x64": "Linux_64-bit",
	"linux-arm64": "Linux_arm64",
	"darwin-x64": "macOS_64-bit",
	"darwin-arm64": "macOS_arm64",
	"win32-x64": "Windows_64-bit",
	"win32-arm64": "Windows_arm64"
};
const isWindows = process.platform === "win32";
const outputPath = (0, node_path.join)(__dirname, "..", "native");
const outputBinName = isWindows ? "vale.exe" : "vale";
const outputBin = (0, node_path.join)(outputPath, outputBinName);

//#endregion
//#region \0@oxc-project+runtime@0.142.0/helpers/esm/asyncIterator.js
function _asyncIterator(r) {
	var n, t, o, e = 2;
	for ("undefined" != typeof Symbol && (t = Symbol.asyncIterator, o = Symbol.iterator); e--;) {
		if (t && null != (n = r[t])) return n.call(r);
		if (o && null != (n = r[o])) return new AsyncFromSyncIterator(n.call(r));
		t = "@@asyncIterator", o = "@@iterator";
	}
	throw new TypeError("Object is not async iterable");
}
function AsyncFromSyncIterator(r) {
	function AsyncFromSyncIteratorContinuation(r) {
		if (Object(r) !== r) return Promise.reject(/* @__PURE__ */ new TypeError(r + " is not an object."));
		var n = r.done;
		return Promise.resolve(r.value).then(function(r) {
			return {
				value: r,
				done: n
			};
		});
	}
	return AsyncFromSyncIterator = function AsyncFromSyncIterator(r) {
		this.s = r, this.n = r.next;
	}, AsyncFromSyncIterator.prototype = {
		s: null,
		n: null,
		next: function next() {
			return AsyncFromSyncIteratorContinuation(this.n.apply(this.s, arguments));
		},
		"return": function _return(r) {
			var n = this.s["return"];
			return void 0 === n ? Promise.resolve({
				value: r,
				done: !0
			}) : AsyncFromSyncIteratorContinuation(n.apply(this.s, arguments));
		},
		"throw": function _throw(r) {
			var n = this.s["return"];
			return void 0 === n ? Promise.reject(r) : AsyncFromSyncIteratorContinuation(n.apply(this.s, arguments));
		}
	}, new AsyncFromSyncIterator(r);
}

//#endregion
//#region \0@oxc-project+runtime@0.142.0/helpers/esm/asyncToGenerator.js
function asyncGeneratorStep(n, t, e, r, o, a, c) {
	try {
		var i = n[a](c), u = i.value;
	} catch (n) {
		e(n);
		return;
	}
	i.done ? t(u) : Promise.resolve(u).then(r, o);
}
function _asyncToGenerator(n) {
	return function() {
		var t = this, e = arguments;
		return new Promise(function(r, o) {
			var a = n.apply(t, e);
			function _next(n) {
				asyncGeneratorStep(a, r, o, _next, _throw, "next", n);
			}
			function _throw(n) {
				asyncGeneratorStep(a, r, o, _next, _throw, "throw", n);
			}
			_next(void 0);
		});
	};
}

//#endregion
//#region src/index.ts
const hashFile = (0, node_path.join)(outputPath, "archive.sha256");
function getPlatform() {
	const { platform, arch } = process;
	const platformKey = `${platform}-${arch}`;
	if (platformKey in platformMap) return platformMap[platformKey];
	throw new Error(`Unsupported platform: ${platformKey}. This is a restriction on Vale's end, if we're missing a valid platform, submit an issue.`);
}
function getRelease() {
	const platform = getPlatform();
	const version$1 = `v${version.split("-").at(0)}`;
	if (!version$1) throw new Error("Unable to parse package version");
	if (!Object.keys(versions).includes(version$1)) throw new Error(`An unexpected error occured: version ${version$1} is unknown. Report this.`);
	const { skip, bins } = versions[version$1];
	if (skip === false) return bins[platform];
	throw new Error("Version should have been skipped by CI - report this.");
}
function downloadAndExtract() {
	return _downloadAndExtract.apply(this, arguments);
}
function _downloadAndExtract() {
	_downloadAndExtract = _asyncToGenerator(function* () {
		const bin = getRelease();
		const headers = { Accept: "application/octet-stream" };
		if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
		const res = yield fetch(bin.url, {
			headers,
			signal: AbortSignal.timeout(6e4)
		});
		if (res.ok && res.body !== null) {
			if (!res.url.startsWith("https:")) throw new Error("Stopped due to downgrade attempt. Your connection may not be secure.");
			if (!/^(?:[a-zA-Z0-9-]+\.)*(?:githubusercontent\.com|github\.com)$/i.test(new URL(res.url).hostname)) throw new Error("Connection was redirected outside of GitHub. Your connection may not be secure.");
			const tempDir = yield (0, fs_extra.mkdtemp)((0, node_path.join)((0, node_os.tmpdir)(), "@vvago-vale-"));
			try {
				const hash = (0, node_crypto.createHash)("sha256");
				const tempBinPath = (0, node_path.join)(tempDir, "vale.bin");
				const out = (0, node_fs.createWriteStream)(tempBinPath);
				let recv = 0;
				var _iteratorAbruptCompletion = false;
				var _didIteratorError = false;
				var _iteratorError;
				try {
					for (var _iterator = _asyncIterator(res.body), _step; _iteratorAbruptCompletion = !(_step = yield _iterator.next()).done; _iteratorAbruptCompletion = false) {
						const chunk = _step.value;
						recv += chunk.length;
						if (recv > bin.size) throw new Error(`Download exceeded expected size. \n - Expected: ${bin.size}\n - Reported by server: ${res.headers.get("content-length")}\n`);
						hash.update(chunk);
						if (!out.write(chunk)) yield new Promise((resolve) => out.once("drain", resolve));
					}
				} catch (err) {
					_didIteratorError = true;
					_iteratorError = err;
				} finally {
					try {
						if (_iteratorAbruptCompletion && _iterator.return != null) yield _iterator.return();
					} finally {
						if (_didIteratorError) throw _iteratorError;
					}
				}
				out.end();
				yield (0, node_stream_promises.finished)(out);
				const digest = hash.digest("hex");
				if (digest !== bin.checksum) throw new Error(`Binary does not match stored checksum. Your connection may be insecure or this may be an issue in ${name}.\n - Downloaded file: ${digest}\n - Stored: ${bin.checksum}`);
				if (!(yield extractArchive(tempBinPath, (0, node_path.join)(tempDir, "unpacked"), ["LICENSE", outputBinName]))) throw new Error("Unable to extract the archive. Report this.");
				yield (0, fs_extra.writeFile)(hashFile, digest);
			} catch (e) {
				throw e;
			} finally {
				yield (0, fs_extra.rm)(tempDir, {
					force: true,
					recursive: true
				});
			}
		} else throw new Error("Download failed with status code: " + res.status);
	});
	return _downloadAndExtract.apply(this, arguments);
}
function extractArchive(_x, _x2, _x3) {
	return _extractArchive.apply(this, arguments);
}
function _extractArchive() {
	_extractArchive = _asyncToGenerator(function* (path, outPath, allowedNames) {
		(0, node_fs.mkdirSync)(outPath);
		const extracted = [];
		if (isWindows) try {
			const zip = yield (yield import("yauzl")).openPromise(path);
			var _iteratorAbruptCompletion2 = false;
			var _didIteratorError2 = false;
			var _iteratorError2;
			try {
				for (var _iterator2 = _asyncIterator(zip.eachEntry()), _step2; _iteratorAbruptCompletion2 = !(_step2 = yield _iterator2.next()).done; _iteratorAbruptCompletion2 = false) {
					let entry = _step2.value;
					{
						if (!allowedNames.includes(entry.fileName)) continue;
						const stream = yield zip.openReadStreamPromise(entry);
						extracted.push((0, node_path.join)(outPath, entry.fileName));
						yield (0, node_stream_promises.pipeline)(stream, (0, node_fs.createWriteStream)(extracted.at(-1)));
					}
				}
			} catch (err) {
				_didIteratorError2 = true;
				_iteratorError2 = err;
			} finally {
				try {
					if (_iteratorAbruptCompletion2 && _iterator2.return != null) yield _iterator2.return();
				} finally {
					if (_didIteratorError2) throw _iteratorError2;
				}
			}
		} catch (e) {
			console.error(e);
			return false;
		}
		else try {
			yield (yield import("tar")).x({
				sync: false,
				z: true,
				f: path,
				filter: (file) => {
					return allowedNames.includes((0, node_path.basename)(file));
				},
				onReadEntry: (entry) => {
					extracted.push((0, node_path.join)(outPath, entry.path));
				},
				C: outPath
			});
		} catch (e) {
			console.error(e);
			return false;
		}
		try {
			for (const name of extracted) yield (0, fs_extra.move)(name, (0, node_path.join)(outputPath, (0, node_path.basename)(name)), { overwrite: true });
		} catch (e) {
			console.error(e);
			return false;
		}
		return true;
	});
	return _extractArchive.apply(this, arguments);
}
if (!(0, node_fs.existsSync)(outputPath)) (0, node_fs.mkdirSync)(outputPath, { recursive: true });
if ((0, node_fs.existsSync)(outputBin) && (0, node_fs.existsSync)(hashFile) && typeof versions[`v${version.split("-").at(0)}`] === "object" && typeof versions[`v${version.split("-").at(0)}`].bins === "object" && (0, fs_extra.readFileSync)(hashFile, "utf-8") === versions[`v${version.split("-").at(0)}`].bins[getPlatform()].checksum) process.exit(0);
downloadAndExtract().catch((err) => {
	console.error(err);
	process.exit(1);
});

//#endregion