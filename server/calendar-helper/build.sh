#!/bin/sh
# Build KrellCalendar.app (EventKit helper). Run on a Mac with Swift.
set -eu
cd "$(dirname "$0")"
APP="KrellCalendar.app"
mkdir -p "$APP/Contents/MacOS"
cp Info.plist "$APP/Contents/Info.plist"
# Pin the deployment target: without it the binary requires the build
# machine's macOS (MacBook 27.x) and LaunchServices on the Rack (26.x)
# refuses to open it with error -10825.
swiftc -O -target arm64-apple-macosx14.0 -o "$APP/Contents/MacOS/KrellCalendar" main.swift -framework EventKit -framework Foundation
codesign --force --sign - "$APP"
echo "built $APP"
