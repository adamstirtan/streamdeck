/**
 * Personal endpoints. LAN addresses only: no tokens or secrets live in
 * this repo.
 */

export const config = {
	/** Rack mini on the home LAN. */
	rackHost: "192.168.0.200",
	/** KrellDeck status server on the Rack mini (see server/). */
	statusUrl: "http://192.168.0.200:8890/status.json",
	/** Night counter increment: the server's one narrow write endpoint. */
	thinkingUrl: "http://192.168.0.200:8890/thinking",
} as const;

export type CalendarEvent = {
	title: string;
	calendar: string;
	/** ISO 8601 start/end. */
	start: string;
	end: string;
	allDay: boolean;
};

/**
 * Calendar field from the EventKit helper (server/calendar-helper/),
 * sampled every 60s. ok:false until KrellCalendar is granted Full
 * Access on the Rack; next is the first event starting within 7 days.
 */
export type CalendarStatus = {
	ok: boolean;
	at?: string;
	authStatus?: number;
	calendars?: string[];
	remainingToday: number;
	next?: CalendarEvent | null;
	error?: string;
};

/**
 * GitHub contributions field: previous 30 days from the public
 * contributions graph, fetched and cached hourly by the Rack server.
 * level is GitHub's own 0-4 intensity; count is contributions that day.
 */
export type GithubStatus = {
	ok: boolean;
	at?: string;
	user?: string;
	days: { date: string; count: number; level: number }[];
	total: number;
	error?: string;
};

/**
 * Dex Note field: one brief line written hourly (daytime) by Dex,
 * the Muse agent, into ~/krelldeck-server/dex-note.json on the Rack.
 * The status server only reads and serves it; the local model is not
 * involved. LAN only, like the calendar field beside it.
 */
export type DexNoteStatus = {
	ok: boolean;
	text?: string;
	/** ISO 8601 time the note was written. */
	updatedAt?: string;
	/** Server-side Toronto night flag, 22:00-07:00. Widget also checks locally. */
	night?: boolean;
	kind?: "reminder" | "weather" | "health" | "family" | "work" | "fun" | "general";
	error?: string;
};

/**
 * Thinking-of-you counter field: presses on the sleeping Dex Note
 * key between 22:00 and 07:00 Toronto. count is tonight's running
 * total (zero in the daytime); lastNightCount is the final total
 * from the most recent finished night, for the morning note writer.
 */
export type ThinkingStatus = {
	ok: boolean;
	night: boolean;
	count: number;
	/** Toronto date tonight started, null in the daytime. */
	nightDate: string | null;
	lastNightCount: number;
	lastNightDate: string | null;
	updatedAt: string | null;
};

/** Shape of GET /status.json from server/status-server.mjs. */
export type RackStatus = {
	version: number;
	host: string;
	at: string;
	uptimeSeconds: number;
	cpu: { percent: number; cores: number[]; load: number[] };
	memory: {
		totalBytes: number;
		freeBytes: number;
		/** Activity Monitor style used: anonymous + wired + compressed. */
		usedBytes?: number;
		availableBytes?: number;
		wiredBytes?: number;
		compressedBytes?: number;
		swapUsedBytes?: number;
		swapTotalBytes?: number;
	};
	network: {
		iface: string;
		rxBytes: number;
		txBytes: number;
		rxRate: number;
		txRate: number;
	};
	docker: { running: number; total: number; down: string[] };
	disk?: { totalBytes: number; freeBytes: number };
	calendar?: CalendarStatus;
	github?: GithubStatus;
	dexNote?: DexNoteStatus;
	thinking?: ThinkingStatus;
};
