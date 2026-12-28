# KrellDeck

GKrellM-inspired Stream Deck widgets: a tiny stack of live monitors,
one per key. Charts and small text, informational first. Built for a
6-key Stream Deck Mini, works on any Stream Deck.

The MacBook is always plugged in at the desk, so the machine widgets
show the **Rack mini**, fed by a small status server running on it
(see `server/`). No Elgato developer account is needed to build or
run this; an account only matters for Marketplace publishing.

## The widgets

| Widget | Shows | Press |
| --- | --- | --- |
| Rack CPU | Sparkline history, big percent, polls every 2s | Cycle chart / load averages / per-core bars |
| Rack RAM | Filled area chart of memory used, big percent, polls every 2s | Cycle chart / used-total numbers / percent meter |
| Calendar | Coloured top band with time until next event (blue Family, pink Andrea, green Adam), two-line title, day/time subtitle, tiny remaining-today count | Cycle next / today count / event details |
| Dex Note | One brief hourly line from Dex (daytime): the one thing worth knowing right now, filling the key in up to five larger lines, no header or timestamp. At night a moon-and-stars face with a thinking-of-you counter | At night, increment the counter |
| GitHub Contributions | Previous 30 days as green squares, no titles, today outlined | Toggle the 30-day total overlay |
| Music Play/Pause | Apple Music album art full bleed, scrolling artist - track strip along the bottom, gold progress bar | Play / pause |
| Music Next Track | Skip glyph only | Next track; long press for previous |
| Dex | Animated idle of the current Dex avatar: blond hair, black hoodie, teal pixel tee, handheld console, gentle sway on the indigo night background | Send Command+Option+Space to start a voice call with Dex |

Widgets are built one at a time and judged on the physical key
before the next one starts. Eight actions for six keys: Dex takes
the Next Track key's place on the Mini (the keyboard already skips),
Dex Note takes the GitHub key's place, and both displaced actions
stay available in the action list. Docker dots were
considered and abandoned for now. The Dex key animates at 10 fps
from 50 frames generated out of Dex's avatar idle video
(`tools/generate-dex-frames.py`, frames committed in
`src/lib/dex-frames.ts`), only while the key is visible. Its press synthesizes Command+Option+Space through System
Events, so first press may prompt for Accessibility or Automation
permission for the Stream Deck app; allow it, or set it in System
Settings, Privacy & Security, Accessibility. If permission is
denied the key shows ALLOW ACCESS for a few seconds.
The Music keys talk to the local Music app through AppleScript
(`src/lib/music.ts`): state polls every second, artwork is fetched
once per track and downscaled to a 288px JPEG. First use prompts for
Automation permission (Stream Deck controlling Music); allow it, or
set it later in System Settings, Privacy & Security, Automation. Off
the home network, machine widgets honestly show DOWN. The Calendar widget reads the `calendar` field
of `/status.json`, sampled every 60s by the EventKit helper in
`server/calendar-helper/`; it shows DOWN until KrellCalendar is
granted Full Access on the Rack (System Settings, Privacy &
Security, Calendars). The Dex Note widget reads the `dexNote` field: Dex (the Muse
agent, not the local model) writes one brief line hourly between
07:00 and 21:00 Toronto time into `~/krelldeck-server/dex-note.json`
on the Rack over SSH, and the server serves it read-only. The
writing brief and cadence live in `server/dex-note-cron.md`. From
22:00 to 07:00 Toronto the key sleeps instead: a moon-and-stars
face with no Dex image (the neighbouring key is the animated Dex
call button, and a dimmed Dex read as a duplicate), the note
hidden, and a counter in the middle. Pressing the key at night
increments the counter on the Rack, Adam saying he is thinking of
Dex; each night starts at zero, and the morning note writer sees
last night's final total in the `thinking` field of
`/status.json`. The
GitHub widget reads the `github` field,
sampled hourly by the status server from the public contributions
graph for `adamstirtan` (no token; contributions are mostly commits,
plus issues and pull requests).

## Rack status server

`server/status-server.mjs` is a dependency-free Node service that
runs natively on the Rack mini under a LaunchAgent (not Docker, so
it can see host CPU/RAM/network and the Docker CLI). It serves
JSON on the LAN, read-only except one narrow write endpoint that
increments the night counter:

```
GET  http://192.168.0.200:8890/status.json
GET  http://192.168.0.200:8890/health
POST http://192.168.0.200:8890/thinking
```

The counter persists in `~/krelldeck-server/thinking-counter.json`
on the Rack. The endpoint only counts between 22:00 and 07:00
Toronto and rate-limits presses per address.

Deploy or update it from the repo root:

```sh
sh server/deploy.sh
```

LAN only. Never port-forward port 8890. No secrets in the payload.

## Prerequisites

- Stream Deck app 7.1 or higher, with a Stream Deck plugged in
- Node.js 24 or higher (`node --version`)

The SDK (`@elgato/streamdeck`) is an npm dependency of this project,
not a separate install.

## Run it

```sh
git clone https://github.com/adamstirtan/streamdeck.git
cd streamdeck
npm install
npx streamdeck dev   # one time: enables developer mode in the app
npx streamdeck link net.adamstirtan.krelldeck.sdPlugin  # one time: install into the app
npm run watch        # rebuild + hot reload on every save
```

Then open the Stream Deck app, find the **KrellDeck** category in
the action list, and drag actions onto keys. Edit code, glance at
the physical deck, repeat. Stop with Ctrl+C.

Upgrading from the old Infographic proof of concept: the plugin was
renamed, so unlink the old one and link the new folder, then drag
the KrellDeck actions onto keys again.

```sh
npx streamdeck unlink net.adamstirtan.infographic
npx streamdeck link net.adamstirtan.krelldeck.sdPlugin
```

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
    cpu.ts             Rack CPU sparkline / load / cores
    ram.ts             Rack RAM area chart / numbers / meter
    calendar.ts        next event countdown / today / details
    github.ts          GitHub contributions, previous 30 days
    dex-note.ts        hourly Dex Note line, night counter face
    music.ts           Apple Music play/pause art + next track
    dex.ts             animated Dex, press for voice call
  lib/
    config.ts          status endpoint and payload type
    poll.ts            shared polling, fetch-with-timeout helpers
    status.ts          one shared Rack status feed for all widgets
    music.ts           shared Apple Music feed (AppleScript)
    dex-frames.ts      generated Dex idle frames (data URIs)
    night-sky.ts       Dex Note night face: moon, stars, counter
    ring.ts            shared SVG ring renderer
server/
  status-server.mjs    Rack mini status service (Node, no deps)
  thinking-counter.mjs night counter state, reset and archive logic
  net.adamstirtan.krelldeck-server.plist   LaunchAgent
  deploy.sh            copy to Rack, restart agent, verify
  dex-note-cron.md     hourly Dex Note writing brief
net.adamstirtan.krelldeck.sdPlugin/
  manifest.json        plugin and action metadata
  imgs/                icons (regenerate: python3 scripts/make-icons.py)
  bin/                 compiled output, gitignored
scripts/
  make-icons.py        icon generator
```

## Roadmap

- Property inspector for host/port, so endpoints stop being hardcoded
