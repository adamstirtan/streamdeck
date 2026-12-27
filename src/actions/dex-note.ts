import {
	action,
	type KeyDownEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import type { RackStatus } from "../lib/config.js";
import { colors, escapeXml } from "../lib/ring.js";
import { DEX_IDLE_FRAMES } from "../lib/dex-frames.js";
import { statusFeed } from "../lib/status.js";

const FONT = "Helvetica, Arial, sans-serif";
const BG = "#14142b";
const TEXT = "#f5f1e6";

/** Wrap note text into readable lines for a 72px key. */
function wrapNote(text: string, perLine: number): string[] {
	const words = text.trim().split(/\s+/).filter(Boolean);
	const lines: string[] = [];
	let line = "";
	for (const word of words) {
		const pieces =
			word.length > perLine
				? word.match(new RegExp(`.{1,${perLine}}`, "g")) ?? [word]
				: [word];
		for (const piece of pieces) {
			if (!line) line = piece;
			else if (`${line} ${piece}`.length <= perLine) line = `${line} ${piece}`;
			else {
				lines.push(line);
				line = piece;
			}
		}
	}
	if (line) lines.push(line);
	return lines.length ? lines : ["No note yet."];
}

/**
 * No header or footer chrome: the note owns the whole key. Pick the
 * largest type that fits in at most five lines (one more than before,
 * and a step larger at every length).
 */
function noteLayout(text: string): { lines: string[]; size: number; lineHeight: number } {
	const candidates = [
		{ size: 22, perLine: 11 },
		{ size: 21, perLine: 12 },
		{ size: 20, perLine: 12 },
		{ size: 19, perLine: 13 },
		{ size: 18, perLine: 14 },
		{ size: 17, perLine: 15 },
	];
	for (const { size, perLine } of candidates) {
		const lines = wrapNote(text, perLine);
		if (lines.length <= 5) return { lines, size, lineHeight: size + 5 };
	}
	const lines = wrapNote(text, 15).slice(0, 5);
	lines[4] = `${lines[4].slice(0, 14).trimEnd()}…`;
	return { lines, size: 17, lineHeight: 22 };
}

/** Toronto hour, wherever the MacBook happens to be. */
function torontoHour(now = new Date()): number {
	return Number(
		new Intl.DateTimeFormat("en-CA", {
			hour: "numeric",
			hourCycle: "h23",
			timeZone: "America/Toronto",
		}).format(now),
	);
}

/** Night mode: 22:00 to 07:00 Toronto, Dex sleeps and the note hides. */
function isNight(now = new Date()): boolean {
	const hour = torontoHour(now);
	return hour >= 22 || hour < 7;
}

function svg(body: string): string {
	const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <defs><clipPath id="key"><rect width="144" height="144" rx="18"/></clipPath></defs>
  <g clip-path="url(#key)">
  <rect width="144" height="144" fill="${BG}"/>
  <circle cx="126" cy="10" r="34" fill="${colors.teal}" fill-opacity="0.10"/>
  <circle cx="8" cy="138" r="30" fill="${colors.gold}" fill-opacity="0.08"/>
  ${body}
  </g>
</svg>`;
	return `data:image/svg+xml;base64,${Buffer.from(doc).toString("base64")}`;
}

/**
 * Sleeping Dex, 22:00-07:00 Toronto: dimmed avatar still, moon,
 * twinkling stars, drifting Zzz (phase advances with the 2s status
 * poll). The note is hidden; pressing the key peeks at it briefly.
 */
function sleepingImage(): string {
	const phase = Math.floor(Date.now() / 900) % 3;
	const stars = [
		[18, 22], [42, 12], [66, 26], [96, 14], [122, 30], [30, 48],
		[118, 58], [14, 82], [130, 92], [52, 10], [84, 40], [108, 78],
	]
		.map(([x, y], i) => {
			const opacity = (i + phase) % 3 === 0 ? 0.95 : 0.35;
			return `<circle cx="${x}" cy="${y}" r="${i % 4 === 0 ? 2 : 1.3}" fill="#f5f1e6" fill-opacity="${opacity}"/>`;
		})
		.join("");
	const zzz = [0, 1, 2]
		.map((i) => {
			const active = i === phase;
			const x = 96 + i * 14;
			const y = 58 - i * 15;
			const size = 15 + i * 6;
			return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="800" fill="${colors.teal}" fill-opacity="${active ? 1 : 0.38}">Z</text>`;
		})
		.join("");
	const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144" xmlns:xlink="http://www.w3.org/1999/xlink">
  <defs><clipPath id="key"><rect width="144" height="144" rx="18"/></clipPath></defs>
  <g clip-path="url(#key)">
  <image width="144" height="144" xlink:href="${DEX_IDLE_FRAMES[0]}"/>
  <rect width="144" height="144" fill="#0b0b20" opacity="0.58"/>
  ${stars}
  <path d="M126 12a13 13 0 1 0 8 22 16 16 0 0 1-8-22z" fill="${colors.gold}" fill-opacity="0.92"/>
  ${zzz}
  <text x="72" y="134" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="800" letter-spacing="2" fill="#c9c6e0">DEX IS ASLEEP</text>
  </g>
