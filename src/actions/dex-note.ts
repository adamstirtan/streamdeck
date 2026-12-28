import {
	action,
	type KeyDownEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { config, type RackStatus, type ThinkingStatus } from "../lib/config.js";
import { isNightToronto, nightKey, sleepingImage } from "../lib/night-sky.js";
import { colors, escapeXml } from "../lib/ring.js";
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
 * Dex Note: one brief hourly line written by Dex (the Muse agent,
 * not the local model) into a JSON file on the Rack, served as the
 * `dexNote` field of /status.json. The note fills the key with no
 * header, kind label, or timestamp chrome. At night the key shows
 * a moon-and-stars face with the thinking-of-you counter instead:
 * no Dex image, so it never reads as a second Dex call button.
 * Pressing it at night increments the counter on the Rack; Dex
 * sees last night's total in the morning. Daytime is unchanged.
 */
@action({ UUID: "net.adamstirtan.krelldeck.dex-note" })
export class DexNoteAction extends SingletonAction {
	private status: RackStatus | undefined;
	/** Optimistic counter so a press updates the key immediately. */
	private thinkingCount: number | undefined;
	private thinkingNight: string | null | undefined;
	private pendingPresses = 0;
	private pressSequence = 0;

	private readonly onStatus = async (status: RackStatus | undefined): Promise<void> => {
		this.status = status;
		this.syncNight();
		const serverCount = status?.thinking?.count;
		if (serverCount !== undefined) {
			// While presses are in flight, never let a poll rewind the
			// optimistic count; otherwise the server is the truth.
			this.thinkingCount =
				this.pendingPresses > 0
					? Math.max(this.thinkingCount ?? 0, serverCount)
					: serverCount;
		}
		await this.render();
	};

	override onWillAppear(ev: WillAppearEvent): void {
		statusFeed.subscribe(ev.action.id, this.onStatus);
	}

	override onWillDisappear(ev: WillDisappearEvent): void {
		statusFeed.unsubscribe(ev.action.id);
	}

	/** A new night starts the counter at zero, server or no server. */
	private syncNight(): void {
		const key = nightKey();
		if (key !== this.thinkingNight) {
			this.thinkingNight = key;
			if (this.pendingPresses === 0) {
				this.thinkingCount = this.status?.thinking?.count ?? 0;
			}
		}
	}

	override async onKeyDown(_ev: KeyDownEvent): Promise<void> {
		if (!isNightToronto()) return;
		this.syncNight();
		// Thinking of you: bump the key at once, then persist on the
		// Rack through the status server's one write endpoint.
		this.thinkingCount = (this.thinkingCount ?? this.status?.thinking?.count ?? 0) + 1;
		this.pendingPresses += 1;
		const sequence = ++this.pressSequence;
		await this.render();
		try {
			const response = await fetch(config.thinkingUrl, {
				method: "POST",
				signal: AbortSignal.timeout(3000),
			});
			if (response.ok && sequence === this.pressSequence) {
				const body = (await response.json()) as { thinking?: ThinkingStatus };
				if (body.thinking) {
					this.thinkingCount = Math.max(this.thinkingCount ?? 0, body.thinking.count);
				}
			}
		} catch {
			// Rack unreachable: the optimistic count stands until the
			// next successful poll resyncs it.
		} finally {
			this.pendingPresses -= 1;
			await this.render();
		}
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
		if (isNightToronto()) {
			return sleepingImage(this.thinkingCount ?? this.status?.thinking?.count ?? 0);
		}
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
