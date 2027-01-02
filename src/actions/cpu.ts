import {
	action,
	type KeyDownEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { config, type RackStatus } from "../lib/config.js";
import { statusFeed } from "../lib/status.js";
import { colors, keyHeader, ringImage, typeScale } from "../lib/ring.js";

const views = ["chart", "load", "cores"] as const;
type View = (typeof views)[number];

const HISTORY = 48; // 48 samples at 2s = about 96 seconds of chart

/**
 * Rack CPU, GKrellM style: sparkline history, one big percent, tiny
 * label. Press cycles chart / load averages / per-core bars.
 * Data comes from the KrellDeck status server on the Rack mini.
 */
@action({ UUID: "net.adamstirtan.krelldeck.cpu" })
export class CpuAction extends SingletonAction {
	private status: RackStatus | undefined;
	private history: number[] = [];
	private view: View = "chart";

	private readonly onStatus = async (status: RackStatus | undefined): Promise<void> => {
		this.status = status;
		if (status) {
			this.history.push(status.cpu.percent);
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
				label: "RACK CPU",
				value: "DOWN",
				detail: config.rackHost,
				color: colors.red,
			});
		}
		switch (this.view) {
			case "load":
				return this.loadImage(s);
			case "cores":
				return this.coresImage(s);
			default:
				return this.chartImage(s);
		}
	}

	private chartImage(s: RackStatus): string {
		const w = 144;
		const top = 52;
		const bottom = 126;
		const points = this.history.length > 1 ? this.history : [s.cpu.percent, s.cpu.percent];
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
  <polygon points="${x0.toFixed(1)},${bottom} ${coords.join(" ")} 144,${bottom}" fill="#2dd4bf" opacity="0.25"/>
  <polyline points="${coords.join(" ")}" fill="none" stroke="#2dd4bf" stroke-width="3" stroke-linejoin="round"/>
  ${keyHeader("CPU", `${Math.round(s.cpu.percent)}%`)}
</svg>`;
		return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
	}

	private loadImage(s: RackStatus): string {
		const rows: Array<[string, string]> = [
			["1 MIN", s.cpu.load[0].toFixed(2)],
			["5 MIN", s.cpu.load[1].toFixed(2)],
			["15 MIN", s.cpu.load[2].toFixed(2)],
		];
		const body = rows
			.map(([label, value], i) => {
				const y = 72 + i * 30;
				return `<text x="16" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="${typeScale.rowLabel}" font-weight="700" letter-spacing="1" fill="#9a97b8">${label}</text>
  <text x="128" y="${y}" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="${typeScale.rowValue}" font-weight="800" fill="#f5f1e6">${value}</text>`;
			})
			.join("\n  ");
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="18" fill="#14142b"/>
  ${keyHeader("LOAD", `${Math.round(s.cpu.percent)}%`)}
  ${body}
</svg>`;
		return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
	}

	private coresImage(s: RackStatus): string {
		const cores = s.cpu.cores;
		const w = 144;
		const barW = Math.floor((w - 24) / Math.max(1, cores.length)) - 4;
		const bars = cores
			.map((c, i) => {
				const h = Math.max(3, (Math.min(100, c) / 100) * 78);
				const x = 12 + i * (barW + 4);
				const color = c > 85 ? "#f87171" : c > 60 ? "#e8b34b" : "#2dd4bf";
				return `<rect x="${x}" y="${126 - h}" width="${barW}" height="${h}" rx="3" fill="${color}"/>`;
			})
			.join("");
		const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <rect width="144" height="144" rx="18" fill="#14142b"/>
  ${keyHeader("CORES", `${Math.round(s.cpu.percent)}%`)}
  ${bars}
</svg>`;
		return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
	}
}
