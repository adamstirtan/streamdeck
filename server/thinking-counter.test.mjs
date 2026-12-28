import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { createThinkingCounter, currentNightDate } from "./thinking-counter.mjs";

// Toronto is EST (UTC-5) on these dates.
const evening = new Date("2026-12-28T03:30:00Z"); // Dec 27, 22:30 Toronto
const afterMidnight = new Date("2026-12-28T06:15:00Z"); // Dec 28, 01:15 Toronto
const morning = new Date("2026-12-28T13:02:00Z"); // Dec 28, 08:02 Toronto
const nextEvening = new Date("2026-12-29T03:05:00Z"); // Dec 28, 22:05 Toronto

function counterAt(start, options = {}) {
	const dir = mkdtempSync(join(tmpdir(), "krelldeck-thinking-"));
	const file = join(dir, "thinking-counter.json");
	let current = start;
	const counter = createThinkingCounter({ file, now: () => current, ...options });
	return {
		file,
		counter,
		setNow(value) {
			current = value;
		},
	};
}

test("night identity: evening and after midnight are the same night", () => {
	assert.equal(currentNightDate(evening), "2026-12-27");
	assert.equal(currentNightDate(afterMidnight), "2026-12-27");
	assert.equal(currentNightDate(morning), null);
	assert.equal(currentNightDate(nextEvening), "2026-12-28");
});

test("presses increment, persist across reload, and survive midnight", () => {
	const { file, counter, setNow } = counterAt(evening);
	assert.equal(counter.snapshot().count, 0);
	assert.equal(counter.increment("192.168.0.50").thinking.count, 1);
	assert.equal(counter.increment("192.168.0.50").thinking.count, 2);

	setNow(afterMidnight);
	assert.equal(counter.snapshot().count, 2);
	assert.equal(counter.increment("192.168.0.50").thinking.count, 3);

	const reloaded = createThinkingCounter({ file, now: () => afterMidnight });
	assert.equal(reloaded.snapshot().count, 3);
	assert.equal(JSON.parse(readFileSync(file, "utf8")).nightDate, "2026-12-27");
});

test("morning archives last night for the note writer; daytime presses rejected", () => {
	const { counter, setNow } = counterAt(evening);
	counter.increment("192.168.0.50");
	counter.increment("192.168.0.50");

	setNow(morning);
	const snap = counter.snapshot();
	assert.equal(snap.night, false);
	assert.equal(snap.count, 0);
	assert.equal(snap.lastNightCount, 2);
	assert.equal(snap.lastNightDate, "2026-12-27");

	const rejected = counter.increment("192.168.0.50");
	assert.equal(rejected.ok, false);
	assert.equal(rejected.status, 409);
	assert.equal(counter.snapshot().lastNightCount, 2);
});

test("next night resets to zero and keeps last night readable", () => {
	const { counter, setNow } = counterAt(evening);
	counter.increment("192.168.0.50");
	counter.increment("192.168.0.50");
	counter.increment("192.168.0.50");

	// Straight to the next evening, no morning snapshot in between.
	setNow(nextEvening);
	const snap = counter.snapshot();
	assert.equal(snap.night, true);
	assert.equal(snap.count, 0);
	assert.equal(snap.nightDate, "2026-12-28");
	assert.equal(snap.lastNightCount, 3);
	assert.equal(snap.lastNightDate, "2026-12-27");
	assert.equal(counter.increment("192.168.0.50").thinking.count, 1);
});

test("press rate limit is per address", () => {
	const { counter } = counterAt(evening, { maxPerMinute: 3 });
	assert.equal(counter.increment("192.168.0.50").ok, true);
	assert.equal(counter.increment("192.168.0.50").ok, true);
	assert.equal(counter.increment("192.168.0.50").ok, true);
	const limited = counter.increment("192.168.0.50");
	assert.equal(limited.ok, false);
	assert.equal(limited.status, 429);
	assert.equal(counter.increment("192.168.0.51").ok, true);
	assert.equal(counter.snapshot().count, 4);
});