</svg>`;
	return `data:image/svg+xml;base64,${Buffer.from(doc).toString("base64")}`;
}

/**
 * Dex Note: one brief hourly line written by Dex (the Muse agent,
 * not the local model) into a JSON file on the Rack, served as the
 * `dexNote` field of /status.json. The note fills the key with no
 * header, kind label, or timestamp chrome. At night Dex sleeps and
 * a press peeks at the note.
 */
@action({ UUID: "net.adamstirtan.krelldeck.dex-note" })
export class DexNoteAction extends SingletonAction {
	private status: RackStatus | undefined;
	private peekUntil = 0;

	private readonly onStatus = async (status: RackStatus | undefined): Promise<void> => {
		this.status = status;
		await this.render();
	};

	override onWillAppear(ev: WillAppearEvent): void {
		statusFeed.subscribe(ev.action.id, this.onStatus);
	}

	override onWillDisappear(ev: WillDisappearEvent): void {
		statusFeed.unsubscribe(ev.action.id);
	}

	override async onKeyDown(_ev: KeyDownEvent): Promise<void> {
		if (isNight() && Date.now() >= this.peekUntil) {
			// Peek at the hidden note for a few seconds, then back to sleep.
			this.peekUntil = Date.now() + 8000;
		}
		await this.render();
	}

	private async render(): Promise<void> {
		const image = this.image();
		for (const key of this.actions) {
			if (!key.isKey()) continue;
			await key.setTitle("");
			await key.setImage(image);
		}
	}

	private image(): string {
		if (isNight() && Date.now() >= this.peekUntil) return sleepingImage();
		const note = this.status?.dexNote;
		if (!this.status) {
			return svg(`<text x="72" y="67" text-anchor="middle" font-family="${FONT}" font-size="22" font-weight="700" fill="${TEXT}">Rack is</text>
  <text x="72" y="94" text-anchor="middle" font-family="${FONT}" font-size="22" font-weight="700" fill="${TEXT}">unreachable</text>
  <rect x="52" y="112" width="40" height="5" rx="2.5" fill="${colors.red}"/>`);
		}
		if (!note?.ok || !note.text) {
			return svg(`<text x="72" y="67" text-anchor="middle" font-family="${FONT}" font-size="22" font-weight="700" fill="${TEXT}">No note</text>
  <text x="72" y="94" text-anchor="middle" font-family="${FONT}" font-size="22" font-weight="700" fill="${TEXT}">yet today.</text>`);
		}

		const updated = new Date(note.updatedAt ?? "").getTime();
		const stale = Number.isFinite(updated) && Date.now() - updated > 3 * 60 * 60_000;
		const { lines, size, lineHeight } = noteLayout(note.text);
		const blockHeight = (lines.length - 1) * lineHeight;
		const firstY = 72 - blockHeight / 2 + size * 0.36;
		const text = lines
			.map(
				(line, i) =>
					`<text x="72" y="${firstY + i * lineHeight}" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="650" fill="${TEXT}">${escapeXml(line)}</text>`,
			)
			.join("\n  ");
		// A stale note gets a quiet red rule along the bottom, no text.
		const staleRule = stale
			? `<rect x="52" y="134" width="40" height="5" rx="2.5" fill="${colors.red}"/>`
			: "";
		return svg(`${text}
  ${staleRule}`);
	}
}
