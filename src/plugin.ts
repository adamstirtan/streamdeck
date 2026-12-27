import streamDeck from "@elgato/streamdeck";

import { CalendarAction } from "./actions/calendar.js";
import { CpuAction } from "./actions/cpu.js";
import { RamAction } from "./actions/ram.js";
import { GithubAction } from "./actions/github.js";
import { MusicNextAction, MusicPlayAction } from "./actions/music.js";
import { DexAction } from "./actions/dex.js";
import { DexNoteAction } from "./actions/dex-note.js";

streamDeck.logger.setLevel("info");

streamDeck.actions.registerAction(new CpuAction());
streamDeck.actions.registerAction(new RamAction());
streamDeck.actions.registerAction(new CalendarAction());
streamDeck.actions.registerAction(new GithubAction());
streamDeck.actions.registerAction(new MusicPlayAction());
streamDeck.actions.registerAction(new MusicNextAction());
streamDeck.actions.registerAction(new DexAction());
streamDeck.actions.registerAction(new DexNoteAction());

await streamDeck.connect();
