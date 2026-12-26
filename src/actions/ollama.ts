import {
	action,
	type KeyDownEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { config } from "../lib/config.js";
import { fetchJson, Poller } from "../lib/poll.js";
import { colors, ringImage } from "../lib/ring.js";

type Tags = { models?: { name: string }[] };
type Running = { models?: { name: string }[] };

/**
 * Local AI status: how many models Ollama has, and whether one is
 * loaded in memory right now. Press to refresh immediately.
 */
@action({ UUID: "net.adamstirtan.infographic.ollama" })
export class OllamaAction extends SingletonAction {
	private image = ringImage({ percent: 0, label: "OLLAMA", value: "...", detail: "checking" });

	private readonly poller = new Poller(20_000, async () => {
		const [tags, running] = await Promise.all([
			fetchJson<Tags>(`${config.ollamaUrl}/api/tags`),
			fetchJson<Running>(`${config.ollamaUrl}/api/ps`),
		]);

		if (!tags) {
			this.image = ringImage({
				percent: 0,
				label: "OLLAMA",
				value: "DOWN",
				detail: config.rackHost,
				color: colors.red,
			});
		} else {
			const loaded = running?.models?.[0]?.name;
			this.image = ringImage({
				percent: loaded ? 100 : 60,
				label: "OLLAMA",
				value: loaded ? "LOADED" : "IDLE",
				detail: loaded ?? `${tags.models?.length ?? 0} models`,
				color: loaded ? colors.teal : colors.gold,
			});
		}
		await this.render();
	});

	override onWillAppear(ev: WillAppearEvent): void {
		this.poller.appear(ev.action.id);
	}

	override onWillDisappear(ev: WillDisappearEvent): void {
		this.poller.disappear(ev.action.id);
	}

	override onKeyDown(_ev: KeyDownEvent): void {
		void this.poller.run();
	}

	private async render(): Promise<void> {
		for (const key of this.actions) {
			if (!key.isKey()) continue;
			await key.setTitle("");
			await key.setImage(this.image);
		}
	}
}
