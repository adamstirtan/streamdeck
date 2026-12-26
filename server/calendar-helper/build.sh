#!/bin/sh
# Build KrellCalendar.app (EventKit helper). Run on a Mac with Swift.
set -eu
cd "$(dirname "$0")"
APP="KrellCalendar.app"
mkdir -p "$APP/Contents/MacOS"
cp Info.plist "$APP/Contents/Info.plist"
swiftc -O -o "$APP/Contents/MacOS/KrellCalendar" main.swift -framework EventKit -framework Foundation
codesign --force --sign - "$APP"
echo "built $APP"
