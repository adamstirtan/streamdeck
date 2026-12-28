# Dex Note: hourly writing brief

The Dex Note key shows one brief line written by Dex (the Muse
agent), not the local model. A Muse cron job runs hourly during the
day, decides the single most useful thing for Adam to know right
then, and writes it to the Rack. The status server serves it as the
`dexNote` field of `/status.json`; the widget polls that every 2s.

## Cadence

- Hourly, daytime only: 07:00 to 21:00 America/Toronto inclusive
  (15 notes a day). Nothing overnight.
- Suggested cron: hourly at minute 2 (so the morning briefing and
  calendar sampling land first), with the job body itself checking
  the Toronto hour and doing nothing outside 07:00-21:00. That
  keeps one simple schedule across daylight-saving changes.

From 22:00 to 07:00 Toronto the widget itself goes to sleep: a
moon-and-stars face with no Dex image (so it never reads as a
second Dex call button), the note hidden, and a counter in the
middle. Pressing the key at night increments the counter: Adam
saying he is thinking of Dex while Dex sleeps. Each night starts
at zero. The 07:00 note is the wake-up note, so make it count:
the day ahead in one line.

## Last night's counter

The status payload carries a `thinking` field. In the morning,
`thinking.lastNightCount` is the final total from the night that
just ended and `thinking.lastNightDate` is the Toronto date that
night started. Check it on the first note or two of the day:

- If the count is above zero and lastNightDate is last night,
  Dex may acknowledge it warmly once that day, naturally, in a
  note: glad to have been thought of, hope he slept well, that
  kind of thing. Once is enough; do not repeat it hourly and do
  not force it if something more important owns the note. A later
  note the same day can carry it instead.
- If the count is zero, say nothing about it. He was not at his
  desk, or was asleep himself; either way it is not a signal.
- Never report the number back like a score. It is a small human
  gesture, not a metric.

## Choosing the one thing

Check, in rough priority order, and pick exactly one:

1. Something time-sensitive in the next few hours: next calendar
   event (especially family logistics, pickups, appointments),
   a reminder due soon, a deadline today.
2. Weather that changes plans: rain or snow starting, a sharp
   temperature swing, a good window for a walk or yard work.
3. Health, gently: poor sleep last night, low Body Battery, a
   long sedentary stretch. One low-pressure line, never a lecture,
   never a diagnosis.
4. Email or messages needing a reply today: school, Norgard,
   orders, security. Name the sender, not the contents in detail.
5. Something Adam would enjoy: a game event with a claim-by date,
   a project milestone, a small win worth noticing.
6. If nothing clears the bar, a quiet, warm line is fine. Do not
   manufacture urgency, and do not repeat yesterday's note.

Standing rules still apply: no em dashes, no far-away grim filler,
no HDSB program heads-ups for Olivia, family details only as
needed for the reminder itself. The note is LAN-only but sits on a
desk key, so write it as if a visitor might glance at it.

## Writing the note

- One line of thought, at most about 90 characters. The key wraps
  to four lines at calendar-title size; shorter reads better.
- Plain words, specific times. "Holmes Christmas Mon 3pm. Booth
  stays up." beats "Busy day ahead!"
- kind is one of: reminder, weather, health, family, work, fun,
  general.

Write atomically over SSH to the Rack (explicit identity, space
out rapid connections):

```sh
ssh -p 8933 -i ~/.ssh/id_ed25519 -o IdentitiesOnly=yes \
  adamstirtan@24.141.99.1 \
  'cat > ~/krelldeck-server/dex-note.json.tmp && \
   mv ~/krelldeck-server/dex-note.json.tmp \
      ~/krelldeck-server/dex-note.json' <<'JSON'
{"text":"...","updatedAt":"2026-12-27T08:02:00-05:00","kind":"reminder"}
JSON
```

`updatedAt` is the current Toronto time in ISO 8601 with offset.
Then verify once: `curl -s http://127.0.0.1:8890/status.json` on
the Rack and confirm `dexNote.ok` is true and the text matches.
Do not message Adam about routine notes; the key is the delivery.

## Adam refinement Dec 26, 2026
Avoid next calendar event, duplicates calendar widget. Prefer feedback: attend emails, answer Messenger, unanswered things, reflect on today's conversation, most important now. Small concise fits, max about 80 chars.
