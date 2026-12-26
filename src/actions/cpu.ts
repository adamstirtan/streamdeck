import {
	action,
	type KeyDownEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { config, type RackStatus } from "../lib/config.js";
import { fetchJson, Poller } from "../lib/poll.js";
import { colors, ringImage } from "../lib/ring.js";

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

	private readonly poller = new Poller(2000, async () => {
		this.status = await fetchJson<RackStatus>(config.statusUrl, 1500);
		if (this.status) {
			this.history.push(this.status.cpu.percent);
			if (this.history.length > HISTORY) this.history.shift();
		}
		await this.render();
	});

	override onWillAppear(ev: WillAppearEvent): void {
		this.poller.appear(ev.action.id);
	}

	override onWillDisappear(ev: WillDisappearEvent): void {
		this.poller.disappear(ev.action.id);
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
  <text x="12" y="30" font-family="Helvetica, Arial, sans-serif" font-size="15" font-weight="700" letter-spacing="2" fill="#9a97b8">CPU</text>
  <text x="132" y="42" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="36" font-weight="800" fill="#f5f1e6">${Math.round(s.cpu.percent)}%</text>
</svg>`;
		return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
	}

	private loadImage(s: RackStatus): string {
		const [one, five, fifteen] = s.cpu.load;
		return ringImage({
			percent: s.cpu.percent,
			label: "LOAD",
			value: one.toFixed(2),
			detail: `${five.toFixed(2)}  ${fifteen.toFixed(2)}`,
			color: colors.gold,
		});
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
  <text x="12" y="30" font-family="Helvetica, Arial, sans-serif" font-size="15" font-weight="700" letter-spacing="2" fill="#9a97b8">CORES</text>
  <text x="132" y="42" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="36" font-weight="800" fill="#f5f1e6">${Math.round(s.cpu.percent)}%</text>
  ${bars}
</svg>`;
		return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
	}
}
