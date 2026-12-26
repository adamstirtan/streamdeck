import streamDeck, {
	action,
	type KeyDownEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";

import { config } from "../lib/config.js";
import { fetchJson, Poller } from "../lib/poll.js";
import { colors, ringImage } from "../lib/ring.js";

type Queue = { queue_running?: unknown[]; queue_pending?: unknown[] };

/**
 * MiniMax H3 render queue on the Rack mini's ComfyUI instance.
 * Idle, rendering, or queued, at a glance. Press opens ComfyUI.
 */
@action({ UUID: "net.adamstirtan.infographic.h3" })
export class H3Action extends SingletonAction {
	private image = ringImage({ percent: 0, label: "H3 VIDEO", value: "...", detail: "checking" });

	private readonly poller = new Poller(15_000, async () => {
		const queue = await fetchJson<Queue>(`${config.comfyUrl}/queue`);

		if (!queue) {
			this.image = ringImage({
				percent: 0,
				label: "H3 VIDEO",
				value: "DOWN",
				detail: "ComfyUI :8190",
				color: colors.red,
			});
		} else {
			const running = queue.queue_running?.length ?? 0;
			const pending = queue.queue_pending?.length ?? 0;
			this.image =
				running > 0
					? ringImage({
							percent: 75,
							label: "H3 VIDEO",
							value: "RENDER",
							detail: pending > 0 ? `+${pending} queued` : "in progress",
							color: colors.gold,
						})
					: ringImage({
							percent: 100,
							label: "H3 VIDEO",
							value: "IDLE",
							detail: "queue empty",
							color: colors.teal,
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

	override async onKeyDown(_ev: KeyDownEvent): Promise<void> {
		await streamDeck.system.openUrl(config.comfyUrl);
	}

	private async render(): Promise<void> {
		for (const key of this.actions) {
			if (!key.isKey()) continue;
			await key.setTitle("");
			await key.setImage(this.image);
		}
	}
}
