#!/usr/bin/env node
/**
 * KrellDeck status server. Runs natively on the Rack mini (LaunchAgent,
 * not Docker, so it can see host CPU/RAM/network and the Docker CLI).
 * No secrets, LAN only: do not port-forward this. Read-only except
 * one narrow write: the thinking-of-you counter increment.
 *
 *   GET  /status.json  full snapshot
 *   GET  /health       { ok: true }
 *   POST /thinking     increment the night counter (22:00-07:00)
 */
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import os from "node:os";
import { readFileSync, statfsSync, unlinkSync } from "node:fs";
import { createThinkingCounter } from "./thinking-counter.mjs";

const PORT = Number(process.env.PORT ?? 8890);
const HOST = process.env.HOST ?? "0.0.0.0";
const DOCKER = process.env.DOCKER_BIN ?? "/usr/local/bin/docker";
const NET_IFACE = process.env.NET_IFACE ?? "en0";
const CALENDAR_APP =
	process.env.CALENDAR_APP ??
	`${os.homedir()}/krelldeck-server/KrellCalendar.app`;
const CALENDAR_OUT = process.env.CALENDAR_OUT ?? "/tmp/krelldeck-calendar.json";
const GITHUB_USER = process.env.GITHUB_USER ?? "adamstirtan";
const DEX_NOTE_FILE =
	process.env.DEX_NOTE_FILE ?? `${os.homedir()}/krelldeck-server/dex-note.json`;
const THINKING_COUNTER_FILE =
	process.env.THINKING_COUNTER_FILE ??
	`${os.homedir()}/krelldeck-server/thinking-counter.json`;
const thinkingCounter = createThinkingCounter({ file: THINKING_COUNTER_FILE });

function cpuTimes() {
	return os.cpus().map((cpu) => {
		const t = cpu.times;
		return { idle: t.idle, total: t.user + t.nice + t.sys + t.idle + t.irq };
	});
}

let prevCpu = cpuTimes();
let cpu = { percent: 0, cores: os.cpus().map(() => 0), load: os.loadavg() };

function sampleCpu() {
	const now = cpuTimes();
	const cores = now.map((c, i) => {
		const idle = c.idle - prevCpu[i].idle;
		const total = c.total - prevCpu[i].total;
		return total > 0 ? Math.max(0, Math.min(100, (1 - idle / total) * 100)) : 0;
	});
	prevCpu = now;
	cpu = {
		percent: cores.length ? cores.reduce((a, b) => a + b, 0) / cores.length : 0,
		cores,
		load: os.loadavg(),
	};
}

let net = { iface: NET_IFACE, rxBytes: 0, txBytes: 0, rxRate: 0, txRate: 0 };
let prevNet = undefined;

function sampleNet() {
	execFile("/usr/sbin/netstat", ["-ibn"], { timeout: 4000 }, (err, stdout) => {
		if (err) return;
		for (const line of stdout.split("\n")) {
			const f = line.trim().split(/\s+/);
			// en0 1500 <Link#13> mac Ipkts Ierrs Ibytes Opkts Oerrs Obytes Coll
			if (f[0] === NET_IFACE && f[2]?.startsWith("<Link")) {
				const rx = Number(f[6]);
				const tx = Number(f[9]);
				const now = Date.now();
				if (prevNet && now > prevNet.at) {
					const secs = (now - prevNet.at) / 1000;
					net.rxRate = Math.max(0, (rx - prevNet.rx) / secs);
					net.txRate = Math.max(0, (tx - prevNet.tx) / secs);
				}
				net.rxBytes = rx;
				net.txBytes = tx;
				prevNet = { rx, tx, at: now };
				break;
			}
		}
	});
}

let memory = { totalBytes: os.totalmem(), freeBytes: os.freemem() };
let swap = {};

function sampleMemory() {
	// os.freemem() on macOS counts only truly free pages, which makes
	// a healthy Mac look 90%+ used. Activity Monitor's "Memory Used"
	// is app (anonymous) + wired + compressed pages; match that.
	execFile("/usr/bin/vm_stat", [], { timeout: 4000 }, (err, stdout) => {
		if (err) return;
		const pageSize = Number(stdout.match(/page size of (\d+) bytes/)?.[1] ?? 16384);
		const pages = (label) => {
			const m = stdout.match(new RegExp(`^${label}:\\s+(\\d+)`, "m"));
			return m ? Number(m[1]) * pageSize : 0;
		};
		const wired = pages("Pages wired down");
		const compressed = pages("Pages occupied by compressor");
		const used = pages("Anonymous pages") + wired + compressed;
		const total = os.totalmem();
		memory = {
			totalBytes: total,
			freeBytes: pages("Pages free"),
			usedBytes: used,
			availableBytes: Math.max(0, total - used),
			wiredBytes: wired,
			compressedBytes: compressed,
		};
	});
	execFile("/usr/sbin/sysctl", ["-n", "vm.swapusage"], { timeout: 4000 }, (err, stdout) => {
		if (err) return;
		// total = 2048.00M  used = 512.25M  free = 1535.75M
		const field = (name) => {
			const m = stdout.match(new RegExp(`${name} = ([\\d.]+)M`));
			return m ? Math.round(Number(m[1]) * 1024 * 1024) : undefined;
		};
		swap = { swapTotalBytes: field("total"), swapUsedBytes: field("used") };
	});
}


