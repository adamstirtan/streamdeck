import { execFile } from "node:child_process";

import {
	action,
	type KeyDownEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { DEX_IDLE_FRAMES } from "../lib/dex-frames.js";

const FRAME_MS = 100; // 10 fps, matches the generated idle frames
const FRAMES_PER_LOOP = DEX_IDLE_FRAMES.length; // 5 second idle loop

/**
 * Permission-denied state: a still Dex dimmed under an honest label,
 * shown for a few seconds instead of failing silently.
 */
function errorImage(): string {
	const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144" xmlns:xlink="http://www.w3.org/1999/xlink">
  <defs><clipPath id="key"><rect width="144" height="144" rx="18"/></clipPath></defs>
  <g clip-path="url(#key)">
  <image width="144" height="144" xlink:href="${DEX_IDLE_FRAMES[0]}"/>
  <rect width="144" height="144" fill="#14142b" opacity="0.62"/>
  <text x="72" y="70" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="16" font-weight="800" letter-spacing="1" fill="#f5f1e6">ALLOW ACCESS</text>
  <text x="72" y="90" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="11.5" fill="#c9c6e0">Accessibility, Stream Deck</text>
  </g>
</svg>`;
	return `data:image/svg+xml;base64,${Buffer.from(doc).toString("base64")}`;
}

const ERROR_IMAGE = errorImage();

/**
 * Dex summon: animated idle of the current Dex avatar (blond hair,
 * black hoodie, teal pixel tee, handheld console), press sends
 * Command+Option+Space to start a voice call with Dex. The keystroke
 * goes through System Events, so first press may prompt for
 * Accessibility / Automation permission for the Stream Deck app.
 * Animation only runs while the key is visible. Frames are generated
 * by tools/generate-dex-frames.py from the avatar idle video.
 */
@action({ UUID: "net.adamstirtan.krelldeck.dex" })
export class DexAction extends SingletonAction {
	private timer: ReturnType<typeof setInterval> | undefined;
	private frameIndex = 0;
	private errorUntil = 0;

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
		const image = Date.now() < this.errorUntil ? ERROR_IMAGE : DEX_IDLE_FRAMES[this.frameIndex];
		for (const key of this.actions) {
			if (!key.isKey()) continue;
			if (force) await key.setTitle("");
			await key.setImage(image);
		}
	}
}
