import {
	action,
	type KeyDownEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import type { GithubStatus, RackStatus } from "../lib/config.js";
import { statusFeed } from "../lib/status.js";

const BG = "#14142b";
const TEXT = "#f5f1e6";
/** GitHub contribution greens, level 0 (none) to 4 (most). */
const LEVELS = ["#21262d", "#0e4429", "#006d32", "#26a641", "#39d353"];

/**
 * GitHub contributions, previous 30 days, no titles: just the green
 * squares, oldest top-left, today bottom-right, 6 across by 5 down.
 * Data comes from the Rack status feed (server fetches and caches
 * the public contributions graph hourly, no token). Press toggles a
 * small 30-day total overlay.
 */
@action({ UUID: "net.adamstirtan.krelldeck.github" })
export class GithubAction extends SingletonAction {
	private showTotal = false;
	private latest: RackStatus | undefined;

	private readonly onStatus = async (status: RackStatus | undefined): Promise<void> => {
		this.latest = status;
		await this.renderAll();
	};

	override onWillAppear(ev: WillAppearEvent): void {
		statusFeed.subscribe(ev.action.id, this.onStatus);
	}

	override onWillDisappear(ev: WillDisappearEvent): void {
		statusFeed.unsubscribe(ev.action.id);
	}

	override async onKeyDown(_ev: KeyDownEvent): Promise<void> {
		this.showTotal = !this.showTotal;
		await this.renderAll();
	}

	private async renderAll(): Promise<void> {
		const image = this.render(this.latest?.github);
		for (const key of this.actions) {
			if (!key.isKey()) continue;
			await key.setTitle("");
			await key.setImage(image);
		}
	}

	private render(github: GithubStatus | undefined): string {
		const days = github?.ok ? github.days.slice(-30) : [];
		const cols = 6;
		const rows = 5;
		const pad = 12;
		const gap = 4;
		const cell = (144 - pad * 2 - gap * (cols - 1)) / cols;
		const gridHeight = rows * cell + (rows - 1) * gap;
		const top = (144 - gridHeight) / 2;

		let squares = "";
		for (let i = 0; i < cols * rows; i += 1) {
			const day = days[i];
			const level = day ? Math.max(0, Math.min(4, day.level)) : 0;
			const x = pad + (i % cols) * (cell + gap);
			const y = top + Math.floor(i / cols) * (cell + gap);
			const isToday = i === days.length - 1 && days.length > 0;
			squares += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cell.toFixed(1)}" height="${cell.toFixed(1)}" rx="3" fill="${LEVELS[level]}"${isToday ? ` stroke="${TEXT}" stroke-opacity="0.55" stroke-width="1.5"` : ""}/>`;
		}

		const total =
			this.showTotal && github?.ok
				? `<g><rect x="86" y="112" width="50" height="24" rx="12" fill="#000000" fill-opacity="0.72"/><text x="111" y="129" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="15" font-weight="800" fill="${LEVELS[4]}">${github.total}</text></g>`
				: "";
		const down =
			!github?.ok
				? `<rect x="3" y="3" width="138" height="138" rx="16" fill="none" stroke="#f87171" stroke-width="3"/>`
				: "";

		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="18" fill="${BG}"/>
  ${squares}
  ${total}
  ${down}
</svg>`;
		return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
	}
}
