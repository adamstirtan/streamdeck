import assert from "node:assert/strict";
import test from "node:test";

import { keyHeader, typeScale } from "../src/lib/ring.ts";

test("header percent size is constant, shrinking only for 100%", () => {
	for (const pct of ["0%", "7%", "42%", "99%"]) {
		assert.match(keyHeader("CPU", pct), new RegExp(`font-size="${typeScale.percent}"[^>]*>${pct}<`));
	}
	assert.match(keyHeader("RAM", "100%"), new RegExp(`font-size="${typeScale.percentWide}"[^>]*>100%<`));
});

test("header label size and position are constant across views", () => {
	for (const label of ["CPU", "LOAD", "CORES", "RAM"]) {
		const svg = keyHeader(label, "42%");
		assert.match(svg, new RegExp(`x="12" y="30"[^>]*font-size="${typeScale.label}"[^>]*>${label}<`));
		assert.match(svg, /x="132" y="42" text-anchor="end"/);
	}
});
