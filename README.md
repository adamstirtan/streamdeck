# streamdeck

Personal Stream Deck infographic buttons: Rack mini, local AI, and
developer status at a glance.

One plugin, many buttons. Each key is a tiny live dashboard: one big
value, one ring, two colours, drawn as SVG and pushed to the key
whenever the data changes. Built for a 6-key Stream Deck Mini, works
on any Stream Deck.

No Elgato developer account is needed to build or run this. An
account only matters for publishing to the Marketplace, which this
plugin does not do.

## The buttons

| Button | Shows | Press |
| --- | --- | --- |
| Rack Status | Ollama + ComfyUI on the Rack mini, online / partial / offline | Short: cycle status, Ollama, ComfyUI views. Long (600 ms+): open Life Dashboard |
| Ollama | Idle, or which model is loaded in memory | Refresh now |
| H3 Video Queue | MiniMax H3 render queue: idle or rendering | Open ComfyUI |
| GitHub | Stub | Open github.com/adamstirtan |
| Norgard | Stub | Open GitHub |
| Dex | Stub | Open adamstirtan.net |

Rack, Ollama, and H3 poll the home LAN (`192.168.0.200`, see
`src/lib/config.ts`) every 15 to 20 seconds while the key is visible.
Off the home network they honestly show DOWN.

## Prerequisites

- Stream Deck app 7.1 or higher, with a Stream Deck plugged in
- Node.js 24 or higher (`node --version`)
- VS Code, optional but the debugger attaches out of the box

The SDK (`@elgato/streamdeck`) is an npm dependency of this project,
not a separate install.

## Run it

```sh
git clone https://github.com/adamstirtan/streamdeck.git
cd streamdeck
npm install
npx streamdeck dev   # one time: enables developer mode in the app
npx streamdeck link net.adamstirtan.infographic.sdPlugin  # one time: install into the app
npm run watch        # rebuild + hot reload on every save
```

Then open the Stream Deck app, find the **Infographic** category in
the action list, and drag actions onto keys. Edit code, glance at the
physical deck, repeat. Stop with Ctrl+C.

Other scripts:

```sh
npm run build     # one-shot build into the .sdPlugin/bin folder
npm run validate  # check the manifest and bundle with Elgato's CLI
npm run pack      # build + package a .streamDeckPlugin installer
```

## Structure

```
src/
  plugin.ts            registers every action, connects
  actions/
    rack.ts            Rack mini status, view cycling, long press
    ollama.ts          local AI loaded / idle
    h3.ts              MiniMax H3 render queue
    stubs.ts           GitHub, Norgard, Dex placeholders
  lib/
    ring.ts            shared SVG ring infographic renderer
    poll.ts            shared polling, fetch-with-timeout helpers
    config.ts          LAN endpoints and URLs (no secrets, ever)
net.adamstirtan.infographic.sdPlugin/
  manifest.json        plugin and action metadata
  imgs/                icons (regenerate: python3 scripts/make-icons.py)
  bin/                 compiled output, gitignored
scripts/
  make-icons.py        icon generator
```

Shared code is the point of one repo: one poll feeds several buttons,
and one ring renderer keeps the deck visually consistent.

## Adding a button

1. Add an action class in `src/actions/`, decorated with
   `@action({ UUID: "net.adamstirtan.infographic.<name>" })`.
2. Register it in `src/plugin.ts`.
3. Add its entry to `manifest.json` Actions, plus icons under
   `imgs/actions/<name>/` (icon 20x20, key 72x72, each with an `@2x`).
4. `npm run watch` picks it up live.

Credentials never go in source. When a button needs a token, it will
come from the property inspector settings stored by the Stream Deck
app on the local machine.

## Roadmap

- GitHub: Actions status and blog deploy green/red
- Norgard: open issue count (counts only, no client data on keys)
- Dex: next reminder or check-in countdown
- Rack: disk and CPU rings once there is a small status endpoint
- Property inspector for host and poll interval, so endpoints stop
  being hardcoded
- Clipboard to Ollama: summarize, explain code, commit message
