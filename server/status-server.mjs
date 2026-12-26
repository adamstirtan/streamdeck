#!/usr/bin/env node
/**
 * KrellDeck status server. Runs natively on the Rack mini (LaunchAgent,
 * not Docker, so it can see host CPU/RAM/network and the Docker CLI).
 * Read-only, no secrets, LAN only: do not port-forward this.
 *
 *   GET /status.json  full snapshot
 *   GET /health       { ok: true }
 */
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import os from "node:os";
import { readFileSync, statfsSync, unlinkSync } from "node:fs";

const PORT = Number(process.env.PORT ?? 8890);
const HOST = process.env.HOST ?? "0.0.0.0";
const DOCKER = process.env.DOCKER_BIN ?? "/usr/local/bin/docker";
const NET_IFACE = process.env.NET_IFACE ?? "en0";
const CALENDAR_APP =
	process.env.CALENDAR_APP ??
	`${os.homedir()}/krelldeck-server/KrellCalendar.app`;
const CALENDAR_OUT = process.env.CALENDAR_OUT ?? "/tmp/krelldeck-calendar.json";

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
	};
}

sampleCpu();
sampleMemory();
sampleNet();
sampleDocker();
sampleCalendar();
setInterval(sampleCpu, 1000);
setInterval(sampleMemory, 2000);
setInterval(sampleNet, 2000);
setInterval(sampleDocker, 10_000);
setInterval(sampleCalendar, 60_000);

createServer((req, res) => {
	const send = (code, body) => {
		res.writeHead(code, {
			"content-type": "application/json",
			"access-control-allow-origin": "*",
			"cache-control": "no-store",
		});
		res.end(JSON.stringify(body));
	};
	if (req.url === "/status.json") send(200, snapshot());
	else if (req.url === "/health") send(200, { ok: true });
	else send(404, { error: "not found" });
}).listen(PORT, HOST, () => {
	console.log(`krelldeck status server on http://${HOST}:${PORT}/status.json`);
});
