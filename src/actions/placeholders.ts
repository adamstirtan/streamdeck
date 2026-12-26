import {
	action,
	SingletonAction,
	type WillAppearEvent,
} from "@elgato/streamdeck";

import { ringImage } from "../lib/ring.js";

/**
 * Placeholder widgets: labelled rings so all six keys can be arranged
 * now. Each graduates to live data one at a time. See README.
 */
abstract class PlaceholderAction extends SingletonAction {
	protected abstract label: string;
	protected abstract detail: string;

	override async onWillAppear(ev: WillAppearEvent): Promise<void> {
		if (!ev.action.isKey()) return;
		await ev.action.setTitle("");
		await ev.action.setImage(
			ringImage({ percent: 15, label: this.label, value: "SOON", detail: this.detail }),
		);
	}
}

@action({ UUID: "net.adamstirtan.krelldeck.ram" })
export class RamAction extends PlaceholderAction {
	protected label = "RAM";
	protected detail = "rack";
}

@action({ UUID: "net.adamstirtan.krelldeck.network" })
export class NetworkAction extends PlaceholderAction {
	protected label = "NET";
	protected detail = "rack";
}

@action({ UUID: "net.adamstirtan.krelldeck.docker" })
export class DockerAction extends PlaceholderAction {
	protected label = "DOCKER";
	protected detail = "rack";
}

/** Dex: press will trigger Option+Space quick chat. */
@action({ UUID: "net.adamstirtan.krelldeck.dex" })
export class DexAction extends PlaceholderAction {
	protected label = "DEX";
	protected detail = "quick chat";
}

/** Music: Apple Music play/pause, track, progress. */
@action({ UUID: "net.adamstirtan.krelldeck.music" })
export class MusicAction extends PlaceholderAction {
	protected label = "MUSIC";
	protected detail = "apple music";
}
