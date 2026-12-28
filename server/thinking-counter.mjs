/**
 * Thinking-of-you counter for the Dex Note key at night.
 *
 * From 22:00 to 07:00 America/Toronto, pressing the sleeping Dex
 * Note key increments this counter. Each night starts at zero. When
 * a night ends, its final count is kept as lastNightCount so the
 * morning Dex Note writer can see it and acknowledge it once.
 *
 * State lives in one small JSON file beside the status server:
 *   { nightDate, count, lastNightDate, lastNightCount, updatedAt }
 * nightDate is the Toronto date the current night started, so the
 * hours after midnight belong to the previous evening's night.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_COUNT = 99_999;

function torontoParts(now) {
	const parts = new Intl.DateTimeFormat("en-CA", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "numeric",
		hourCycle: "h23",
		timeZone: "America/Toronto",
	}).formatToParts(now);
	const get = (type) => parts.find((p) => p.type === type)?.value ?? "";
	return {
		date: `${get("year")}-${get("month")}-${get("day")}`,
		hour: Number(get("hour")),
	};
}

function previousDate(date) {
	const d = new Date(`${date}T12:00:00Z`);
	d.setUTCDate(d.getUTCDate() - 1);
	return d.toISOString().slice(0, 10);
}

/** Toronto date the current night started, or null in the daytime. */
export function currentNightDate(now = new Date()) {
	const { date, hour } = torontoParts(now);
	if (hour >= 22) return date;
	if (hour < 7) return previousDate(date);
	return null;
}

function sanitizeCount(value) {
	const n = Math.floor(Number(value));
	return Number.isFinite(n) ? Math.max(0, Math.min(MAX_COUNT, n)) : 0;
}

function sanitizeDate(value) {
	return typeof value === "string" && DATE_RE.test(value) ? value : null;
}

export function createThinkingCounter({
	file,
	now = () => new Date(),
	maxPerMinute = 60,
} = {}) {
	if (!file) throw new Error("thinking counter needs a file path");

	let state = {
		nightDate: null,
		count: 0,
		lastNightDate: null,
		lastNightCount: 0,
		updatedAt: null,
	};
	let persisted = true;
	const recentByIp = new Map();

	try {
		const data = JSON.parse(readFileSync(file, "utf8"));
		state = {
			nightDate: sanitizeDate(data.nightDate),
			count: sanitizeCount(data.count),
			lastNightDate: sanitizeDate(data.lastNightDate),
			lastNightCount: sanitizeCount(data.lastNightCount),
			updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : null,
		};
	} catch (err) {
		if (err?.code !== "ENOENT") {
			// Keep the unreadable file for inspection, start fresh in memory.
			try {
				renameSync(file, `${file}.corrupt-${Date.now()}`);
			} catch {
				persisted = false;
			}
		}
	}

	function persist() {
		try {
			mkdirSync(dirname(file), { recursive: true });
			const tmp = `${file}.tmp-${process.pid}`;
			writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
			renameSync(tmp, file);
			persisted = true;
		} catch {
			// The counter still works in memory; snapshot reports it.
			persisted = false;
		}
	}

	function archiveNight() {
		if (!state.nightDate) return;
		state.lastNightDate = state.nightDate;
		state.lastNightCount = state.count;
		state.nightDate = null;
		state.count = 0;
	}

	/**
	 * Apply night rollover for the current time: a new night resets
	 * the count to zero (archiving the previous night first), and
	 * daytime archives the night that just ended.
	 */
	function rollover(at) {
		const nightDate = currentNightDate(at);
		let changed = false;
		if (nightDate) {
			if (state.nightDate !== nightDate) {
				if (state.nightDate && state.nightDate < nightDate) archiveNight();
				state.nightDate = nightDate;
				state.count = 0;
				changed = true;
			}
		} else {
			const { date } = torontoParts(at);
			if (state.nightDate && state.nightDate < date) {
				archiveNight();
				changed = true;
			}
		}
		if (changed) {
			state.updatedAt = at.toISOString();
			persist();
		}
		return nightDate;
	}

	function snapshot() {
		const at = now();
		const nightDate = rollover(at);
		return {
			ok: persisted,
			night: nightDate !== null,
			count: nightDate ? state.count : 0,
			nightDate,
			lastNightCount: state.lastNightCount,
			lastNightDate: state.lastNightDate,
			updatedAt: state.updatedAt,
		};
	}

	function increment(ip = "unknown") {
		const at = now();
		const nightDate = rollover(at);
		if (!nightDate) {
			return { ok: false, status: 409, error: "Dex is awake; counter only runs at night", thinking: snapshot() };
		}
		const cutoff = at.getTime() - 60_000;
		const recent = (recentByIp.get(ip) ?? []).filter((t) => t > cutoff);
		if (recent.length >= maxPerMinute) {
			recentByIp.set(ip, recent);
			return { ok: false, status: 429, error: "too many presses; slow down", thinking: snapshot() };
		}
		recent.push(at.getTime());
		recentByIp.set(ip, recent);
		state.count = Math.min(MAX_COUNT, state.count + 1);
		state.updatedAt = at.toISOString();
		persist();
		return { ok: true, status: 200, thinking: snapshot() };
	}

	return { snapshot, increment };
}
