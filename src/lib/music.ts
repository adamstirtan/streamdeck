import { execFile } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { Poller } from "./poll.js";

const execFileAsync = promisify(execFile);

export type MusicState = {
	/** playing / paused / stopped, or undefined when unavailable. */
	playerState?: string;
	trackId?: string;
	name?: string;
	artist?: string;
	album?: string;
	duration?: number;
	position?: number;
	/** Album art as a JPEG data URI, cached per track. */
	artwork?: string;
	/** Set when Music is not running, has no track, or access is denied. */
	error?: string;
};

export type MusicListener = (state: MusicState) => Promise<void>;

const SEP = "\u001f";

/**
 * Read player state without launching Music: `it is running` is false
 * when Music is closed, and asking for the current track only happens
 * when it is open. Fields are unit-separator joined because track and
 * artist names can contain almost any printable character.
 */
const STATE_SCRIPT = `
set sep to ASCII character 31
tell application "Music"
	if it is not running then return "notrunning"
	set playerStateText to player state as text
	try
		set t to current track
		return playerStateText & sep & (persistent ID of t) & sep & (name of t) & sep & (artist of t) & sep & (album of t) & sep & (duration of t) & sep & (player position) & sep & (count artworks of t)
	on error errMsg number errNum
		return playerStateText & sep & "notrack" & sep & errNum & sep & errMsg
	end try
end tell
`;

/** Write the current track's raw artwork bytes to the path in argv 1. */
const ARTWORK_SCRIPT = `
on run argv
	set outPath to item 1 of argv
	tell application "Music"
		if it is not running then return "notrunning"
		set t to current track
		if (count artworks of t) is 0 then return "noartwork"
		tell artwork 1 of t
			set artData to raw data
		end tell
	end tell
	set fileRef to open for access POSIX file outPath with write permission
	set eof fileRef to 0
	write artData to fileRef starting at 0
	close access fileRef
	return "ok"
end run
`;

async function osascript(script: string, args: string[] = []): Promise<string> {
	const { stdout } = await execFileAsync("/usr/bin/osascript", ["-e", script, ...args], {
		timeout: 5000,
		maxBuffer: 1024 * 1024,
	});
	return stdout.trim();
}

/**
 * One shared Apple Music feed for the play/pause and next-track keys.
 *
 * The plugin runs on the MacBook, so it talks to the local Music app
 * through AppleScript (osascript). First use prompts for Automation
 * permission: Stream Deck controlling Music. State polls every second;
 * artwork is fetched once per track, downscaled to a 288px JPEG with
 * sips, and cached by persistent track ID.
 */
class MusicFeed {
	private readonly listeners = new Map<string, MusicListener>();
	private state: MusicState = {};
	private readonly artworkCache = new Map<string, string>();
	private artworkFor: string | undefined;
	private fetchingArtwork = false;

	private readonly poller = new Poller(1000, async () => {
		await this.refresh();
	});

	subscribe(keyId: string, listener: MusicListener): void {
		this.listeners.set(keyId, listener);
		this.poller.appear(keyId);
		void listener(this.state);
	}

	unsubscribe(keyId: string): void {
		this.listeners.delete(keyId);
		this.poller.disappear(keyId);
	}

	get current(): MusicState {
		return this.state;
	}

	/** Send a playback command, then refresh so keys update at once. */
	async command(command: "playpause" | "next track" | "previous track"): Promise<void> {
		try {
			await osascript(`
tell application "Music"
	if it is running then
		${command}
	else
		activate
	end if
end tell
`);
		} catch {
			// Permission or no track: the next poll renders the state.
		}
		// Give Music a beat to change track/state before reading back.
		setTimeout(() => void this.poller.run(), 350);
	}

	private async refresh(): Promise<void> {
		let next: MusicState;
		try {
			next = this.parse(await osascript(STATE_SCRIPT));
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			next = {
				error: /-1743|not authorized|not allowed/i.test(message)
					? "permission"
					: "unavailable",
			};
		}

		if (next.trackId) {
			const cached = this.artworkCache.get(next.trackId);
			if (cached) {
				next.artwork = cached;
			} else if (this.artworkFor !== next.trackId && !this.fetchingArtwork) {
				void this.fetchArtwork(next.trackId);
			}
		}
		this.state = next;
		await this.notify();
	}

	private parse(raw: string): MusicState {
		if (raw === "notrunning") return { error: "notrunning" };
		const parts = raw.split(SEP);
		const [playerState, trackId, name, artist, album, duration, position] = parts;
		if (!trackId || trackId === "notrack") {
			return { playerState, error: "notrack" };
		}
		return {
			playerState,
			trackId,
			name,
			artist,
			album,
			duration: Number(duration) || undefined,
			position: Number(position) || 0,
		};
	}

	private async fetchArtwork(trackId: string): Promise<void> {
		this.fetchingArtwork = true;
		this.artworkFor = trackId;
		const stamp = `${process.pid}-${Date.now()}`;
		const rawPath = join(tmpdir(), `krelldeck-art-${stamp}.bin`);
		const jpgPath = join(tmpdir(), `krelldeck-art-${stamp}.jpg`);
		try {
			const result = await osascript(ARTWORK_SCRIPT, [rawPath]);
			if (result !== "ok") return;
			// Artwork arrives up to 800x800 PNG (about 500KB); a 288px
			// JPEG is about 15KB, small enough to push to a key often.
			await execFileAsync(
				"/usr/bin/sips",
				["-s", "format", "jpeg", "-s", "formatOptions", "82", "-Z", "288", rawPath, "--out", jpgPath],
				{ timeout: 5000 },
			);
			const jpeg = await readFile(jpgPath);
			const dataUri = `data:image/jpeg;base64,${jpeg.toString("base64")}`;
			if (this.artworkCache.size > 24) {
				const oldest = this.artworkCache.keys().next().value;
				if (oldest) this.artworkCache.delete(oldest);
			}
			this.artworkCache.set(trackId, dataUri);
			if (this.state.trackId === trackId) {
				this.state = { ...this.state, artwork: dataUri };
				await this.notify();
			}
		} catch {
			// No artwork is a normal state; the key shows a fallback.
		} finally {
			this.fetchingArtwork = false;
			await rm(rawPath, { force: true }).catch(() => undefined);
			await rm(jpgPath, { force: true }).catch(() => undefined);
		}
	}

	private async notify(): Promise<void> {
		await Promise.all([...this.listeners.values()].map((fn) => fn(this.state)));
	}
}

export const musicFeed = new MusicFeed();
