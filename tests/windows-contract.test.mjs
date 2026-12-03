/**
 * Windows contract probe: the host half is loaded with only the platform string faked,
 * so the status/capture routes must describe and take the Windows branch.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const fixture = join(here, "fixtures", "win32-contract.mjs");

/** Run the probe in a child process; resolves with its parsed report. */
function runProbe() {
	return new Promise((resolve, reject) => {
		execFile(process.execPath, [fixture], { timeout: 20000, encoding: "utf8" }, (error, stdout, stderr) => {
			if (error !== null && error !== undefined) {
				reject(new Error(typeof stderr === "string" && stderr !== "" ? stderr : error.message));
				return;
			}
			resolve(JSON.parse(stdout));
		});
	});
}

test("the host reports the Windows capability contract", async () => {
	const probe = await runProbe();
	assert.equal(probe.status.status, 200);
	assert.equal(probe.status.body.platform, "win32");
	assert.equal(probe.status.body.native, true);
	assert.equal(probe.status.body.hide, true);
	assert.equal(probe.status.body.mode, "fullscreen");
	assert.match(probe.status.body.tool, /powershell(\.exe)?$/);
});

test("the capture route takes the Windows branch instead of the unsupported guard", async () => {
	const probe = await runProbe();
	assert.equal(probe.capture.status, 500, "without PowerShell the capture reports a runtime failure");
	assert.doesNotMatch(probe.capture.body.error, /macOS-only|unavailable on win32/);
	assert.match(probe.capture.body.error, /powershell|ENOENT|spawn/i);
});
