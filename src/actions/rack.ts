import streamDeck, {
	action,
	type KeyDownEvent,
	type KeyUpEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { config } from "../lib/config.js";
import { fetchJson, ping, Poller } from "../lib/poll.js";
import { colors, ringImage } from "../lib/ring.js";

type RackStatus = {
	ollamaUp: boolean;
	modelCount: number;
	comfyUp: boolean;
	checkedAt: Date;
};

/** Views cycled by a short press. A long press opens the dashboard. */
const views = ["status", "ollama", "comfy"] as const;
type View = (typeof views)[number];

/**
 * Rack mini status. Polls Ollama and the H3 ComfyUI instance on the
 * LAN every 15 seconds and draws the result as a ring: full teal when
 * both answer, half gold when one does, red when neither does.
 *
 * Short press: cycle status / Ollama / ComfyUI views.
 * Long press (600 ms+): open the Life Dashboard.
 */
@action({ UUID: "net.adamstirtan.infographic.rack" })
export class RackAction extends SingletonAction {
	private status: RackStatus | undefined;
	private view: View = "status";
	private pressedAt = 0;

	private readonly poller = new Poller(15_000, async () => {
		this.status = await this.check();
		await this.render();
	});

	override onWillAppear(ev: WillAppearEvent): void {
		this.poller.appear(ev.action.id);
	}

	override onWillDisappear(ev: WillDisappearEvent): void {
		this.poller.disappear(ev.action.id);
	}

	override onKeyDown(_ev: KeyDownEvent): void {
		this.pressedAt = Date.now();
	}

	override async onKeyUp(_ev: KeyUpEvent): Promise<void> {
		if (Date.now() - this.pressedAt >= 600) {
			await streamDeck.system.openUrl(config.dashboardUrl);
			return;
		}
		const next = views[(views.indexOf(this.view) + 1) % views.length];
		this.view = next;
		await this.render();
		void this.poller.run();
	}

	private async check(): Promise<RackStatus> {
		const [tags, comfyUp] = await Promise.all([
			fetchJson<{ models?: unknown[] }>(`${config.ollamaUrl}/api/tags`),
			ping(`${config.comfyUrl}/`),
		]);
		return {
			ollamaUp: tags !== undefined,
			modelCount: tags?.models?.length ?? 0,
			comfyUp,
			checkedAt: new Date(),
		};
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
			return ringImage({ percent: 0, label: "RACK", value: "...", detail: "checking" });
		}

		const up = (s.ollamaUp ? 1 : 0) + (s.comfyUp ? 1 : 0);
		const percent = (up / 2) * 100;
		const color = up === 2 ? colors.teal : up === 1 ? colors.gold : colors.red;

		switch (this.view) {
			case "ollama":
				return ringImage({
					percent: s.ollamaUp ? 100 : 0,
					label: "OLLAMA",
					value: s.ollamaUp ? "UP" : "DOWN",
					detail: s.ollamaUp ? `${s.modelCount} models` : config.rackHost,
					color: s.ollamaUp ? colors.teal : colors.red,
				});
			case "comfy":
				return ringImage({
					percent: s.comfyUp ? 100 : 0,
					label: "COMFYUI",
					value: s.comfyUp ? "UP" : "DOWN",
					detail: "H3 :8190",
					color: s.comfyUp ? colors.teal : colors.red,
				});
			default:
				return ringImage({
					percent,
					label: "RACK",
					value: up === 2 ? "ONLINE" : up === 1 ? "PARTIAL" : "OFFLINE",
					detail: `${up}/2 services`,
					color,
				});
		}
	}
}
