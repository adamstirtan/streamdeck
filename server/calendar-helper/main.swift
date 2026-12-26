import EventKit
import Foundation

// KrellDeck calendar helper POC. Read-only.
// Usage: KrellCalendar [--output path] [--calendars Adam,Andrea,Family] [--no-request]
// --no-request: never prompt; emit ok:false unless access already granted.
// The status server uses it so a missing grant cannot spam prompts.
// Prints JSON: auth status, today's remaining count, next event.

struct NextEvent: Codable {
    var title: String
    var calendar: String
    var start: String
    var end: String
    var allDay: Bool
}
struct Output: Codable {
    var ok: Bool
    var at: String
    var authStatus: Int
    var calendars: [String]
    var remainingToday: Int
    var next: NextEvent?
    var error: String?
}

var outputPath: String? = nil
var noRequest = false
var wanted: Set<String> = ["Adam", "Andrea", "Family"]
var args = Array(CommandLine.arguments.dropFirst())
while !args.isEmpty {
    let a = args.removeFirst()
    if a == "--output", !args.isEmpty { outputPath = args.removeFirst() }
    if a == "--no-request" { noRequest = true }
    if a == "--calendars", !args.isEmpty {
        wanted = Set(args.removeFirst().split(separator: ",").map(String.init))
    }
}

func emit(_ out: Output) {
    let enc = JSONEncoder()
    enc.outputFormatting = [.sortedKeys]
    let data = (try? enc.encode(out)) ?? Data("{}".utf8)
    if let outputPath {
        try? data.write(to: URL(fileURLWithPath: outputPath))
    } else {
        FileHandle.standardOutput.write(data)
        FileHandle.standardOutput.write(Data("\n".utf8))
    }
}

let store = EKEventStore()
var granted = EKEventStore.authorizationStatus(for: .event) == .fullAccess
var requestError: String? = nil
if !granted && !noRequest {
    let sem = DispatchSemaphore(value: 0)
    store.requestFullAccessToEvents { ok, err in
        granted = ok
        requestError = err?.localizedDescription
        sem.signal()
    }
    _ = sem.wait(timeout: .now() + 120)
}
let iso = ISO8601DateFormatter()

let status = EKEventStore.authorizationStatus(for: .event)
guard granted else {
    emit(Output(ok: false, at: iso.string(from: Date()), authStatus: status.rawValue, calendars: [],
                remainingToday: 0, next: nil,
                error: requestError ?? "calendar access not granted"))
    exit(2)
}

let calendars = store.calendars(for: .event).filter { wanted.contains($0.title) }
let now = Date()
let cal = Calendar.current
let endOfToday = cal.date(bySettingHour: 23, minute: 59, second: 59, of: now) ?? now
let weekAhead = now.addingTimeInterval(7 * 86400)

let todayPred = store.predicateForEvents(withStart: cal.startOfDay(for: now),
                                         end: endOfToday, calendars: calendars)
let remaining = store.events(matching: todayPred).filter { $0.endDate > now }

let futurePred = store.predicateForEvents(withStart: now, end: weekAhead, calendars: calendars)
let upcoming = store.events(matching: futurePred)
    .filter { $0.startDate > now }
    .sorted { $0.startDate < $1.startDate }

let next = upcoming.first.map {
    NextEvent(title: $0.title ?? "", calendar: $0.calendar.title,
              start: iso.string(from: $0.startDate),
              end: iso.string(from: $0.endDate), allDay: $0.isAllDay)
}
emit(Output(ok: true, at: iso.string(from: now), authStatus: status.rawValue,
            calendars: calendars.map(\.title).sorted(),
            remainingToday: remaining.count, next: next, error: nil))
