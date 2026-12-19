// Press a Mac media/system key, like the keyboard's F-row keys do.
// Usage: mediakey play|next|prev|volup|voldown|mute|brightup|brightdown
// Needs Accessibility permission for the app that runs it.
import AppKit

let keys: [String: Int32] = [
    "volup": 0, "voldown": 1, "brightup": 2, "brightdown": 3,
    "mute": 7, "play": 16, "next": 17, "prev": 18,
]

guard CommandLine.arguments.count > 1, let code = keys[CommandLine.arguments[1]] else {
    print("usage: mediakey " + keys.keys.sorted().joined(separator: "|"))
    exit(1)
}

func post(_ down: Bool) {
    let flags = NSEvent.ModifierFlags(rawValue: down ? 0xA00 : 0xB00)
    let data1 = Int((code << 16) | ((down ? 0xA : 0xB) << 8))
    let ev = NSEvent.otherEvent(with: .systemDefined, location: .zero, modifierFlags: flags,
                                timestamp: 0, windowNumber: 0, context: nil,
                                subtype: 8, data1: data1, data2: -1)
    ev?.cgEvent?.post(tap: .cghidEventTap)
}

post(true); usleep(30000)
post(false); usleep(100000)
