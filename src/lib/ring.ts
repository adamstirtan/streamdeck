/**
 * Shared widget rendering for key faces.
 *
 * Keys on the Stream Deck Mini are 72x72 px, rendered here at 144x144
 * for retina. Design rule: one big value, one ring, two colours.
 * Deep indigo background, gold ring, teal accent (Dex palette).
 */

export type RingOptions = {
	/** 0 to 100. Values outside the range are clamped. */
	percent: number;
	/** Short label shown at the top, e.g. "RACK". */
	label: string;
	/** Big centre value, e.g. "ONLINE" or "62%". */
	value: string;
	/** Optional small line under the value. */
	detail?: string;
	/** Ring colour. Defaults to gold; use teal for good, red for down. */
	color?: string;
};

const GOLD = "#e8b34b";
const TEAL = "#2dd4bf";
const RED = "#f87171";
const BG = "#14142b";
const TRACK = "#2a2a4a";
const TEXT = "#f5f1e6";
const MUTED = "#9a97b8";

export const colors = { gold: GOLD, teal: TEAL, red: RED };

/**
 * Shared type scale for the CPU/RAM cycle screens, so tapping
 * through views never changes text size or header position:
 * label 15 top-left, percent 34 top-right (28 only for "100%"),
 * row labels and details 14, row values 22.
 */
export const typeScale = { label: 15, percent: 34, percentWide: 28, rowLabel: 14, rowValue: 22 };

/** Header row shared by every CPU/RAM view: label left, percent right. */
export function keyHeader(label: string, percentText: string): string {
	const size = percentText.length > 3 ? typeScale.percentWide : typeScale.percent;
	return `<text x="12" y="30" font-family="Helvetica, Arial, sans-serif" font-size="${typeScale.label}" font-weight="700" letter-spacing="2" fill="${MUTED}">${escapeXml(label)}</text>
  <text x="132" y="42" text-anchor="end" font-family="Helvetica, Arial, sans-serif" font-size="${size}" font-weight="800" fill="${TEXT}">${escapeXml(percentText)}</text>`;
}

export function escapeXml(text: string): string {
	return text
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;");
}

/**
 * Render a ring as an SVG data URI suitable for
 * `action.setImage(...)`.
 */
export function ringImage(options: RingOptions): string {
	const percent = Math.max(0, Math.min(100, options.percent));
	const color = options.color ?? GOLD;

	const size = 144;
	const centre = size / 2;
	const radius = 52;
	const stroke = 11;
	const circumference = 2 * Math.PI * radius;
	const filled = (percent / 100) * circumference;

	const valueSize = options.value.length > 6 ? 26 : 32;

	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="18" fill="${BG}"/>
  <circle cx="${centre}" cy="${centre}" r="${radius}" fill="none" stroke="${TRACK}" stroke-width="${stroke}"/>
  <circle cx="${centre}" cy="${centre}" r="${radius}" fill="none" stroke="${color}" stroke-width="${stroke}"
    stroke-linecap="round" stroke-dasharray="${filled.toFixed(1)} ${circumference.toFixed(1)}"
    transform="rotate(-90 ${centre} ${centre})"/>
  <text x="${centre}" y="38" text-anchor="middle" font-family="Helvetica, Arial, sans-serif"
    font-size="15" font-weight="700" letter-spacing="2" fill="${MUTED}">${escapeXml(options.label)}</text>
  <text x="${centre}" y="${options.detail ? 82 : 86}" text-anchor="middle"
    font-family="Helvetica, Arial, sans-serif" font-size="${valueSize}" font-weight="800"
    fill="${TEXT}">${escapeXml(options.value)}</text>
  ${options.detail ? `<text x="${centre}" y="104" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="14" fill="${MUTED}">${escapeXml(options.detail)}</text>` : ""}
</svg>`;

	return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
