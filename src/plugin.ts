import streamDeck from "@elgato/streamdeck";

import { CpuAction } from "./actions/cpu.js";
import { RamAction } from "./actions/ram.js";
import {
	DexAction,
	DockerAction,
	MusicAction,
	NetworkAction,
} from "./actions/placeholders.js";

streamDeck.logger.setLevel("info");

streamDeck.actions.registerAction(new CpuAction());
streamDeck.actions.registerAction(new RamAction());
streamDeck.actions.registerAction(new NetworkAction());
streamDeck.actions.registerAction(new DockerAction());
streamDeck.actions.registerAction(new DexAction());
streamDeck.actions.registerAction(new MusicAction());

await streamDeck.connect();
