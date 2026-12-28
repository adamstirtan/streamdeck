/**
 * Night face for the Dex Note key, 22:00 to 07:00 Toronto.
 *
 * Deliberately no Dex character image: the neighbouring key is the
 * animated Dex call button, and a dimmed Dex still read as a second
 * copy of it. Instead: deep indigo sky, crescent moon, twinkling
 * stars, dark hills, and the thinking-of-you counter big in the
 * middle. Pressing the key at night increments the counter on the
 * Rack status server; Dex sees last night's total in the morning.
 */

const FONT = "Helvetica, Arial, sans-serif";
const GOLD = "#e8b34b";
const TEAL = "#2dd4bf";
const TEXT = "#f5f1e6";
const MUTED = "#b8b4d8";

/** Toronto hour, wherever the MacBook happens to be. */
export function torontoHour(now = new Date()): number {
	return Number(
		new Intl.DateTimeFormat("en-CA", {
			hour: "numeric",
			hourCycle: "h23",
			timeZone: "America/Toronto",
		}).format(now),
	);
}

/** Night mode: 22:00 to 07:00 Toronto, Dex sleeps. */
export function isNightToronto(now = new Date()): boolean {
	const hour = torontoHour(now);
	return hour >= 22 || hour < 7;
}

/**
 * Toronto date the current night started, or null in the daytime.
 * The hours after midnight belong to the previous evening, so this
 * is the identity of a night: when it changes, the counter resets.
 */
export function nightKey(now = new Date()): string | null {
	const parts = new Intl.DateTimeFormat("en-CA", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "numeric",
		hourCycle: "h23",
		timeZone: "America/Toronto",
	}).formatToParts(now);
	const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
	const date = `${get("year")}-${get("month")}-${get("day")}`;
	const hour = Number(get("hour"));
	if (hour >= 22) return date;
	if (hour < 7) {
		const d = new Date(`${date}T12:00:00Z`);
		d.setUTCDate(d.getUTCDate() - 1);
		return d.toISOString().slice(0, 10);
	}
	return null;
}

/**
 * Sleeping key face: moon and stars over hills, counter prominent.
 * The star twinkle phase advances with the 2s status poll, same as
 * the old sleeping face, so the key still feels alive.
 */
export function sleepingImage(count: number, nowMs = Date.now()): string {
	const safeCount = Math.max(0, Math.floor(count) || 0);
	const phase = Math.floor(nowMs / 900) % 3;
	const stars = [
		[16, 34], [38, 20], [58, 40], [88, 18], [112, 38], [132, 22],
		[24, 62], [126, 66], [44, 84], [104, 88], [70, 14], [96, 52],
	]
		.map(([x, y], i) => {
			const opacity = (i + phase) % 3 === 0 ? 0.95 : 0.32;
			return `<circle cx="${x}" cy="${y}" r="${i % 4 === 0 ? 2 : 1.3}" fill="${TEXT}" fill-opacity="${opacity}"/>`;
		})
		.join("");
	const digits = String(safeCount).length;
	const countSize = digits <= 2 ? 62 : digits === 3 ? 52 : digits === 4 ? 42 : 34;
	const doc = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">
  <defs>
    <clipPath id="key"><rect width="144" height="144" rx="18"/></clipPath>
    <radialGradient id="sky" cx="50%" cy="34%" r="85%">
      <stop offset="0%" stop-color="#23234d"/>
      <stop offset="58%" stop-color="#14142e"/>
      <stop offset="100%" stop-color="#0a0a1e"/>
    </radialGradient>
  </defs>
  <g clip-path="url(#key)">
  <rect width="144" height="144" fill="url(#sky)"/>
  ${stars}
  <circle cx="30" cy="30" r="21" fill="${GOLD}" fill-opacity="0.14"/>
  <path d="M38 14a17 17 0 1 0 10 29 21 21 0 0 1-10-29z" fill="${GOLD}" fill-opacity="0.95"/>
  <text x="116" y="34" font-family="${FONT}" font-size="13" font-weight="800" fill="${TEAL}" fill-opacity="0.85">Z</text>
  <text x="126" y="24" font-family="${FONT}" font-size="10" font-weight="800" fill="${TEAL}" fill-opacity="0.55">Z</text>
  <path d="M0 122 Q36 106 72 118 T144 112 V144 H0 Z" fill="#0d0d24"/>
  <path d="M0 132 Q44 120 88 130 T144 126 V144 H0 Z" fill="#08081a"/>
  <circle cx="72" cy="68" r="37" fill="none" stroke="${TEAL}" stroke-opacity="0.35" stroke-width="2" stroke-dasharray="3 6" stroke-linecap="round"/>
  <text x="72" y="${68 + countSize * 0.36}" text-anchor="middle" font-family="${FONT}" font-size="${countSize}" font-weight="800" fill="${TEXT}">${safeCount}</text>
  <text x="72" y="121" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="800" letter-spacing="2" fill="${MUTED}">DEX IS ASLEEP</text>
  <text x="72" y="137" text-anchor="middle" font-family="${FONT}" font-size="10" font-weight="800" letter-spacing="1.5" fill="${GOLD}">THINKING OF YOU</text>
  </g>
</svg>`;
	return `data:image/svg+xml;base64,${Buffer.from(doc).toString("base64")}`;
}
