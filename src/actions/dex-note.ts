import {
	action,
	type KeyDownEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import type { DexNoteStatus, RackStatus } from "../lib/config.js";
import { colors, escapeXml } from "../lib/ring.js";
import { DEX_IDLE_FRAMES } from "../lib/dex-frames.js";
import { statusFeed } from "../lib/status.js";

const FONT = "Helvetica, Arial, sans-serif";
const BG = "#14142b";
const PANEL = "#1d1d3d";
const TEXT = "#f5f1e6";
const MUTED = "#9a97b8";
const KIND_LABEL: Record<string, string> = {
	reminder: "REMINDER",
	weather: "WEATHER",
	health: "HEALTH",
	family: "FAMILY",
	work: "WORK",
	fun: "JUST SAYING",
	general: "FOR YOU",
};

/** Wrap note text into at most four readable lines for a 72px key. */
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
	if (lines.length > 4) {
		const kept = lines.slice(0, 4);
		kept[3] = `${kept[3].slice(0, Math.max(1, perLine - 1)).trimEnd()}…`;
		return kept;
	}
	return lines.length ? lines : ["No note yet."];
}

function noteLayout(text: string): { lines: string[]; size: number; lineHeight: number } {
	const length = text.trim().length;
	if (length <= 42) return { lines: wrapNote(text, 13), size: 20, lineHeight: 25 };
	if (length <= 72) return { lines: wrapNote(text, 14), size: 18, lineHeight: 23 };
	return { lines: wrapNote(text, 15), size: 16, lineHeight: 21 };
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

function updatedLabel(note: DexNoteStatus): string {
	const date = new Date(note.updatedAt ?? "");
	if (Number.isNaN(date.getTime())) return "DEX";
	const time = date.toLocaleTimeString("en-CA", {
		hour: "numeric",
		minute: "2-digit",
		hour12: true,
	});
	return `${time.toUpperCase()} · DEX`;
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

function header(kind: string | undefined, stale: boolean): string {
	const label = KIND_LABEL[kind ?? "general"] ?? "FOR YOU";
	// Mini Dex mark: gold orbit ellipse, amber core, teal companion.
	return `<g transform="translate(13 10)">
    <ellipse cx="13" cy="13" rx="13" ry="5.5" fill="none" stroke="${colors.gold}" stroke-width="2" transform="rotate(-18 13 13)"/>
    <circle cx="13" cy="13" r="6.5" fill="#f2c14e"/>
    <circle cx="10.8" cy="12.2" r="1" fill="#241a08"/>
    <circle cx="15.2" cy="12.2" r="1" fill="#241a08"/>
    <circle cx="24" cy="7" r="2.6" fill="${colors.teal}"/>
  </g>
  <text x="48" y="24" font-family="${FONT}" font-size="13" font-weight="800" letter-spacing="1.4" fill="${colors.gold}">DEX NOTE</text>
  <text x="131" y="24" text-anchor="end" font-family="${FONT}" font-size="9" font-weight="700" letter-spacing="0.7" fill="${stale ? colors.red : MUTED}">${escapeXml(label)}</text>
  <line x1="13" y1="34" x2="131" y2="34" stroke="#2a2a4a" stroke-width="2"/>`;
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
 * `dexNote` field of /status.json. Press toggles a details view with
 * the note kind and when it was written.
 */
@action({ UUID: "net.adamstirtan.krelldeck.dex-note" })
export class DexNoteAction extends SingletonAction {
	private status: RackStatus | undefined;
	private showDetails = false;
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
			this.showDetails = false;
		} else {
			this.showDetails = !this.showDetails;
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
			return svg(`${header("general", true)}
  <text x="72" y="76" text-anchor="middle" font-family="${FONT}" font-size="20" font-weight="700" fill="${TEXT}">Rack is</text>
  <text x="72" y="101" text-anchor="middle" font-family="${FONT}" font-size="20" font-weight="700" fill="${TEXT}">unreachable</text>
  <text x="72" y="130" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" letter-spacing="1" fill="${colors.red}">DOWN</text>`);
		}
		if (!note?.ok || !note.text) {
			return svg(`${header("general", false)}
  <text x="72" y="76" text-anchor="middle" font-family="${FONT}" font-size="19" font-weight="700" fill="${TEXT}">No note</text>
  <text x="72" y="100" text-anchor="middle" font-family="${FONT}" font-size="19" font-weight="700" fill="${TEXT}">yet today.</text>
  <text x="72" y="130" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" letter-spacing="1" fill="${MUTED}">DEX WILL WRITE ONE</text>`);
		}

		const updated = new Date(note.updatedAt ?? "").getTime();
		const stale = Number.isFinite(updated) && Date.now() - updated > 3 * 60 * 60_000;
		if (this.showDetails) {
			const when = new Date(note.updatedAt ?? "").toLocaleString("en-CA", {
				weekday: "short",
				hour: "numeric",
				minute: "2-digit",
			});
			return svg(`${header(note.kind, stale)}
  <rect x="12" y="48" width="120" height="58" rx="12" fill="${PANEL}"/>
  <text x="72" y="72" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="800" letter-spacing="1" fill="${TEXT}">${escapeXml((KIND_LABEL[note.kind ?? "general"] ?? "FOR YOU"))}</text>
  <text x="72" y="95" text-anchor="middle" font-family="${FONT}" font-size="14" fill="${MUTED}">${escapeXml(when)}</text>
  <text x="72" y="130" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" letter-spacing="1" fill="${MUTED}">PRESS FOR NOTE</text>`);
		}

		const { lines, size, lineHeight } = noteLayout(note.text);
		const blockHeight = (lines.length - 1) * lineHeight;
		const firstY = 82 - blockHeight / 2;
		const text = lines
			.map(
				(line, i) =>
					`<text x="72" y="${firstY + i * lineHeight}" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="650" fill="${TEXT}">${escapeXml(line)}</text>`,
			)
			.join("\n  ");
		return svg(`${header(note.kind, stale)}
  ${text}
  <text x="72" y="132" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="700" letter-spacing="1" fill="${stale ? colors.red : MUTED}">${escapeXml(updatedLabel(note))}</text>`);
	}
}