let docker = { running: 0, total: 0, down: [] };

function sampleDocker() {
	execFile(
		DOCKER,
		["ps", "-a", "--format", "{{.Names}}|{{.State}}"],
		{ timeout: 8000 },
		(err, stdout) => {
			if (err) return;
			const rows = stdout.trim().split("\n").filter(Boolean).map((l) => {
				const [name, state] = l.split("|");
				return { name, state };
			});
			docker = {
				running: rows.filter((r) => r.state === "running").length,
				total: rows.length,
				down: rows.filter((r) => r.state !== "running").map((r) => r.name),
			};
		},
	);
}

// Calendar: EventKit helper app, launched via LaunchServices every 60s
// with --no-request so a missing grant never prompts. Last good result
// is cached; a denied or missing helper degrades only this field.
// Grant once on the Rack: System Settings, Privacy & Security,
// Calendars, KrellCalendar, Full Access.
let calendar = { ok: false, error: "not sampled yet" };
let calendarBusy = false;

function sampleCalendar() {
	if (calendarBusy) return;
	calendarBusy = true;
	try {
		unlinkSync(CALENDAR_OUT);
	} catch {
		// No previous output; fine.
	}
	execFile(
		"/usr/bin/open",
		[CALENDAR_APP, "--args", "--output", CALENDAR_OUT, "--no-request"],
		{ timeout: 10_000 },
		(err) => {
			if (err) {
				calendar = { ok: false, error: `helper launch failed: ${err.message}` };
				calendarBusy = false;
				return;
			}
			// `open` returns at launch; poll for the output file.
			let tries = 0;
			const poll = setInterval(() => {
				tries += 1;
				try {
					const data = JSON.parse(readFileSync(CALENDAR_OUT, "utf8"));
					clearInterval(poll);
					calendarBusy = false;
					if (data.ok) {
						calendar = data;
					} else if (!calendar.ok) {
						calendar = data;
					}
					// If a previous good result exists, keep serving it
					// rather than flapping to an error.
				} catch {
					if (tries >= 50) {
						clearInterval(poll);
						calendarBusy = false;
						if (!calendar.ok) {
							calendar = { ok: false, error: "helper produced no output" };
						}
					}
				}
			}, 200);
		},
	);
}

// GitHub contributions: public graph HTML, fetched hourly and cached.
// No token. The graph counts contributions (mostly commits, plus
// issues and pull requests), with GitHub's own 0-4 intensity level
// per day. Last good result is kept if a fetch or parse fails.
let github = { ok: false, user: GITHUB_USER, days: [], total: 0, error: "not sampled yet" };

function parseContributions(html) {
	// Day cells: <td ... data-date="2026-12-26" id="contribution-day-..."
	// data-level="2" ...> with a following <tool-tip for="that-id">
	// "5 contributions on December 26th." Older markup used data-count.
	const tooltips = new Map();
	for (const m of html.matchAll(/<tool-tip[^>]*\bfor="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
		tooltips.set(m[1], m[2].trim());
	}
	const days = [];
	for (const m of html.matchAll(/<td\b[^>]*>/g)) {
		const tag = m[0];
		const date = tag.match(/\bdata-date="(\d{4}-\d{2}-\d{2})"/)?.[1];
		if (!date) continue;
		const level = Number(tag.match(/\bdata-level="(\d)"/)?.[1] ?? 0);
		let count = Number(tag.match(/\bdata-count="(\d+)"/)?.[1] ?? NaN);
		if (Number.isNaN(count)) {
			const id = tag.match(/\bid="([^"]+)"/)?.[1];
			const tip = (id && tooltips.get(id)) || "";
			count = /^no contributions/i.test(tip)
				? 0
				: Number(tip.match(/^([\d,]+) contribution/)?.[1].replaceAll(",", "") ?? 0);
		}
		days.push({ date, count, level });
	}
	days.sort((a, b) => a.date.localeCompare(b.date));
	return days.slice(-30);
}

