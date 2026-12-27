import { config, type RackStatus } from "./config.js";
import { fetchJson, Poller } from "./poll.js";

export type StatusListener = (status: RackStatus | undefined) => Promise<void>;

/**
 * One shared feed of Rack status for every machine widget.
 *
 * CPU, RAM, Calendar, GitHub, and Dex Note all read the same /status.json, so
 * they subscribe here instead of each polling the endpoint. A single
 * fetch every 2s feeds every visible key; polling stops when the
 * last subscribing key disappears.
 */
class StatusFeed {
	private readonly listeners = new Map<string, StatusListener>();
	private latest: RackStatus | undefined;

	private readonly poller = new Poller(2000, async () => {
		this.latest = await fetchJson<RackStatus>(config.statusUrl, 1500);
		await Promise.all([...this.listeners.values()].map((fn) => fn(this.latest)));
	});

	subscribe(keyId: string, listener: StatusListener): void {
		this.listeners.set(keyId, listener);
		this.poller.appear(keyId);
	}

	unsubscribe(keyId: string): void {
		this.listeners.delete(keyId);
		this.poller.disappear(keyId);
	}
}

export const statusFeed = new StatusFeed();
