/**
 * Probe the host half as if it ran on Windows.
 *
 * Only the platform string is faked: /status must describe the Windows contract, and
 * /native-region must reach the Windows capture branch instead of the 501 guard.
 * No PowerShell exists on the machines that run this probe, so the capture itself is
 * expected to fail at spawn time — which is exactly what proves the branch was taken.
 */
import { tmpdir } from "node:os";

/* Compute a real temp directory under the true platform, then fake Windows for the host. */
const realTemp = tmpdir();
process.env.TEMP = realTemp;
process.env.TMP = realTemp;
Object.defineProperty(process, "platform", { value: "win32", configurable: true });

const hostUrl = new URL("../../plugins/dsh-screenshot/lib/index.js", import.meta.url);
const { __testing } = await import(hostUrl.href);

function fakeResponse() {
	const response = { status: undefined, headers: undefined, body: undefined };
	response.writeHead = (status, headers) => {
		response.status = status;
		response.headers = headers;
	};
	response.end = (body) => {
		response.body = body;
	};
	return response;
}

async function call(url, method, headers = {}) {
	const response = fakeResponse();
	await __testing.handleRequest({ url, method, headers }, response);
	const body = response.body === undefined || response.body === null ? null : typeof response.body === "string" ? response.body : Buffer.isBuffer(response.body) ? response.body.toString("utf8") : String(response.body);
	let parsed = null;
	try {
		parsed = JSON.parse(body);
	} catch (error) {
		parsed = null;
	}
	return { status: response.status, headers: response.headers, body: parsed };
}

const status = await call("/dsh-screenshot/status", "GET");
const capture = await call("/dsh-screenshot/native-region", "POST", { "x-dsh-screenshot": "1" });

process.stdout.write(JSON.stringify({ status, capture }));