async function sampleGithub() {
	try {
		const res = await fetch(`https://github.com/users/${GITHUB_USER}/contributions`, {
			headers: { "user-agent": "KrellDeck status server (personal, hourly)" },
			signal: AbortSignal.timeout(15_000),
		});
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const days = parseContributions(await res.text());
		if (days.length < 30) throw new Error(`parsed only ${days.length} days`);
		github = {
			ok: true,
			at: new Date().toISOString(),
			user: GITHUB_USER,
			days,
			total: days.reduce((sum, d) => sum + d.count, 0),
		};
	} catch (err) {
		if (!github.ok) {
			github = { ok: false, user: GITHUB_USER, days: [], total: 0, error: String(err?.message ?? err) };
		}
		// Keep serving the last good graph rather than flapping.
	}
}

// Dex Note: one brief line written hourly (daytime) by Dex, the Muse
// agent, over SSH into DEX_NOTE_FILE as JSON:
//   { "text": "...", "updatedAt": "<ISO 8601>", "kind": "reminder" }
// Read fresh on every snapshot so a new note appears within the
// plugin's 2s poll. The local model is not involved. This endpoint is
// LAN only; the note can be personal, like the calendar field.
const DEX_NOTE_KINDS = new Set([
	"reminder",
	"weather",
	"health",
	"family",
	"work",
	"fun",
	"general",
]);

function torontoNight() {
	const hour = Number(
		new Intl.DateTimeFormat("en-CA", {
			hour: "numeric",
			hourCycle: "h23",
			timeZone: "America/Toronto",
		}).format(new Date()),
	);
	return hour >= 22 || hour < 7;
}

function dexNote() {
	const night = torontoNight();
	try {
		const data = JSON.parse(readFileSync(DEX_NOTE_FILE, "utf8"));
		const text = typeof data.text === "string" ? data.text.trim().slice(0, 160) : "";
		const updatedAt =
			typeof data.updatedAt === "string" && !Number.isNaN(Date.parse(data.updatedAt))
				? data.updatedAt
				: undefined;
		if (!text || !updatedAt) return { ok: false, night, error: "note missing text or updatedAt" };
		return {
			ok: true,
			night,
			text,
			updatedAt,
			kind: DEX_NOTE_KINDS.has(data.kind) ? data.kind : "general",
		};
	} catch (err) {
		return { ok: false, night, error: err?.code === "ENOENT" ? "no note written yet" : "note unreadable" };
	}
}

function snapshot() {
	let disk = undefined;
	try {
		const s = statfsSync("/");
		disk = { totalBytes: s.blocks * s.bsize, freeBytes: s.bavail * s.bsize };
	} catch {
		// Disk is a bonus field; omit rather than fail the snapshot.
	}
	return {
		version: 1,
		host: os.hostname(),
		at: new Date().toISOString(),
		uptimeSeconds: Math.round(os.uptime()),
		cpu: {
			percent: Math.round(cpu.percent * 10) / 10,
			cores: cpu.cores.map((c) => Math.round(c * 10) / 10),
			load: cpu.load.map((l) => Math.round(l * 100) / 100),
		},
		memory: { ...memory, ...swap },
		network: { ...net },
		docker,
		disk,
		calendar,
		github,
		dexNote: dexNote(),
		thinking: thinkingCounter.snapshot(),
	};
}

sampleCpu();
sampleMemory();
sampleNet();
sampleDocker();
sampleCalendar();
sampleGithub();
setInterval(sampleCpu, 1000);
setInterval(sampleMemory, 2000);
setInterval(sampleNet, 2000);
setInterval(sampleDocker, 10_000);
setInterval(sampleCalendar, 60_000);
setInterval(sampleGithub, 60 * 60_000);

createServer((req, res) => {
	const send = (code, body) => {
		res.writeHead(code, {
			"content-type": "application/json",
			"access-control-allow-origin": "*",
			"cache-control": "no-store",
		});
		res.end(JSON.stringify(body));
	};
	const path = new URL(req.url ?? "/", "http://localhost").pathname;
	if (path === "/status.json" && req.method === "GET") send(200, snapshot());
	else if (path === "/health" && req.method === "GET") send(200, { ok: true });
	else if (path === "/thinking" && req.method === "POST") {
		// The one write endpoint. No body is read or needed; anything
		// large is rejected, and the counter itself enforces the
		// night window and a per-address press rate limit.
		if (Number(req.headers["content-length"] ?? 0) > 1024) {
			send(413, { ok: false, error: "body too large" });
			req.destroy();
			return;
		}
		req.resume();
		req.on("end", () => {
			const result = thinkingCounter.increment(req.socket.remoteAddress ?? "unknown");
			send(result.status, result);
		});
	} else if (path === "/status.json" || path === "/health" || path === "/thinking") {
		send(405, { error: "method not allowed" });
	} else send(404, { error: "not found" });
}).listen(PORT, HOST, () => {
	console.log(`krelldeck status server on http://${HOST}:${PORT}/status.json`);
});
