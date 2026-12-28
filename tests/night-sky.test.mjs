import assert from "node:assert/strict";
import test from "node:test";

import { isNightToronto, nightKey, sleepingImage } from "../src/lib/night-sky.ts";

function decode(image) {
	return Buffer.from(image.split(",")[1], "base64").toString("utf8");
}

// Toronto is EST (UTC-5) on these dates.
test("night window boundaries in Toronto time", () => {
	assert.equal(isNightToronto(new Date("2026-12-28T02:59:00Z")), false); // 21:59
	assert.equal(isNightToronto(new Date("2026-12-28T03:00:00Z")), true); // 22:00
	assert.equal(isNightToronto(new Date("2026-12-28T11:59:00Z")), true); // 06:59
	assert.equal(isNightToronto(new Date("2026-12-28T12:00:00Z")), false); // 07:00
});

test("night key is the evening the night started", () => {
	assert.equal(nightKey(new Date("2026-12-28T03:30:00Z")), "2026-12-27");
	assert.equal(nightKey(new Date("2026-12-28T06:15:00Z")), "2026-12-27");
	assert.equal(nightKey(new Date("2026-12-28T13:02:00Z")), null);
});

test("sleeping face shows the counter and no Dex image", () => {
	const svg = decode(sleepingImage(7, 0));
	assert.match(svg, />7<\/text>/);
	assert.match(svg, /DEX IS ASLEEP/);
	assert.match(svg, /THINKING OF YOU/);
	// No character artwork: nothing like the Dex call button.
	assert.doesNotMatch(svg, /<image/);
	assert.doesNotMatch(svg, /data:image/);
});

test("counter renders at zero and at three digits", () => {
	assert.match(decode(sleepingImage(0, 0)), />0<\/text>/);
	assert.match(decode(sleepingImage(123, 0)), />123<\/text>/);
});
