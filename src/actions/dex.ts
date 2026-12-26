import { execFile } from "node:child_process";

import {
	action,
	type KeyDownEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { colors } from "../lib/ring.js";

const BG = "#14142b";
const TEXT = "#f5f1e6";
const AMBER = "#f2c14e";
const FRAME_MS = 84; // ~12 fps, gentle on the deck and the CPU
const FRAMES_PER_LOOP = 48; // 4 second idle loop

function svg(body: string): string {
	const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <defs>
    <clipPath id="key"><rect width="144" height="144" rx="18"/></clipPath>
    <radialGradient id="core" cx="42%" cy="38%" r="75%">
      <stop offset="0%" stop-color="#ffe9b0"/>
      <stop offset="45%" stop-color="${AMBER}"/>
      <stop offset="100%" stop-color="#c47f1d"/>
    </radialGradient>
    <radialGradient id="halo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${AMBER}" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="${AMBER}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <g clip-path="url(#key)">
  <rect width="144" height="144" fill="${BG}"/>
  ${body}
  </g>
</svg>`;
	return `data:image/svg+xml;base64,${Buffer.from(doc).toString("base64")}`;
}

// Fixed starfield, twinkle phase per star. Deterministic so frames
// can be precomputed once and reused forever.
const STARS: Array<[number, number, number, number]> = [
	[18, 24, 1.6, 0.0],
	[122, 18, 1.3, 1.7],
	[132, 58, 1.8, 3.1],
	[12, 86, 1.4, 2.2],
	[28, 124, 1.7, 4.4],
	[118, 126, 1.4, 5.3],
	[96, 12, 1.2, 0.9],
	[52, 16, 1.2, 2.8],
	[136, 104, 1.3, 1.2],
	[8, 46, 1.2, 5.8],
];

const TILT = -18; // degrees, the signature tilted orbit
const CX = 72;
const CY = 72;
const RX = 54; // orbit ellipse radii before tilt
const RY = 21;

/** Point on the tilted orbit for angle theta, plus whether it is in front. */
function orbitPoint(theta: number): { x: number; y: number; front: boolean } {
	const ex = RX * Math.cos(theta);
	const ey = RY * Math.sin(theta);
	const t = (TILT * Math.PI) / 180;
	return {
		x: CX + ex * Math.cos(t) - ey * Math.sin(t),
		y: CY + ex * Math.sin(t) + ey * Math.cos(t),
		// sin(theta) > 0 is the near side of the ellipse, drawn over the core.
		front: Math.sin(theta) > 0,
	};
}

/**
 * One idle frame. Dex is a familiar made of light and geometry: a warm
 * amber core with two quiet eyes, a tilted gold orbit ring, and the
 * small teal companion riding it, passing behind and in front of the
 * core. The whole figure bobs, the ring wobbles a degree or two, the
 * halo breathes, and Dex blinks once per loop.
 */
function frame(index: number, pressed = false): string {
	const phase = (index / FRAMES_PER_LOOP) * Math.PI * 2;
	const bob = Math.sin(phase * 2) * 2.4;
	const wobble = Math.sin(phase) * 1.6;
	const haloR = 46 + Math.sin(phase * 2) * 4 + (pressed ? 14 : 0);
	const coreR = 25 + Math.sin(phase * 2 + 0.6) * 0.9 + (pressed ? 2.5 : 0);
	// Blink: eyes flatten for two frames near the end of the loop.
	const blink = index === 40 || index === 41;
	const eyeRy = blink ? 0.8 : 3.4;

	const stars = STARS.map(([x, y, r, p]) => {
		const o = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(phase * 2 + p));
		return `<circle cx="${x}" cy="${y}" r="${r}" fill="${TEXT}" opacity="${o.toFixed(2)}"/>`;
	}).join("\n  ");

	// Companion makes one full orbit per loop. A short fading trail
	// of smaller dots sells the motion at 12 fps.
	const theta = phase - Math.PI / 2;
	const companion = (dt: number, r: number, opacity: number): string => {
		const p = orbitPoint(theta - dt);
		return `<circle cx="${p.x.toFixed(1)}" cy="${(p.y + bob * 0.55).toFixed(1)}" r="${r}" fill="${colors.teal}" opacity="${opacity}"/>`;
	};
	const front = orbitPoint(theta).front;
	const trail = [companion(0.34, 2.2, 0.28), companion(0.2, 3.2, 0.5), companion(0.09, 4.4, 0.75)].join("\n  ");
	const companionDot = companion(0, 6.2, 1);

	const ring = `<g transform="translate(0 ${bob.toFixed(1)}) rotate(${(TILT + wobble).toFixed(2)} ${CX} ${CY})">
    <ellipse cx="${CX}" cy="${CY}" rx="${RX}" ry="${RY}" fill="none" stroke="${colors.gold}" stroke-width="4.5" opacity="0.92"/>
  </g>`;

	const core = `<circle cx="${CX}" cy="${(CY + bob).toFixed(1)}" r="${haloR.toFixed(1)}" fill="url(#halo)"/>
  <circle cx="${CX}" cy="${(CY + bob).toFixed(1)}" r="${coreR.toFixed(1)}" fill="url(#core)"/>
  <ellipse cx="${CX - 9}" cy="${(CY + bob - 2).toFixed(1)}" rx="3.1" ry="${eyeRy}" fill="#241a08"/>
  <ellipse cx="${CX + 9}" cy="${(CY + bob - 2).toFixed(1)}" rx="3.1" ry="${eyeRy}" fill="#241a08"/>
  <path d="M ${CX - 7} ${(CY + bob + 8).toFixed(1)} Q ${CX} ${(CY + bob + 13).toFixed(1)} ${CX + 7} ${(CY + bob + 8).toFixed(1)}" fill="none" stroke="#241a08" stroke-width="2.6" stroke-linecap="round"/>`;

	// Back half: ring and companion behind the core. Front half: over it.
	// Splitting by drawing the ring twice with the core between is not
	// exact, but at key size the companion occlusion carries the effect.
	return svg(`${stars}
  ${front ? ring : `${ring}\n  ${trail}\n  ${companionDot}`}
  ${core}
  ${front ? `${trail}\n  ${companionDot}` : ""}`);
}

const IDLE_FRAMES: string[] = Array.from({ length: FRAMES_PER_LOOP }, (_, i) => frame(i));

function errorImage(): string {
	return svg(`<circle cx="72" cy="58" r="30" fill="url(#halo)"/>
  <circle cx="72" cy="58" r="22" fill="url(#core)"/>
  <text x="72" y="112" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="15" font-weight="800" letter-spacing="1" fill="${TEXT}">ALLOW ACCESS</text>
  <text x="72" y="130" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="11.5" fill="#9a97b8">Accessibility, Stream Deck</text>`);
}

/**
 * Dex summon: animated idle Dex (tilted gold orbit, teal companion),
 * press sends Command+Option+Space to start a voice call with Dex.
 * The keystroke goes through System Events, so first press may prompt
 * for Accessibility / Automation permission for the Stream Deck app.
 * Animation only runs while the key is visible.
 */
@action({ UUID: "net.adamstirtan.krelldeck.dex" })
export class DexAction extends SingletonAction {
	private timer: ReturnType<typeof setInterval> | undefined;
	private frameIndex = 0;
	private errorUntil = 0;
	private pressedUntil = 0;

	override onWillAppear(_ev: WillAppearEvent): void {
		if (this.timer !== undefined) return;
		this.timer = setInterval(() => {
			if (this.actions.length === 0) {
				this.stop();
				return;
			}
			void this.render();
			this.frameIndex = (this.frameIndex + 1) % FRAMES_PER_LOOP;
		}, FRAME_MS);
		void this.render();
	}

	override onWillDisappear(_ev: WillDisappearEvent): void {
		if (this.actions.length === 0) this.stop();
	}

	private stop(): void {
		if (this.timer !== undefined) clearInterval(this.timer);
		this.timer = undefined;
	}

	override async onKeyDown(_ev: KeyDownEvent): Promise<void> {
		this.pressedUntil = Date.now() + 350;
		await this.render(true);
		const ok = await new Promise<boolean>((resolve) => {
			execFile(
				"/usr/bin/osascript",
				[
					"-e",
					'tell application "System Events" to key code 49 using {command down, option down}',
				],
				{ timeout: 5000 },
				(error) => resolve(!error),
			);
		});
		if (!ok) {
			// Permission denied or System Events unavailable: say so on
			// the key for a few seconds instead of failing silently.
			this.errorUntil = Date.now() + 4000;
			await this.render(true);
		}
	}

	private async render(force = false): Promise<void> {
		const now = Date.now();
		const image =
			now < this.errorUntil
				? errorImage()
				: now < this.pressedUntil
					? frame(this.frameIndex, true)
					: IDLE_FRAMES[this.frameIndex];
		for (const key of this.actions) {
			if (!key.isKey()) continue;
			if (force) await key.setTitle("");
			await key.setImage(image);
		}
	}
}
