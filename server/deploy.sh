#!/bin/sh
# Deploy the KrellDeck status server to the Rack mini and (re)start its
# LaunchAgent. Run from the repo root on a machine that can SSH to the
# Rack. LAN only service: never port-forward port 8890.
set -eu

RACK="${RACK:-adamstirtan@24.141.99.1}"
SSH_PORT="${SSH_PORT:-8933}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/id_ed25519}"
SSH="ssh -p $SSH_PORT -i $SSH_KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
SCP="scp -P $SSH_PORT -i $SSH_KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"

$SSH "$RACK" 'mkdir -p ~/krelldeck-server ~/Library/LaunchAgents ~/Library/Logs'
$SCP server/status-server.mjs server/thinking-counter.mjs "$RACK:krelldeck-server/"
if [ -d server/calendar-helper/KrellCalendar.app ]; then
	$SSH "$RACK" 'rm -rf ~/krelldeck-server/KrellCalendar.app'
	$SCP -r server/calendar-helper/KrellCalendar.app "$RACK:krelldeck-server/"
fi
$SCP server/net.adamstirtan.krelldeck-server.plist \
	"$RACK:Library/LaunchAgents/net.adamstirtan.krelldeck-server.plist"
$SSH "$RACK" '
	launchctl bootout gui/$(id -u)/net.adamstirtan.krelldeck-server 2>/dev/null || true
	launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/net.adamstirtan.krelldeck-server.plist
	launchctl kickstart -k gui/$(id -u)/net.adamstirtan.krelldeck-server
	sleep 2
	curl -s http://127.0.0.1:8890/status.json
	echo
	lsof -nP -iTCP:8890 -sTCP:LISTEN
'
