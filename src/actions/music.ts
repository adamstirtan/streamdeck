import {
	action,
	type KeyDownEvent,
	type KeyUpEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { musicFeed, type MusicState } from "../lib/music.js";
import { colors, escapeXml } from "../lib/ring.js";

const FONT = "Helvetica, Arial, sans-serif";
const BG = "#14142b";
const TEXT = "#f5f1e6";
const MUTED = "#9a97b8";
const TRACK = "#2a2a4a";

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

function noteGlyph(cx: number, cy: number, scale: number, fill: string): string {
	return `<g transform="translate(${cx} ${cy}) scale(${scale})" fill="${fill}">
  <path d="M14 -34 L14 18 L-16 26 L-16 -22 Z" opacity="0.95"/>
  <ellipse cx="-24" cy="28" rx="13" ry="10" transform="rotate(-18 -24 28)"/>
  <ellipse cx="6" cy="20" rx="13" ry="10" transform="rotate(-18 6 20)"/>
</g>`;
}

function fallback(state: MusicState, verb: string): string {
	const label =
		state.error === "permission"
			? "ALLOW MUSIC"
			: state.error === "notrunning"
				? "OPEN MUSIC"
				: verb;
	const detail =
		state.error === "permission"
			? "Automation access"
			: state.error === "notrunning"
				? "not running"
				: "nothing playing";
	return svg(`${noteGlyph(72, 58, 0.9, colors.teal)}
  <text x="72" y="116" text-anchor="middle" font-family="${FONT}" font-size="16" font-weight="800" letter-spacing="1.5" fill="${TEXT}">${label}</text>
  <text x="72" y="134" text-anchor="middle" font-family="${FONT}" font-size="12" fill="${MUTED}">${detail}</text>`);
}

/** Seconds as m:ss, or h:mm:ss for long tracks. */
function formatTime(totalSeconds: number): string {
	const seconds = Math.max(0, Math.round(totalSeconds));
	const hours = Math.floor(seconds / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	const rest = String(seconds % 60).padStart(2, "0");
	return hours > 0
		? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
		: `${minutes}:${rest}`;
}

/**
 * Play/pause: album art full bleed, press toggles. A semi-transparent
 * strip flush with the bottom edge scrolls "artist - track" when it
 * does not fit, pausing at the start before looping; short text sits
 * centred and still. A thin gold progress bar runs along the very
 * bottom of the strip. Paused dims the art and shows a play triangle.
 */
@action({ UUID: "net.adamstirtan.krelldeck.music-play" })
export class MusicPlayAction extends SingletonAction {
	private state: MusicState = {};
	private trackId: string | undefined;
	private marqueeStart = Date.now();
	private timer: ReturnType<typeof setInterval> | undefined;
	private lastImage = "";

	private readonly onMusic = async (state: MusicState): Promise<void> => {
		this.state = state;
		if (state.trackId !== this.trackId) {
			this.trackId = state.trackId;
			this.marqueeStart = Date.now();
		}
		await this.render();
	};

	override onWillAppear(ev: WillAppearEvent): void {
		musicFeed.subscribe(ev.action.id, this.onMusic);
		// Marquee tick: cheap, and render() skips unchanged images.
		if (this.timer === undefined) {
			this.timer = setInterval(() => {
				if (this.actions.length === 0) {
					clearInterval(this.timer);
					this.timer = undefined;
					return;
				}
				void this.render();
			}, 150);
		}
	}

	override onWillDisappear(ev: WillDisappearEvent): void {
		musicFeed.unsubscribe(ev.action.id);
		if (this.actions.length === 0 && this.timer !== undefined) {
			clearInterval(this.timer);
			this.timer = undefined;
		}
	}

	override async onKeyDown(_ev: KeyDownEvent): Promise<void> {
		// Optimistic flip so the key answers instantly; the feed
		// refresh a moment later confirms the real state.
		if (this.state.trackId) {
			this.state = {
				...this.state,
				playerState: this.state.playerState === "playing" ? "paused" : "playing",
			};
			await this.render(true);
		}
		await musicFeed.command("playpause");
	}

	private async render(force = false): Promise<void> {
		const image = this.image();
		if (!force && image === this.lastImage) return;
		this.lastImage = image;
		for (const key of this.actions) {
			if (!key.isKey()) continue;
			await key.setTitle("");
			await key.setImage(image);
		}
	}

	private image(): string {
		const s = this.state;
		if (!s.trackId) return fallback(s, "PLAY");
		const playing = s.playerState === "playing";
		const art = s.artwork
			? `<image href="${s.artwork}" x="0" y="0" width="144" height="144" preserveAspectRatio="xMidYMid slice"/>`
			: noteGlyph(72, 62, 1.15, colors.gold);
		const paused = playing
			? ""
			: `<rect width="144" height="144" fill="#000000" fill-opacity="0.38"/>
  <circle cx="72" cy="60" r="27" fill="#000000" fill-opacity="0.45"/>
  <path d="M63 44 L63 76 L90 60 Z" fill="${TEXT}"/>`;
		const progress =
			s.duration && s.duration > 0
				? Math.max(0, Math.min(1, (s.position ?? 0) / s.duration))
				: 0;
		return svg(`${art}
  ${paused}
  ${this.marquee(s)}
  <rect x="0" y="140" width="144" height="4" fill="#000000" fill-opacity="0.45"/>
  <rect x="0" y="140" width="${(144 * progress).toFixed(1)}" height="4" fill="${colors.gold}"/>`);
	}

	/** Bottom strip: scrolling artist - track, art stays dominant. */
	private marquee(s: MusicState): string {
		const text = [s.artist, s.name].filter(Boolean).join(" - ");
		if (!text) return "";
		const fontSize = 17;
		// Rough Helvetica advance at this size; good enough to decide
		// whether the text fits and how far it must travel.
		const textWidth = text.length * 9.3;
		const strip = `<rect x="0" y="108" width="144" height="36" fill="#000000" fill-opacity="0.55"/>`;
		if (textWidth <= 132) {
			return `${strip}
  <text x="72" y="132" text-anchor="middle" font-family="${FONT}" font-size="${fontSize}" font-weight="600" fill="${TEXT}">${escapeXml(text)}</text>`;
		}
		const overflow = textWidth - 132;
		const holdStartMs = 1400;
		const scrollMs = (overflow / 30) * 1000; // 30 px per second
		const holdEndMs = 900;
		const cycle = holdStartMs + scrollMs + holdEndMs;
		const t = (Date.now() - this.marqueeStart) % cycle;
		const offset =
			t < holdStartMs
				? 0
				: t < holdStartMs + scrollMs
					? ((t - holdStartMs) / scrollMs) * overflow
					: overflow;
		return `${strip}
  <text x="${(6 - offset).toFixed(1)}" y="132" font-family="${FONT}" font-size="${fontSize}" font-weight="600" fill="${TEXT}">${escapeXml(text)}</text>`;
	}
}

/**
 * Next track: no title, Adam knows what the key does. A compact gold
 * skip glyph up top, the time remaining in the song big in the
 * middle (-1:23), a teal progress bar, and elapsed / total in small
 * type underneath. Press for next, long press (600ms+) for previous.
 */
@action({ UUID: "net.adamstirtan.krelldeck.music-next" })
export class MusicNextAction extends SingletonAction {
	private state: MusicState = {};
	private downAt = 0;

	private readonly onMusic = async (state: MusicState): Promise<void> => {
		this.state = state;
		await this.render();
	};

	override onWillAppear(ev: WillAppearEvent): void {
		musicFeed.subscribe(ev.action.id, this.onMusic);
	}

	override onWillDisappear(ev: WillDisappearEvent): void {
		musicFeed.unsubscribe(ev.action.id);
	}

	override onKeyDown(_ev: KeyDownEvent): void {
		this.downAt = Date.now();
	}

	override async onKeyUp(_ev: KeyUpEvent): Promise<void> {
		const held = Date.now() - this.downAt;
		await musicFeed.command(held >= 600 ? "previous track" : "next track");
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
		const s = this.state;
		if (!s.trackId) return fallback(s, "NO TRACK");
		const playing = s.playerState === "playing";
		const duration = s.duration && s.duration > 0 ? s.duration : 0;
		const position = Math.max(0, Math.min(duration, s.position ?? 0));
		const progress = duration > 0 ? position / duration : 0;
		const remaining = duration > 0 ? Math.ceil(duration - position) : 0;
		const remainingText = `-${formatTime(remaining)}`;
		const remainingSize = remainingText.length > 5 ? 38 : 46;
		const glyph = playing ? colors.gold : MUTED;
		return svg(`<path d="M36 20 L36 58 L64 39 Z" fill="${glyph}"/>
  <path d="M60 20 L60 58 L88 39 Z" fill="${glyph}" opacity="0.72"/>
  <rect x="90" y="20" width="8" height="38" rx="2" fill="${glyph}"/>
  <circle cx="116" cy="27" r="6" fill="${colors.teal}"/>
  <text x="72" y="108" text-anchor="middle" font-family="${FONT}" font-size="${remainingSize}" font-weight="800" fill="${playing ? TEXT : MUTED}">${remainingText}</text>
  <rect x="14" y="118" width="116" height="6" rx="3" fill="${TRACK}"/>
  <rect x="14" y="118" width="${(116 * progress).toFixed(1)}" height="6" rx="3" fill="${colors.teal}"/>
  <text x="14" y="141" font-family="${FONT}" font-size="14" font-weight="600" fill="${MUTED}">${formatTime(Math.floor(position))}</text>
  <text x="130" y="141" text-anchor="end" font-family="${FONT}" font-size="14" font-weight="600" fill="${MUTED}">${formatTime(Math.round(duration))}</text>`);
	}
}
