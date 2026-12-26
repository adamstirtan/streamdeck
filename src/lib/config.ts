/**
 * Personal endpoints. These are LAN addresses and public URLs only:
 * no tokens or secrets live in this repo. When a button needs a
 * credential, it will come from the property inspector settings,
 * never from source.
 */

export const config = {
	/** Rack mini on the home LAN. */
	rackHost: "192.168.0.200",
	ollamaUrl: "http://192.168.0.200:11434",
	/** Dedicated MiniMax H3 ComfyUI instance on the Rack mini. */
	comfyUrl: "http://192.168.0.200:8190",
	dashboardUrl: "https://me.adamstirtan.net",
	githubUrl: "https://github.com/adamstirtan",
	siteUrl: "https://adamstirtan.net",
} as const;
