import streamDeck from "@elgato/streamdeck";

import { CalendarAction } from "./actions/calendar.js";
import { CpuAction } from "./actions/cpu.js";
import { RamAction } from "./actions/ram.js";
import {
	DexAction,
	DockerAction,
	MusicAction,
} from "./actions/placeholders.js";

streamDeck.logger.setLevel("info");

streamDeck.actions.registerAction(new CpuAction());
streamDeck.actions.registerAction(new RamAction());
streamDeck.actions.registerAction(new CalendarAction());
streamDeck.actions.registerAction(new DockerAction());
streamDeck.actions.registerAction(new DexAction());
streamDeck.actions.registerAction(new MusicAction());

await streamDeck.connect();
