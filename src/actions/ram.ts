import {
	action,
	type KeyDownEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { config, type RackStatus } from "../lib/config.js";
import { colors, ringImage } from "../lib/ring.js";
import { statusFeed } from "../lib/status.js";

const views = ["chart", "numbers", "meter"] as const;
type View = (typeof views)[number];

const HISTORY = 48; // 48 samples at 2s = about 96 seconds of chart
const GIB = 1024 ** 3;

function usedBytes(s: RackStatus): number {
	return s.memory.usedBytes ?? Math.max(0, s.memory.totalBytes - s.memory.freeBytes);
}

function percent(s: RackStatus): number {
	return s.memory.totalBytes > 0 ? (usedBytes(s) / s.memory.totalBytes) * 100 : 0;
}

function gb(bytes: number): string {
	return `${(bytes / GIB).toFixed(1)}G`;
}

/** Gold normally, red when the mini is genuinely squeezed. */
function levelColor(pct: number): string {
	return pct > 90 ? colors.red : colors.gold;
}

/**
 * Rack RAM, GKrellM style: filled area chart of memory used, one big
 * GB value, tiny label. Press cycles area chart / used-total numbers
 * / percent meter. Data comes from the shared status feed.
 */
@action({ UUID: "net.adamstirtan.krelldeck.ram" })
export class RamAction extends SingletonAction {
	private status: RackStatus | undefined;
	private history: number[] = [];
	private view: View = "chart";

	private readonly onStatus = async (status: RackStatus | undefined): Promise<void> => {
		this.status = status;
		if (status) {
			this.history.push(percent(status));
			if (this.history.length > HISTORY) this.history.shift();
		}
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
		if (!s) {
			return ringImage({
				percent: 0,
				label: "RACK RAM",
				value: "DOWN",
				detail: config.rackHost,
				color: colors.red,
			});
		}
		switch (this.view) {
			case "numbers":
				return this.numbersImage(s);
			case "meter":
				return this.meterImage(s);
			default:
				return this.chartImage(s);
		}
	}

	private chartImage(s: RackStatus): string {
		const w = 144;
		const top = 52;
		const bottom = 132;
		const pct = percent(s);
		const color = levelColor(pct);
		const points = this.history.length > 1 ? this.history : [pct, pct];
		const step = w / (HISTORY - 1);
		const x0 = w - step * (points.length - 1);
		const coords = points.map((p, i) => {
			const x = x0 + i * step;
			const y = bottom - (Math.min(100, p) / 100) * (bottom - top);
			return `${x.toFixed(1)},${y.toFixed(1)}`;
		});
		const grid = [0.25, 0.5, 0.75]
			.map((f) => {
				const y = bottom - f * (bottom - top);
				return `<line x1="0" y1="${y}" x2="${w}" y2="${y}" stroke="#2a2a4a" stroke-width="1"/>`;
			})
			.join("");
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="18" fill="#14142b"/>
  ${grid}
  <polygon points="${x0.toFixed(1)},${bottom} ${coords.join(" ")} 144,${bottom}" fill="${color}" opacity="0.45"/>
  <polyline points="${coords.join(" ")}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round"/>
  <text x="12" y="30" font-family="Helvetica, Arial, sans-serif" font-size="15" font-weight="700" letter-spacing="2" fill="#9a97b8">RAM</text>
  <text x="132" y="42" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="34" font-weight="800" fill="#f5f1e6">${gb(usedBytes(s))}</text>
  <text x="132" y="126" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="15" font-weight="700" fill="#f5f1e6">${Math.round(pct)}%</text>
</svg>`;
		return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
	}

	private numbersImage(s: RackStatus): string {
		const swap = s.memory.swapUsedBytes;
		const rows: Array<[string, string]> = [
			["USED", gb(usedBytes(s))],
			["TOTAL", gb(s.memory.totalBytes)],
			["SWAP", swap !== undefined ? gb(swap) : "-"],
		];
		const body = rows
			.map(([label, value], i) => {
				const y = 72 + i * 30;
				return `<text x="16" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="14" font-weight="700" letter-spacing="1" fill="#9a97b8">${label}</text>
  <text x="128" y="${y}" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="800" fill="#f5f1e6">${value}</text>`;
			})
			.join("\n  ");
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="18" fill="#14142b"/>
  <text x="12" y="30" font-family="Helvetica, Arial, sans-serif" font-size="15" font-weight="700" letter-spacing="2" fill="#9a97b8">RAM</text>
  <text x="132" y="42" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="34" font-weight="800" fill="#f5f1e6">${Math.round(percent(s))}%</text>
  ${body}
</svg>`;
		return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
	}

	private meterImage(s: RackStatus): string {
		const pct = percent(s);
		const color = levelColor(pct);
		const barX = 12;
		const barW = 120;
		const fillW = Math.max(4, (Math.min(100, pct) / 100) * barW);
		const ticks = [0.25, 0.5, 0.75]
			.map((f) => {
				const x = barX + f * barW;
				return `<line x1="${x}" y1="86" x2="${x}" y2="110" stroke="#14142b" stroke-width="2"/>`;
			})
			.join("");
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="18" fill="#14142b"/>
  <text x="12" y="30" font-family="Helvetica, Arial, sans-serif" font-size="15" font-weight="700" letter-spacing="2" fill="#9a97b8">RAM</text>
  <text x="132" y="48" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="40" font-weight="800" fill="#f5f1e6">${Math.round(pct)}%</text>
  <rect x="${barX}" y="86" width="${barW}" height="24" rx="6" fill="#2a2a4a"/>
  <rect x="${barX}" y="86" width="${fillW.toFixed(1)}" height="24" rx="6" fill="${color}"/>
  ${ticks}
  <text x="72" y="132" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="15" fill="#9a97b8">${gb(usedBytes(s))} of ${gb(s.memory.totalBytes)}</text>
</svg>`;
		return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
	}
}
