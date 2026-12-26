import streamDeck, {
	action,
	type KeyDownEvent,
	SingletonAction,
	type WillAppearEvent,
} from "@elgato/streamdeck";

import { config } from "../lib/config.js";
import { ringImage } from "../lib/ring.js";

/**
 * Stub actions: a labelled ring and a press that opens the relevant
 * page. Each graduates to live data in its own commit. See README
 * roadmap.
 */

abstract class StubAction extends SingletonAction {
	protected abstract label: string;
	protected abstract detail: string;
	protected abstract url: string;

	override async onWillAppear(ev: WillAppearEvent): Promise<void> {
		if (!ev.action.isKey()) return;
		await ev.action.setTitle("");
		await ev.action.setImage(
			ringImage({ percent: 100, label: this.label, value: "OPEN", detail: this.detail }),
		);
	}

	override async onKeyDown(_ev: KeyDownEvent): Promise<void> {
		await streamDeck.system.openUrl(this.url);
	}
}

/** GitHub: Actions and blog deploy status land here next. */
@action({ UUID: "net.adamstirtan.infographic.github" })
export class GitHubAction extends StubAction {
	protected label = "GITHUB";
	protected detail = "adamstirtan";
	protected url = config.githubUrl;
}

/** Norgard Restoration: open issue count lands here. No client data on keys. */
@action({ UUID: "net.adamstirtan.infographic.norgard" })
export class NorgardAction extends StubAction {
	protected label = "NORGARD";
	protected detail = "issues";
	protected url = config.githubUrl;
}

/** Dex: next reminder or check-in lands here. */
@action({ UUID: "net.adamstirtan.infographic.dex" })
export class DexAction extends StubAction {
	protected label = "DEX";
	protected detail = "adamstirtan.net";
	protected url = config.siteUrl;
}
