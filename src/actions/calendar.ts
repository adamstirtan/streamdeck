import {
	action,
	type KeyDownEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { config, type CalendarEvent, type RackStatus } from "../lib/config.js";
import { colors, escapeXml } from "../lib/ring.js";
import { statusFeed } from "../lib/status.js";

const views = ["next", "today", "details"] as const;
type View = (typeof views)[number];

const FONT = "Helvetica, Arial, sans-serif";
const BG = "#14142b";
const TEXT = "#f5f1e6";
const MUTED = "#9a97b8";
const CALENDAR_COLORS: Record<string, string> = {
	Family: "#2563eb",
	Andrea: "#db2777",
	Adam: "#16a34a",
};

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

function calendarColor(next: CalendarEvent | undefined): string {
	return (next && CALENDAR_COLORS[next.calendar]) || colors.teal;
}

/** Top-band countdown: NOW, IN 45M, IN 2H 15M, IN 1D 4H. */
function countdown(next: CalendarEvent, now: Date): string {
	const diffMs = new Date(next.start).getTime() - now.getTime();
	if (diffMs <= 0) return "NOW";
	const minutes = Math.ceil(diffMs / 60_000);
	if (minutes < 60) return `IN ${minutes}M`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) {
		const rest = minutes % 60;
		return rest ? `IN ${hours}H ${rest}M` : `IN ${hours}H`;
	}
	const days = Math.floor(hours / 24);
	const restHours = hours % 24;
	return days < 7 && restHours ? `IN ${days}D ${restHours}H` : `IN ${days}D`;
}

function dayOffset(start: Date, now: Date): number {
	const a = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	const b = new Date(start.getFullYear(), start.getMonth(), start.getDate());
	return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

/** Bottom subtitle: TODAY 4PM, TOMORROW 12PM, MON 3PM. */
function subtitle(next: CalendarEvent, now: Date): string {
	const start = new Date(next.start);
	const end = new Date(next.end);
	if (start.getTime() <= now.getTime() && end.getTime() > now.getTime()) {
		return next.allDay ? "ALL DAY" : `UNTIL ${timeLabel(end).toUpperCase()}`;
	}
	const offset = dayOffset(start, now);
	const day =
		offset === 0
			? "TODAY"
			: offset === 1
				? "TOMORROW"
				: offset < 7
					? weekday(start).toUpperCase()
					: start
							.toLocaleDateString("en-CA", { day: "numeric", month: "short" })
							.toUpperCase();
	return next.allDay ? `${day} ALL DAY` : `${day} ${timeLabel(start).toUpperCase()}`;
}

function svg(body: string): string {
	const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <defs><clipPath id="key"><rect width="144" height="144" rx="18"/></clipPath></defs>
  <g clip-path="url(#key)">
  <rect width="144" height="144" fill="${BG}"/>
  ${body}
  </g>
</svg>`;
	return `data:image/svg+xml;base64,${Buffer.from(doc).toString("base64")}`;
}

/** Coloured top band, with an optional tiny remaining-today count. */
function band(label: string, color: string, remaining = 0): string {
	const count =
		remaining > 0
			? `<circle cx="128" cy="20" r="11" fill="rgba(255,255,255,0.22)"/>
  <text x="128" y="25" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="800" fill="#ffffff">${remaining > 9 ? "9+" : remaining}</text>`
			: "";
	return `<rect width="144" height="40" fill="${color}"/>
  <text x="${remaining > 0 ? 63 : 72}" y="27" text-anchor="middle" font-family="${FONT}" font-size="20" font-weight="800" letter-spacing="0.5" fill="#ffffff">${escapeXml(label)}</text>
  ${count}`;
}

function titleText(title: string, centreY = 84): string {
	const lines = wrapTitle(title, 14);
	const longest = Math.max(...lines.map((line) => line.length));
	const size = longest <= 10 ? 22 : longest <= 12 ? 20 : 18;
	const firstY = lines.length === 1 ? centreY + 7 : centreY - 6;
	return lines
		.map(
			(line, i) =>
				`<text x="72" y="${firstY + i * 25}" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="650" fill="${TEXT}">${escapeXml(line)}</text>`,
		)
		.join("\n  ");
}

function bottom(label: string): string {
	const size = label.length > 17 ? 12 : label.length > 14 ? 13 : 15;
	return `<text x="72" y="130" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="600" letter-spacing="1" fill="${MUTED}">${escapeXml(label)}</text>`;
}

/**
 * Calendar: next event countdown and how many remain today, from the
 * `calendar` field of the Rack status feed (EventKit helper, sampled
 * every 60s). Top band is coloured by calendar: blue Family, pink
 * Andrea, green Adam. Press cycles next / today count / details.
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
			return svg(`${band("DOWN", colors.red)}
  ${titleText("No calendar access")}
  ${bottom(s ? "CHECK RACK GRANT" : config.rackHost.toUpperCase())}`);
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
			return svg(`${band("FREE", colors.teal, cal.remainingToday)}
  ${titleText("Nothing coming up")}
  ${bottom("NEXT 7 DAYS")}`);
		}
		return svg(`${band(countdown(next, now), calendarColor(next), cal.remainingToday)}
  ${titleText(next.title)}
  ${bottom(subtitle(next, now))}`);
	}

	private todayImage(s: RackStatus, now: Date): string {
		const cal = s.calendar!;
		const next = cal.next;
		const label = `${cal.remainingToday} LEFT TODAY`;
		if (!next) {
			return svg(`${band(label, colors.teal)}
  ${titleText("Nothing coming up")}
  ${bottom("NEXT 7 DAYS")}`);
		}
		return svg(`${band(label, calendarColor(next))}
  ${titleText(next.title)}
  ${bottom(subtitle(next, now))}`);
	}

	private detailsImage(s: RackStatus, now: Date): string {
		const cal = s.calendar!;
		const next = cal.next;
		if (!next) {
			return svg(`${band("FREE", colors.teal, cal.remainingToday)}
  ${titleText("Nothing coming up")}
  ${bottom("NEXT 7 DAYS")}`);
		}
		const start = new Date(next.start);
		const end = new Date(next.end);
		const when = next.allDay
			? subtitle(next, now)
			: `${subtitle(next, now)}-${timeLabel(end).toUpperCase()}`;
		return svg(`${band(next.calendar.toUpperCase(), calendarColor(next), cal.remainingToday)}
  ${titleText(next.title)}
  ${bottom(when)}`);
	}
}
