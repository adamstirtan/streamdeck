import streamDeck from "@elgato/streamdeck";

import { H3Action } from "./actions/h3.js";
import { OllamaAction } from "./actions/ollama.js";
import { RackAction } from "./actions/rack.js";
import { DexAction, GitHubAction, NorgardAction } from "./actions/stubs.js";

streamDeck.logger.setLevel("info");

streamDeck.actions.registerAction(new RackAction());
streamDeck.actions.registerAction(new OllamaAction());
streamDeck.actions.registerAction(new H3Action());
streamDeck.actions.registerAction(new GitHubAction());
streamDeck.actions.registerAction(new NorgardAction());
streamDeck.actions.registerAction(new DexAction());

await streamDeck.connect();
