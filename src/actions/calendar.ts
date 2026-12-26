import {
	action,
	type KeyDownEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { config, type CalendarEvent, type RackStatus } from "../lib/config.js";
import { colors, escapeXml, ringImage } from "../lib/ring.js";
import { statusFeed } from "../lib/status.js";

const views = ["next", "today", "details"] as const;
type View = (typeof views)[number];

const FONT = "Helvetica, Arial, sans-serif";
const BG = "#14142b";
const TEXT = "#f5f1e6";
const MUTED = "#9a97b8";
const TRACK = "#2a2a4a";

/** Wrap a title into at most two short lines for a 72px key. */
function wrapTitle(title: string, perLine = 16): string[] {
	const words = title
		.trim()
		.split(/\s+/)
		.filter(Boolean)
		.map((w) => (w.length > perLine ? `${w.slice(0, perLine - 1)}…` : w));
	const lines: string[] = [];
	let line = "";
	for (const word of words) {
		if (!line) {
			line = word;
		} else if (`${line} ${word}`.length <= perLine) {
			line = `${line} ${word}`;
		} else {
			lines.push(line);
			line = word;
			if (lines.length === 2) break;
		}
	}
	if (lines.length < 2 && line) lines.push(line);
	if (lines.length === 2) {
		const shown = lines.join(" ").length;
		if (shown < title.trim().length) {
			lines[1] = `${lines[1].slice(0, perLine - 1).trimEnd()}…`;
		}
	}
	return lines.length ? lines : ["(untitled)"];
}

function timeLabel(date: Date): string {
	const hour24 = date.getHours();
	const suffix = hour24 >= 12 ? "pm" : "am";
	const hour = hour24 % 12 || 12;
	const minute = date.getMinutes();
	return minute ? `${hour}:${String(minute).padStart(2, "0")}${suffix}` : `${hour}${suffix}`;
}

function weekday(date: Date): string {
	return date.toLocaleDateString("en-CA", { weekday: "short" });
}

function sameDay(a: Date, b: Date): boolean {
	return (
		a.getFullYear() === b.getFullYear() &&
		a.getMonth() === b.getMonth() &&
		a.getDate() === b.getDate()
	);
}

/**
 * Big countdown: NOW, 45m, 2h15 while it is today; Mon 3pm once it
 * is another day, since a duration stops meaning much overnight.
 */
function countdown(next: CalendarEvent, now: Date): string {
	const start = new Date(next.start);
	const diffMs = start.getTime() - now.getTime();
	if (diffMs <= 0) return "NOW";
	if (next.allDay) return sameDay(start, now) ? "TODAY" : weekday(start);
	if (!sameDay(start, now)) return `${weekday(start)} ${timeLabel(start)}`;
	const minutes = Math.ceil(diffMs / 60_000);
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	return rest ? `${hours}h${String(rest).padStart(2, "0")}` : `${hours}h`;
}

function isUrgent(next: CalendarEvent, now: Date): boolean {
	const diffMs = new Date(next.start).getTime() - now.getTime();
	return diffMs <= 30 * 60_000;
}

function dots(count: number, color: string, cx = 72, y = 128): string {
	const shown = Math.min(count, 6);
	if (!shown) return "";
	const gap = 14;
	const x0 = cx - ((shown - 1) * gap) / 2;
	return Array.from({ length: shown }, (_, i) => {
		const extra = count > 6 && i === shown - 1;
		return extra
			? `<text x="${x0 + i * gap}" y="${y + 4}" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="800" fill="${color}">+</text>`
			: `<circle cx="${x0 + i * gap}" cy="${y}" r="4" fill="${color}"/>`;
	}).join("\n  ");
}

function svg(body: string): string {
	const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="18" fill="${BG}"/>
  ${body}
</svg>`;
	return `data:image/svg+xml;base64,${Buffer.from(doc).toString("base64")}`;
}

function header(color: string): string {
	return `<text x="12" y="30" font-family="${FONT}" font-size="15" font-weight="700" letter-spacing="2" fill="${MUTED}">CAL</text>
  <circle cx="128" cy="24" r="5" fill="${color}"/>`;
}

/**
 * Calendar: next event countdown and how many remain today, from the
 * `calendar` field of the Rack status feed (EventKit helper, sampled
 * every 60s). Gold inside 30 minutes, teal otherwise. Press cycles
 * next / today count / event details.
 */
@action({ UUID: "net.adamstirtan.krelldeck.calendar" })
export class CalendarAction extends SingletonAction {
	private status: RackStatus | undefined;
	private view: View = "next";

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
		this.view = views[(views.indexOf(this.view) + 1) % views.length];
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
		const s = this.status;
		if (!s || !s.calendar?.ok) {
			return ringImage({
				percent: 0,
				label: "CAL",
				value: "DOWN",
				detail: s ? "no access" : config.rackHost,
				color: colors.red,
			});
		}
		const now = new Date();
		switch (this.view) {
			case "today":
				return this.todayImage(s, now);
			case "details":
				return this.detailsImage(s, now);
			default:
				return this.nextImage(s, now);
		}
	}

	private nextImage(s: RackStatus, now: Date): string {
		const cal = s.calendar!;
		const next = cal.next;
		if (!next) {
			return svg(`${header(colors.teal)}
  <text x="72" y="78" text-anchor="middle" font-family="${FONT}" font-size="34" font-weight="800" fill="${TEXT}">FREE</text>
  <text x="72" y="104" text-anchor="middle" font-family="${FONT}" font-size="15" fill="${MUTED}">nothing in 7 days</text>
  ${dots(cal.remainingToday, colors.teal)}`);
		}
		const urgent = isUrgent(next, now);
		const color = urgent ? colors.gold : colors.teal;
		const big = countdown(next, now);
		const bigSize = big.length > 7 ? 30 : big.length > 5 ? 36 : 44;
		const title = wrapTitle(next.title)
			.map(
				(line, i) =>
					`<text x="72" y="${96 + i * 19}" text-anchor="middle" font-family="${FONT}" font-size="16" font-weight="600" fill="${TEXT}">${escapeXml(line)}</text>`,
			)
			.join("\n  ");
		const left =
			cal.remainingToday > 0
				? `<text x="72" y="140" text-anchor="middle" font-family="${FONT}" font-size="13" fill="${MUTED}">${cal.remainingToday} left today</text>`
				: "";
		return svg(`${header(color)}
  <rect x="12" y="40" width="120" height="4" rx="2" fill="${TRACK}"/>
  <rect x="12" y="40" width="${urgent ? 120 : 40}" height="4" rx="2" fill="${color}"/>
  <text x="72" y="82" text-anchor="middle" font-family="${FONT}" font-size="${bigSize}" font-weight="800" fill="${urgent ? colors.gold : TEXT}">${escapeXml(big)}</text>
  ${title}
  ${left}`);
	}

	private todayImage(s: RackStatus, now: Date): string {
		const cal = s.calendar!;
		const next = cal.next;
		const color = next && isUrgent(next, now) ? colors.gold : colors.teal;
		const sub = next
			? `next ${countdown(next, now)}`
			: "nothing coming up";
		return svg(`${header(color)}
  <text x="72" y="84" text-anchor="middle" font-family="${FONT}" font-size="52" font-weight="800" fill="${TEXT}">${cal.remainingToday}</text>
  <text x="72" y="108" text-anchor="middle" font-family="${FONT}" font-size="15" fill="${MUTED}">left today</text>
  <text x="72" y="126" text-anchor="middle" font-family="${FONT}" font-size="14" fill="${color}">${escapeXml(sub)}</text>
  ${dots(cal.remainingToday, color, 72, 138)}`);
	}

	private detailsImage(s: RackStatus, _now: Date): string {
		const next = s.calendar!.next;
		if (!next) {
			return svg(`${header(colors.teal)}
  <text x="72" y="80" text-anchor="middle" font-family="${FONT}" font-size="26" font-weight="800" fill="${TEXT}">FREE</text>
  <text x="72" y="106" text-anchor="middle" font-family="${FONT}" font-size="15" fill="${MUTED}">nothing in 7 days</text>`);
		}
		const start = new Date(next.start);
		const end = new Date(next.end);
		const when = next.allDay
			? `${weekday(start)} all day`
			: `${weekday(start)} ${timeLabel(start)}-${timeLabel(end)}`;
		const title = wrapTitle(next.title, 18)
			.map(
				(line, i) =>
					`<text x="72" y="${92 + i * 19}" text-anchor="middle" font-family="${FONT}" font-size="16" font-weight="600" fill="${TEXT}">${escapeXml(line)}</text>`,
			)
			.join("\n  ");
		return svg(`${header(colors.teal)}
  <text x="72" y="62" text-anchor="middle" font-family="${FONT}" font-size="20" font-weight="800" fill="${TEXT}">${escapeXml(when)}</text>
  ${title}
  <text x="72" y="138" text-anchor="middle" font-family="${FONT}" font-size="13" fill="${MUTED}">${escapeXml(next.calendar)}</text>`);
	}
}
