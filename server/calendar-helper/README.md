# KrellCalendar helper (verified 2026-12-26)

Read-only EventKit helper that prints JSON: today's remaining event count
and the next event, from the Adam, Andrea, and Family calendars.

## Why a helper app

Measured on Adam's machines, 2026-12-26:

- AppleScript against Calendar.app: calendar names are instant on both the
  Rack mini and the MacBook, and both see the same iCloud calendars
  (Andrea, Adam, Family, Waste Collection, Scheduled Reminders, Birthdays,
  Canadian Holidays, Siri Suggestions). But `every event whose start date`
  queries are unreliable: Adam calendar 1.8 to 3.5s on the MacBook, Family
  13.5s, Andrea over 30s (timeout), and the Rack mini over 60s even for one
  calendar. Not viable for a status feed.
- EventKit from a bare CLI/SSH process: macOS attributes the permission to
  the responsible parent. Via SSH the MacBook reported authorization 4
  (write-only, cannot read) and the Rack reported 0 (not determined).
  icalBuddy is not installed on either machine and has the same
  responsible-parent problem.
- A small app bundle with `NSCalendarsFullAccessUsageDescription` gets its
  own TCC identity and a proper permission prompt. That is this helper.
  It must be launched through LaunchServices (`open KrellCalendar.app
  --args --output file.json`) so macOS attributes access to the helper,
  not to the terminal or plugin that spawned it.

## Build and run

On a Mac with Swift (MacBook works; the Rack mini's Xcode licence is not
accepted, so build elsewhere and copy the app over, or accept the licence):

```
./build.sh
open KrellCalendar.app --args --output /tmp/krell-cal.json
cat /tmp/krell-cal.json
```

First run prompts for Full Calendar Access for KrellCalendar. Grant it in
the prompt, or later in System Settings, Privacy & Security, Calendars.

## Intended architecture

The status server (Rack) or the plugin (MacBook) refreshes calendar data
every 60 seconds by launching the helper and reading its JSON output,
caching the last good result. Calendar data changes slowly; a 60s cadence
is plenty and keeps EventKit load negligible. If the helper is missing or
access is denied, the widget shows an honest DOWN state and the rest of
the status feed is unaffected.

## Verification, 2026-12-26

Adam granted Full Access on the MacBook. Three consecutive runs:
`ok:true`, authStatus 3, calendars Adam/Andrea/Family, remainingToday 0,
next Holmes Family Christmas Mon Dec 28 3:00pm ET, latency about 0.2s
per run including LaunchServices launch. Reliable enough for a 60s feed.

Copying the MacBook-built bundle to the Rack first failed: LaunchServices
error -10825, because the MacBook runs macOS 27.2.1 and the Rack 26.6.2,
so the binary required the newer OS. `build.sh` now pins
`-target arm64-apple-macosx14.0`; the rebuilt bundle launches on the Rack.

## Status API integration

The status server launches the helper every 60 seconds with
`--no-request` (never prompts; emits `ok:false` unless access is already
granted) and serves the cached result as the `calendar` field of
`/status.json`, keeping the last good result if a later sample fails.

The Rack needs its own one-time grant, separate from the MacBook:
System Settings, Privacy & Security, Calendars, KrellCalendar,
Full Access (via the Rack display or Screen Sharing), or click Allow on
the prompt from a manual launch without `--no-request`. Until then the
field honestly reports `ok:false` and the rest of the feed is unaffected.
Note ad-hoc signing: rebuilding the helper changes its code identity, so
a rebuild may require granting again.
