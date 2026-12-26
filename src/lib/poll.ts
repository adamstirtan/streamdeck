/**
 * Shared polling helper.
 *
 * Actions are singletons that can appear on several keys at once, so
 * polling is reference counted by key id: the timer runs while at
 * least one key showing the action is visible, and stops when the
 * last one disappears. Overlapping polls are skipped, not queued.
 */

export class Poller {
	private readonly keys = new Set<string>();
	private timer: ReturnType<typeof setInterval> | undefined;
	private running = false;

	constructor(
		private readonly intervalMs: number,
		private readonly task: () => Promise<void>,
	) {}

	/** A key showing this action became visible. Polls immediately. */
	appear(keyId: string): void {
		this.keys.add(keyId);
		if (this.timer === undefined) {
			this.timer = setInterval(() => void this.run(), this.intervalMs);
		}
		void this.run();
	}

	/** A key showing this action went away. Stops when none remain. */
	disappear(keyId: string): void {
		this.keys.delete(keyId);
		if (this.keys.size === 0 && this.timer !== undefined) {
			clearInterval(this.timer);
			this.timer = undefined;
		}
	}

	/** Run the task now, unless a run is already in flight. */
	async run(): Promise<void> {
		if (this.running) return;
		this.running = true;
		try {
			await this.task();
		} catch {
			// Tasks render their own error state; never crash the plugin.
		} finally {
			this.running = false;
		}
	}
}

/** Fetch JSON with a timeout. Returns undefined on any failure. */
export async function fetchJson<T>(url: string, timeoutMs = 3000): Promise<T | undefined> {
	try {
		const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
		if (!response.ok) return undefined;
		return (await response.json()) as T;
	} catch {
		return undefined;
	}
}

/** True if the URL answers at all (any HTTP status) within the timeout. */
export async function ping(url: string, timeoutMs = 3000): Promise<boolean> {
	try {
		await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
		return true;
	} catch {
		return false;
	}
}
