import Foundation
import AppKit
import ApplicationServices
import CoreGraphics
import IOKit
import IOKit.hid

// MARK: - NDJSON Outbound Events (NativeInboundEvent in src/types.ts)

private struct ReadyEvent: Encodable {
    let type = "ready"
    let pid: Int32
}

private struct DeviceStatusEvent: Encodable {
    let type = "device_status"
    let connected: Bool
    let seized: Bool
    let product: String
    let vendorId: Int
    let productId: Int
    let permissionError: String?
}

private struct PermissionsEvent: Encodable {
    let type = "permissions"
    let accessibility: Bool
    let inputMonitoring: String
    let seized: Bool
    let message: String?
}

private struct FrontmostAppEvent: Encodable {
    let type = "frontmost_app"
    let bundleId: String
    let name: String
}

private struct HidReportEvent: Encodable {
    let type = "hid_report"
    let bytes: [Int]
    let rawHex: String
    let timestamp: Int64
}

private struct ActionResultEvent: Encodable {
    let type = "action_result"
    let id: String
    let ok: Bool
    let error: String?
}

private struct LogEvent: Encodable {
    let type = "log"
    let level: String
    let message: String
}

// MARK: - NDJSON Inbound Commands (NativeOutboundCommand in src/types.ts)

private struct InboundCommand: Decodable {
    let type: String
    let id: String?
    let key: String?
    let modifiers: [String]?
    let mode: String?
    let text: String?
    let pressEnter: Bool?
    let restoreDelayMs: Int?
    let bundleId: String?
    let mask: Int?
    let pane: String?
}

// MARK: - Synchronized NDJSON Writer

final class NdjsonWriter: @unchecked Sendable {
    private let queue = DispatchQueue(label: "com.compy.stdout")
    private let encoder: JSONEncoder = {
        let enc = JSONEncoder()
        enc.outputFormatting = [.sortedKeys]
        return enc
    }()

    func emit<T: Encodable>(_ event: T) {
        queue.sync {
            guard var data = try? encoder.encode(event) else {
                return
            }
            data.append(0x0A) // '\n'
            data.withUnsafeBytes { rawBuffer in
                guard let base = rawBuffer.baseAddress else { return }
                _ = fwrite(base, 1, rawBuffer.count, stdout)
            }
            fflush(stdout)
        }
    }

    func log(_ level: String, _ message: String) {
        emit(LogEvent(level: level, message: message))
    }
}

// MARK: - Keycode & Modifier Mapping (macOS US ANSI Virtual Keycodes)

private let keyCodeMap: [String: CGKeyCode] = [
    // Letters
    "a": 0x00,
    "s": 0x01,
    "d": 0x02,
    "f": 0x03,
    "h": 0x04,
    "g": 0x05,
    "z": 0x06,
    "x": 0x07,
    "c": 0x08,
    "v": 0x09,
    "b": 0x0B,
    "q": 0x0C,
    "w": 0x0D,
    "e": 0x0E,
    "r": 0x0F,
    "y": 0x10,
    "t": 0x11,
    "o": 0x1F,
    "u": 0x20,
    "i": 0x22,
    "p": 0x23,
    "l": 0x25,
    "j": 0x26,
    "k": 0x28,
    "n": 0x2D,
    "m": 0x2E,

    // Digits
    "1": 0x12,
    "2": 0x13,
    "3": 0x14,
    "4": 0x15,
    "6": 0x16,
    "5": 0x17,
    "9": 0x19,
    "7": 0x1A,
    "8": 0x1C,
    "0": 0x1D,

    // Punctuation
    "=": 0x18,
    "equal": 0x18,
    "equals": 0x18,
    "-": 0x1B,
    "minus": 0x1B,
    "]": 0x1E,
    "rightbracket": 0x1E,
    "[": 0x21,
    "leftbracket": 0x21,
    "'": 0x27,
    "quote": 0x27,
    ";": 0x29,
    "semicolon": 0x29,
    "\\": 0x2A,
    "backslash": 0x2A,
    ",": 0x2B,
    "comma": 0x2B,
    "/": 0x2C,
    "slash": 0x2C,
    ".": 0x2F,
    "period": 0x2F,
    "`": 0x32,
    "grave": 0x32,
    "backtick": 0x32,

    // Control & navigation keys
    "return": 0x24,
    "enter": 0x24,
    "tab": 0x30,
    "space": 0x31,
    "backspace": 0x33,
    "esc": 0x35,
    "escape": 0x35,
    "home": 0x73,
    "pageup": 0x74,
    "pgup": 0x74,
    "delete": 0x75,
    "forwarddelete": 0x75,
    "del": 0x75,
    "end": 0x77,
    "pagedown": 0x79,
    "pgdn": 0x79,
    "left": 0x7B,
    "arrowleft": 0x7B,
    "right": 0x7C,
    "arrowright": 0x7C,
    "down": 0x7D,
    "arrowdown": 0x7D,
    "up": 0x7E,
    "arrowup": 0x7E,

    // Function keys
    "f1": 0x7A,
    "f2": 0x78,
    "f3": 0x63,
    "f4": 0x76,
    "f5": 0x60,
    "f6": 0x61,
    "f7": 0x62,
    "f8": 0x64,
    "f9": 0x65,
    "f10": 0x6D,
    "f11": 0x67,
    "f12": 0x6F,
]

private func resolveKeyCode(_ rawKey: String) -> CGKeyCode? {
    let trimmed = rawKey.trimmingCharacters(in: .whitespacesAndNewlines)
    if trimmed == " " {
        return 0x31
    }
    let normalized = trimmed.lowercased()
    return keyCodeMap[normalized]
}

private func buildModifierFlags(_ modifiers: [String]) -> CGEventFlags {
    var flags: CGEventFlags = []
    for mod in modifiers {
        switch mod.lowercased() {
        case "cmd", "command", "meta":
            flags.insert(.maskCommand)
        case "ctrl", "control":
            flags.insert(.maskControl)
        case "opt", "option", "alt":
            flags.insert(.maskAlternate)
        case "shift":
            flags.insert(.maskShift)
        default:
            break
        }
    }
    return flags
}

private let COMPY_SYNTHETIC_MAGIC: Int64 = 0x434F4D505901

private let hidUsageToMacKeyCode: [UInt8: CGKeyCode] = [
    // Letters A-Z
    0x04: 0x00, 0x05: 0x0B, 0x06: 0x08, 0x07: 0x02, 0x08: 0x0E, 0x09: 0x03,
    0x0A: 0x05, 0x0B: 0x04, 0x0C: 0x22, 0x0D: 0x26, 0x0E: 0x28, 0x0F: 0x25,
    0x10: 0x2E, 0x11: 0x2D, 0x12: 0x1F, 0x13: 0x23, 0x14: 0x0C, 0x15: 0x0F,
    0x16: 0x01, 0x17: 0x11, 0x18: 0x20, 0x19: 0x09, 0x1A: 0x0D, 0x1B: 0x07,
    0x1C: 0x10, 0x1D: 0x06,
    // Digits 1-9, 0
    0x1E: 0x12, 0x1F: 0x13, 0x20: 0x14, 0x21: 0x15, 0x22: 0x17, 0x23: 0x16,
    0x24: 0x1A, 0x25: 0x1C, 0x26: 0x19, 0x27: 0x1D,
    // Editing & Punctuation
    0x28: 0x24, 0x29: 0x35, 0x2A: 0x33, 0x2B: 0x30, 0x2C: 0x31, 0x2D: 0x1B,
    0x2E: 0x18, 0x2F: 0x21, 0x30: 0x1E, 0x31: 0x2A, 0x32: 0x2A, 0x33: 0x29,
    0x34: 0x27, 0x35: 0x32, 0x36: 0x2B, 0x37: 0x2F, 0x38: 0x2C, 0x39: 0x39,
    // Function keys F1-F12
    0x3A: 0x7A, 0x3B: 0x78, 0x3C: 0x63, 0x3D: 0x76, 0x3E: 0x60, 0x3F: 0x61,
    0x40: 0x62, 0x41: 0x64, 0x42: 0x65, 0x43: 0x6D, 0x44: 0x67, 0x45: 0x6F,
    // Navigation
    0x49: 0x72, 0x4A: 0x73, 0x4B: 0x74, 0x4C: 0x75, 0x4D: 0x77, 0x4E: 0x79,
    0x4F: 0x7C, 0x50: 0x7B, 0x51: 0x7D, 0x52: 0x7E,
    // Keypad
    0x53: 0x47, 0x54: 0x4B, 0x55: 0x43, 0x56: 0x4E, 0x57: 0x45, 0x58: 0x4C,
    0x59: 0x53, 0x5A: 0x54, 0x5B: 0x55, 0x5C: 0x56, 0x5D: 0x57, 0x5E: 0x58,
    0x5F: 0x59, 0x60: 0x5B, 0x61: 0x5C, 0x62: 0x52, 0x63: 0x41, 0x67: 0x51,
    // F13-F20
    0x68: 0x69, 0x69: 0x6B, 0x6A: 0x71, 0x6B: 0x6A, 0x6C: 0x40, 0x6D: 0x4F,
    0x6E: 0x50, 0x6F: 0x5A,
]

private let hidModifierBitToMacKeyCode: [(UInt8, CGKeyCode)] = [
    (0x01, 0x3B), // Left Control
    (0x02, 0x38), // Left Shift
    (0x04, 0x3A), // Left Option
    (0x08, 0x37), // Left Command
    (0x10, 0x3E), // Right Control
    (0x20, 0x3C), // Right Shift
    (0x40, 0x3D), // Right Option
    (0x80, 0x36), // Right Command
]

private func modifierKeyCodes(_ modifiers: [String]) -> [CGKeyCode] {
    var codes: [CGKeyCode] = []
    for mod in modifiers {
        let code: CGKeyCode?
        switch mod.lowercased() {
        case "cmd", "command", "meta":
            code = 0x37
        case "ctrl", "control":
            code = 0x3B
        case "opt", "option", "alt":
            code = 0x3A
        case "shift":
            code = 0x38
        default:
            code = nil
        }
        if let c = code, !codes.contains(c) {
            codes.append(c)
        }
    }
    return codes
}

private func postKeyStroke(keyCode: CGKeyCode, flags: CGEventFlags) -> Bool {
    guard let keyDown = CGEvent(keyboardEventSource: nil, virtualKey: keyCode, keyDown: true),
          let keyUp = CGEvent(keyboardEventSource: nil, virtualKey: keyCode, keyDown: false) else {
        return false
    }
    keyDown.flags = flags
    keyUp.flags = flags
    keyDown.setIntegerValueField(.eventSourceUserData, value: COMPY_SYNTHETIC_MAGIC)
    keyUp.setIntegerValueField(.eventSourceUserData, value: COMPY_SYNTHETIC_MAGIC)
    keyDown.post(tap: .cghidEventTap)
    usleep(3_000)
    keyUp.post(tap: .cghidEventTap)
    return true
}

private func postKeyHold(keyCode: CGKeyCode, modifiers: [String]) -> Bool {
    let flags = buildModifierFlags(modifiers)
    let modCodes = modifierKeyCodes(modifiers)
    var runningFlags: CGEventFlags = []

    for modCode in modCodes {
        switch modCode {
        case 0x37: runningFlags.insert(.maskCommand)
        case 0x3B: runningFlags.insert(.maskControl)
        case 0x3A: runningFlags.insert(.maskAlternate)
        case 0x38: runningFlags.insert(.maskShift)
        default: break
        }
        if let modDown = CGEvent(keyboardEventSource: nil, virtualKey: modCode, keyDown: true) {
            modDown.flags = runningFlags
            modDown.setIntegerValueField(.eventSourceUserData, value: COMPY_SYNTHETIC_MAGIC)
            modDown.post(tap: .cghidEventTap)
            usleep(2_000)
        }
    }

    guard let keyDown = CGEvent(keyboardEventSource: nil, virtualKey: keyCode, keyDown: true) else {
        return false
    }
    keyDown.flags = flags
    keyDown.setIntegerValueField(.eventSourceUserData, value: COMPY_SYNTHETIC_MAGIC)
    keyDown.post(tap: .cghidEventTap)
    return true
}

private func postKeyRelease(keyCode: CGKeyCode, modifiers: [String]) -> Bool {
    let flags = buildModifierFlags(modifiers)
    let modCodes = modifierKeyCodes(modifiers)

    if let keyUp = CGEvent(keyboardEventSource: nil, virtualKey: keyCode, keyDown: false) {
        keyUp.flags = flags
        keyUp.setIntegerValueField(.eventSourceUserData, value: COMPY_SYNTHETIC_MAGIC)
        keyUp.post(tap: .cghidEventTap)
        usleep(2_000)
    }

    var remainingFlags = flags
    for modCode in modCodes.reversed() {
        switch modCode {
        case 0x37: remainingFlags.remove(.maskCommand)
        case 0x3B: remainingFlags.remove(.maskControl)
        case 0x3A: remainingFlags.remove(.maskAlternate)
        case 0x38: remainingFlags.remove(.maskShift)
        default: break
        }
        if let modUp = CGEvent(keyboardEventSource: nil, virtualKey: modCode, keyDown: false) {
            modUp.flags = remainingFlags
            modUp.setIntegerValueField(.eventSourceUserData, value: COMPY_SYNTHETIC_MAGIC)
            modUp.post(tap: .cghidEventTap)
            usleep(2_000)
        }
    }
    return true
}

// MARK: - Attached HID Device Record

private final class AttachedDevice {
    let device: IOHIDDevice
    let buffer: UnsafeMutablePointer<UInt8>
    let bufferSize: Int
    let seized: Bool
    let opened: Bool
    let product: String
    let vendorId: Int
    let productId: Int
    let permissionError: String?

    init(
        device: IOHIDDevice,
        buffer: UnsafeMutablePointer<UInt8>,
        bufferSize: Int,
        seized: Bool,
        opened: Bool,
        product: String,
        vendorId: Int,
        productId: Int,
        permissionError: String?
    ) {
        self.device = device
        self.buffer = buffer
        self.bufferSize = bufferSize
        self.seized = seized
        self.opened = opened
        self.product = product
        self.vendorId = vendorId
        self.productId = productId
        self.permissionError = permissionError
    }

    deinit {
        buffer.deallocate()
    }
}

// MARK: - Main Bridge Controller

final class CompyBridge: @unchecked Sendable {
    let targetVendorId: Int
    let targetProductId: Int
    let writer = NdjsonWriter()

    private var hidManager: IOHIDManager?
    private var attachedDevices: [UnsafeMutableRawPointer: AttachedDevice] = [:]
    private var workspaceObserver: NSObjectProtocol?
    private var hasEmittedDeviceStatus = false
    private var lastKnownProduct = ""
    private var signalSources: [DispatchSourceSignal] = []

    // HID-correlated CGEventTap suppression (used when macOS returns kIOReturnNotPrivileged on SeizeDevice)
    private var eventTap: CFMachPort?
    private var eventTapRunLoopSource: CFRunLoopSource?
    private var comfyActiveKeyCodes: Set<CGKeyCode> = []
    private var comfyRecentReleaseMs: [CGKeyCode: Int64] = [:]

    // Track synthetically held keys so they are always cleanly released on exit or release
    private var activeHeldKeys: [(keyCode: CGKeyCode, modifiers: [String])] = []

    init(vendorId: Int, productId: Int) {
        self.targetVendorId = vendorId
        self.targetProductId = productId
    }

    func start() {
        setupSignalHandlers()

        writer.emit(ReadyEvent(pid: ProcessInfo.processInfo.processIdentifier))

        setupFrontmostAppTracking()
        setupSuppressionEventTap()
        setupHIDManager()
        emitPermissions()
        startStdinReader()
    }

    // MARK: Signal Handling & Cleanup

    private func setupSignalHandlers() {
        signal(SIGPIPE, SIG_IGN)
        for sig in [SIGINT, SIGTERM] {
            signal(sig, SIG_IGN)
            let source = DispatchSource.makeSignalSource(signal: sig, queue: .main)
            source.setEventHandler { [weak self] in
                self?.cleanupAndExit(code: 0)
            }
            source.resume()
            signalSources.append(source)
        }
    }

    func cleanupAndExit(code: Int32) {
        releaseAllHeldKeys()

        if let observer = workspaceObserver {
            NSWorkspace.shared.notificationCenter.removeObserver(observer)
            workspaceObserver = nil
        }

        for (_, entry) in attachedDevices {
            if entry.opened {
                IOHIDDeviceRegisterInputReportCallback(entry.device, entry.buffer, 0, nil, nil)
                IOHIDDeviceUnscheduleFromRunLoop(
                    entry.device,
                    CFRunLoopGetMain(),
                    CFRunLoopMode.defaultMode.rawValue
                )
                IOHIDDeviceClose(entry.device, IOOptionBits(kIOHIDOptionsTypeNone))
            }
        }
        attachedDevices.removeAll()

        if let manager = hidManager {
            IOHIDManagerUnscheduleFromRunLoop(
                manager,
                CFRunLoopGetMain(),
                CFRunLoopMode.defaultMode.rawValue
            )
            IOHIDManagerClose(manager, IOOptionBits(kIOHIDOptionsTypeNone))
            hidManager = nil
        }

        if let source = eventTapRunLoopSource {
            CFRunLoopRemoveSource(CFRunLoopGetMain(), source, .commonModes)
            eventTapRunLoopSource = nil
        }
        if let tap = eventTap {
            CGEvent.tapEnable(tap: tap, enable: false)
            eventTap = nil
        }

        exit(code)
    }

    // MARK: HID-Correlated CGEventTap Suppression

    private var isSuppressionTapActive: Bool {
        eventTap != nil
    }

    private func setupSuppressionEventTap() {
        guard eventTap == nil else { return }
        let mask: CGEventMask =
            (1 << CGEventType.keyDown.rawValue)
            | (1 << CGEventType.keyUp.rawValue)
            | (1 << CGEventType.flagsChanged.rawValue)

        let context = Unmanaged.passUnretained(self).toOpaque()
        guard let tap = CGEvent.tapCreate(
            tap: .cgSessionEventTap,
            place: .headInsertEventTap,
            options: .defaultTap,
            eventsOfInterest: mask,
            callback: suppressionEventTapCallback,
            userInfo: context
        ) else {
            return
        }

        let source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0)
        CFRunLoopAddSource(CFRunLoopGetMain(), source, .commonModes)
        CGEvent.tapEnable(tap: tap, enable: true)
        self.eventTap = tap
        self.eventTapRunLoopSource = source
    }

    fileprivate func handleEventTap(
        type: CGEventType,
        event: CGEvent
    ) -> Unmanaged<CGEvent>? {
        if type == .tapDisabledByTimeout || type == .tapDisabledByUserInput {
            if let tap = eventTap {
                CGEvent.tapEnable(tap: tap, enable: true)
            }
            return Unmanaged.passUnretained(event)
        }

        // Never swallow Compy's own synthesized hotkeys / Cmd+V pastes
        if event.getIntegerValueField(.eventSourceUserData) == COMPY_SYNTHETIC_MAGIC {
            return Unmanaged.passUnretained(event)
        }

        // Only suppress when we have an attached non-seized Comfy device
        guard attachedDevices.values.contains(where: { $0.opened && !$0.seized }) else {
            return Unmanaged.passUnretained(event)
        }

        let code = CGKeyCode(event.getIntegerValueField(.keyboardEventKeycode))
        let nowMs = Int64((Date().timeIntervalSince1970 * 1000.0).rounded())

        if comfyActiveKeyCodes.contains(code) {
            return nil
        }
        if let untilMs = comfyRecentReleaseMs[code] {
            if nowMs <= untilMs {
                return nil
            }
            comfyRecentReleaseMs.removeValue(forKey: code)
        }

        return Unmanaged.passUnretained(event)
    }

    // MARK: Frontmost App Tracking

    private func setupFrontmostAppTracking() {
        if let app = NSWorkspace.shared.frontmostApplication {
            emitFrontmostApp(app)
        } else {
            writer.emit(FrontmostAppEvent(bundleId: "", name: ""))
        }

        workspaceObserver = NSWorkspace.shared.notificationCenter.addObserver(
            forName: NSWorkspace.didActivateApplicationNotification,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            guard let self else { return }
            if let app = notification.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication {
                self.emitFrontmostApp(app)
            }
        }
    }

    private func emitFrontmostApp(_ app: NSRunningApplication) {
        let bundleId = app.bundleIdentifier ?? ""
        let name = app.localizedName ?? (bundleId.isEmpty ? "Unknown" : bundleId)
        writer.emit(FrontmostAppEvent(bundleId: bundleId, name: name))
    }

    // MARK: Permissions

    private var isAnyDeviceSeized: Bool {
        attachedDevices.values.contains { $0.seized || ($0.opened && isSuppressionTapActive) }
    }

    private func currentInputMonitoringStatus() -> String {
        switch IOHIDCheckAccess(kIOHIDRequestTypeListenEvent) {
        case kIOHIDAccessTypeGranted:
            return "granted"
        case kIOHIDAccessTypeDenied:
            return "denied"
        default:
            return "unknown"
        }
    }

    func emitPermissions() {
        let accessibility = AXIsProcessTrusted()
        let inputMonitoring = currentInputMonitoringStatus()
        let seized = isAnyDeviceSeized

        var missing: [String] = []
        if inputMonitoring != "granted" && !seized {
            missing.append("Input Monitoring (System Settings -> Privacy & Security -> Input Monitoring)")
        }
        if !accessibility {
            missing.append("Accessibility (System Settings -> Privacy & Security -> Accessibility)")
        }

        let message: String? = missing.isEmpty
            ? nil
            : "Missing macOS permissions: \(missing.joined(separator: " and "))."

        writer.emit(
            PermissionsEvent(
                accessibility: accessibility,
                inputMonitoring: inputMonitoring,
                seized: seized,
                message: message
            )
        )
    }

    // MARK: IOHIDManager Setup

    private func setupHIDManager() {
        let manager = IOHIDManagerCreate(kCFAllocatorDefault, IOOptionBits(kIOHIDOptionsTypeNone))
        self.hidManager = manager

        let matching: [String: Any] = [
            kIOHIDVendorIDKey as String: targetVendorId,
            kIOHIDProductIDKey as String: targetProductId,
        ]
        IOHIDManagerSetDeviceMatching(manager, matching as CFDictionary)

        let context = Unmanaged.passUnretained(self).toOpaque()
        IOHIDManagerRegisterDeviceMatchingCallback(manager, hidDeviceMatchingCallback, context)
        IOHIDManagerRegisterDeviceRemovalCallback(manager, hidDeviceRemovalCallback, context)
        IOHIDManagerScheduleWithRunLoop(manager, CFRunLoopGetMain(), CFRunLoopMode.defaultMode.rawValue)

        let openResult = IOHIDManagerOpen(manager, IOOptionBits(kIOHIDOptionsTypeNone))
        var managerOpenError: String? = nil
        if openResult != kIOReturnSuccess {
            if openResult == kIOReturnNotPermitted {
                managerOpenError = "Input Monitoring permission denied (kIOReturnNotPermitted). Grant Input Monitoring in macOS System Settings -> Privacy & Security -> Input Monitoring, then restart."
            } else {
                managerOpenError = String(
                    format: "IOHIDManagerOpen failed (IOReturn 0x%08X). Check Input Monitoring permission in macOS System Settings -> Privacy & Security -> Input Monitoring.",
                    UInt32(bitPattern: openResult)
                )
            }
        }

        // Wait briefly for matching callbacks (which can fire even if IOHIDManagerOpen returns kIOReturnNotPermitted).
        // If no device matches on startup, emit an initial disconnected device_status.
        let fallbackError = managerOpenError
        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(150)) { [weak self] in
            guard let self, !self.hasEmittedDeviceStatus else { return }
            self.hasEmittedDeviceStatus = true
            self.writer.emit(
                DeviceStatusEvent(
                    connected: false,
                    seized: false,
                    product: "",
                    vendorId: self.targetVendorId,
                    productId: self.targetProductId,
                    permissionError: fallbackError
                )
            )
        }
    }

    fileprivate func handleDeviceMatching(_ device: IOHIDDevice) {
        let key = Unmanaged.passUnretained(device).toOpaque()
        if attachedDevices[key] != nil {
            return
        }

        let product = (IOHIDDeviceGetProperty(device, kIOHIDProductKey as CFString) as? String) ?? "USB HID Device"
        let vendorId = (IOHIDDeviceGetProperty(device, kIOHIDVendorIDKey as CFString) as? NSNumber)?.intValue ?? targetVendorId
        let productId = (IOHIDDeviceGetProperty(device, kIOHIDProductIDKey as CFString) as? NSNumber)?.intValue ?? targetProductId
        let reportedMaxSize = (IOHIDDeviceGetProperty(device, kIOHIDMaxInputReportSizeKey as CFString) as? NSNumber)?.intValue ?? 64
        let bufferSize = max(reportedMaxSize, 64)

        lastKnownProduct = product

        let previouslySeized = isAnyDeviceSeized

        var seized = false
        var opened = false
        var permissionError: String? = nil

        let seizeResult = IOHIDDeviceOpen(device, IOOptionBits(kIOHIDOptionsTypeSeizeDevice))
        if seizeResult == kIOReturnSuccess {
            seized = true
            opened = true
        } else {
            let fallbackResult = IOHIDDeviceOpen(device, IOOptionBits(kIOHIDOptionsTypeNone))
            opened = (fallbackResult == kIOReturnSuccess)
            if opened {
                setupSuppressionEventTap()
            }
            if opened && isSuppressionTapActive {
                // macOS Sequoia restricts kIOHIDOptionsTypeSeizeDevice on boot keyboards to root,
                // so we capture exclusively via IOHIDDevice + HID-correlated CGEventTap suppression.
                permissionError = nil
            } else if seizeResult == kIOReturnNotPermitted || fallbackResult == kIOReturnNotPermitted {
                permissionError = "Exclusive device seize denied (kIOReturnNotPermitted). Grant Input Monitoring in macOS System Settings -> Privacy & Security -> Input Monitoring, then restart."
            } else if seizeResult == kIOReturnExclusiveAccess {
                permissionError = "Device is already exclusively seized by another process (kIOReturnExclusiveAccess). Close other HID capture apps or check Input Monitoring in System Settings -> Privacy & Security -> Input Monitoring."
            } else if opened && !AXIsProcessTrusted() {
                permissionError = "COMFY-5 connected, but Accessibility permission is needed to suppress Comfy keystrokes from leaking into apps."
            } else {
                permissionError = String(
                    format: "Failed to exclusively seize device (IOReturn 0x%08X). Grant Input Monitoring & Accessibility in macOS System Settings -> Privacy & Security.",
                    UInt32(bitPattern: seizeResult)
                )
            }
        }

        let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity: bufferSize)
        buffer.initialize(repeating: 0, count: bufferSize)

        if opened {
            let context = Unmanaged.passUnretained(self).toOpaque()
            IOHIDDeviceScheduleWithRunLoop(device, CFRunLoopGetMain(), CFRunLoopMode.defaultMode.rawValue)
            IOHIDDeviceRegisterInputReportCallback(
                device,
                buffer,
                bufferSize,
                hidInputReportCallback,
                context
            )
        }

        let entry = AttachedDevice(
            device: device,
            buffer: buffer,
            bufferSize: bufferSize,
            seized: seized,
            opened: opened,
            product: product,
            vendorId: vendorId,
            productId: productId,
            permissionError: permissionError
        )
        attachedDevices[key] = entry

        hasEmittedDeviceStatus = true
        writer.emit(
            DeviceStatusEvent(
                connected: true,
                seized: isAnyDeviceSeized,
                product: product,
                vendorId: vendorId,
                productId: productId,
                permissionError: isAnyDeviceSeized ? nil : permissionError
            )
        )

        if isAnyDeviceSeized != previouslySeized {
            emitPermissions()
        }
    }

    fileprivate func handleDeviceRemoval(_ device: IOHIDDevice) {
        let key = Unmanaged.passUnretained(device).toOpaque()
        let previouslySeized = isAnyDeviceSeized

        guard let entry = attachedDevices.removeValue(forKey: key) else {
            return
        }

        if entry.opened {
            IOHIDDeviceRegisterInputReportCallback(entry.device, entry.buffer, 0, nil, nil)
            IOHIDDeviceUnscheduleFromRunLoop(
                entry.device,
                CFRunLoopGetMain(),
                CFRunLoopMode.defaultMode.rawValue
            )
            IOHIDDeviceClose(entry.device, IOOptionBits(kIOHIDOptionsTypeNone))
        }

        hasEmittedDeviceStatus = true
        if let remaining = attachedDevices.values.first {
            writer.emit(
                DeviceStatusEvent(
                    connected: true,
                    seized: isAnyDeviceSeized,
                    product: remaining.product,
                    vendorId: remaining.vendorId,
                    productId: remaining.productId,
                    permissionError: isAnyDeviceSeized ? nil : remaining.permissionError
                )
            )
        } else {
            writer.emit(
                DeviceStatusEvent(
                    connected: false,
                    seized: false,
                    product: entry.product.isEmpty ? lastKnownProduct : entry.product,
                    vendorId: entry.vendorId,
                    productId: entry.productId,
                    permissionError: nil
                )
            )
        }

        if isAnyDeviceSeized != previouslySeized {
            emitPermissions()
        }
    }

    fileprivate func handleInputReport(_ report: UnsafeMutablePointer<UInt8>, length: CFIndex) {
        guard length > 0 else { return }

        var bytes: [Int] = []
        bytes.reserveCapacity(length)
        var hexParts: [String] = []
        hexParts.reserveCapacity(length)

        for i in 0..<length {
            let b = report[i]
            bytes.append(Int(b))
            hexParts.append(String(format: "%02X", b))
        }

        let rawHex = hexParts.joined(separator: " ")
        let timestamp = Int64((Date().timeIntervalSince1970 * 1000.0).rounded())

        // Update HID-correlated suppression keyCode set before emitting report
        var nextCodes: Set<CGKeyCode> = []
        if length >= 1 {
            let modByte = report[0]
            for (bit, code) in hidModifierBitToMacKeyCode {
                if (modByte & bit) != 0 {
                    nextCodes.insert(code)
                }
            }
        }
        let keyLimit = min(length, 8)
        if keyLimit > 2 {
            for i in 2..<keyLimit {
                let usage = report[i]
                if usage >= 0x04, let code = hidUsageToMacKeyCode[usage] {
                    nextCodes.insert(code)
                }
            }
        }
        for prev in comfyActiveKeyCodes where !nextCodes.contains(prev) {
            comfyRecentReleaseMs[prev] = timestamp + 80
        }
        comfyActiveKeyCodes = nextCodes

        writer.emit(HidReportEvent(bytes: bytes, rawHex: rawHex, timestamp: timestamp))
    }

    // MARK: Stdin Command Reader

    private func startStdinReader() {
        var st = stat()
        let isPipeOrSocket: Bool
        if fstat(STDIN_FILENO, &st) == 0 {
            let fileType = st.st_mode & S_IFMT
            isPipeOrSocket = (fileType == S_IFIFO || fileType == S_IFSOCK)
        } else {
            isPipeOrSocket = false
        }

        let stdinQueue = DispatchQueue(label: "com.compy.stdin", qos: .userInitiated)
        stdinQueue.async { [weak self] in
            while let line = readLine(strippingNewline: true) {
                let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
                if trimmed.isEmpty { continue }
                guard let self else { return }
                self.dispatchCommandLine(trimmed)
            }

            // If connected to a parent pipe/socket, EOF means parent closed stdin -> exit cleanly.
            if isPipeOrSocket {
                DispatchQueue.main.async { [weak self] in
                    self?.cleanupAndExit(code: 0)
                }
            }
        }
    }

    private func dispatchCommandLine(_ line: String) {
        guard let data = line.data(using: .utf8) else {
            writer.log("warn", "Failed to decode stdin line as UTF-8")
            return
        }

        let cmd: InboundCommand
        do {
            cmd = try JSONDecoder().decode(InboundCommand.self, from: data)
        } catch {
            writer.log("warn", "Invalid JSON command: \(error.localizedDescription)")
            return
        }

        DispatchQueue.main.async { [weak self] in
            self?.handleCommand(cmd)
        }
    }

    private func handleCommand(_ cmd: InboundCommand) {
        switch cmd.type {
        case "check_permissions":
            emitPermissions()

        case "request_permissions":
            let pane = cmd.pane ?? "both"
            if pane == "inputMonitoring" || pane == "both" {
                _ = IOHIDRequestAccess(kIOHIDRequestTypeListenEvent)
            }
            if pane == "accessibility" || pane == "both" {
                let key = "AXTrustedCheckOptionPrompt" as CFString
                let opts = [key: kCFBooleanTrue!] as CFDictionary
                _ = AXIsProcessTrustedWithOptions(opts)
            }
            emitPermissions()

        case "focus_app":
            let id = cmd.id ?? ""
            guard let bundleId = cmd.bundleId, !bundleId.isEmpty else {
                writer.emit(ActionResultEvent(id: id, ok: false, error: "Missing bundleId"))
                return
            }
            handleFocusApp(id: id, bundleId: bundleId)

        case "send_hotkey":
            let id = cmd.id ?? ""
            guard let key = cmd.key, !key.isEmpty else {
                writer.emit(ActionResultEvent(id: id, ok: false, error: "Missing key"))
                return
            }
            handleSendHotkey(id: id, key: key, modifiers: cmd.modifiers ?? [], mode: cmd.mode ?? "tap")

        case "paste_text":
            let id = cmd.id ?? ""
            guard let text = cmd.text else {
                writer.emit(ActionResultEvent(id: id, ok: false, error: "Missing text"))
                return
            }
            handlePasteText(
                id: id,
                text: text,
                pressEnter: cmd.pressEnter ?? false,
                restoreDelayMs: cmd.restoreDelayMs ?? 200
            )

        case "set_leds":
            let id = cmd.id ?? ""
            let mask = cmd.mask ?? 0
            handleSetLeds(id: id, mask: mask)

        default:
            if let id = cmd.id {
                writer.emit(ActionResultEvent(id: id, ok: false, error: "Unknown command type: \(cmd.type)"))
            } else {
                writer.log("warn", "Unknown command type: \(cmd.type)")
            }
        }
    }

    // MARK: Command Handlers

    private func handleFocusApp(id: String, bundleId: String) {
        let query = bundleId.trimmingCharacters(in: .whitespacesAndNewlines)

        // 1. Try matching running app by bundle ID
        let runningById = NSRunningApplication.runningApplications(withBundleIdentifier: query)
            .filter { !$0.isTerminated }
        if let app = runningById.first {
            app.unhide()
            if app.activate(options: [.activateAllWindows]) {
                writer.emit(ActionResultEvent(id: id, ok: true, error: nil))
                return
            }
        }

        // 2. Try matching running app by display name (case-insensitive)
        let lowerQuery = query.lowercased().replacingOccurrences(of: ".app", with: "")
        if let app = NSWorkspace.shared.runningApplications.first(where: {
            !$0.isTerminated && ($0.localizedName?.lowercased() == lowerQuery)
        }) {
            app.unhide()
            if app.activate(options: [.activateAllWindows]) {
                writer.emit(ActionResultEvent(id: id, ok: true, error: nil))
                return
            }
        }

        // 3. Resolve application URL by bundle ID or by name in standard macOS app folders
        var resolvedUrl = NSWorkspace.shared.urlForApplication(withBundleIdentifier: query)
        if resolvedUrl == nil {
            let appFile = query.hasSuffix(".app") ? query : "\(query).app"
            let searchDirs = [
                "/Applications",
                "\(NSHomeDirectory())/Applications",
                "/System/Applications",
                "/System/Applications/Utilities",
            ]
            for dir in searchDirs {
                let candidate = "\(dir)/\(appFile)"
                if FileManager.default.fileExists(atPath: candidate) {
                    resolvedUrl = URL(fileURLWithPath: candidate)
                    break
                }
            }
        }

        guard let appUrl = resolvedUrl else {
            writer.emit(ActionResultEvent(id: id, ok: false, error: "Application not found: \(query)"))
            return
        }

        let config = NSWorkspace.OpenConfiguration()
        config.activates = true
        NSWorkspace.shared.openApplication(at: appUrl, configuration: config) { [weak self] _, error in
            guard let self else { return }
            if let error {
                self.writer.emit(ActionResultEvent(id: id, ok: false, error: error.localizedDescription))
            } else {
                self.writer.emit(ActionResultEvent(id: id, ok: true, error: nil))
            }
        }
    }

    private func releaseAllHeldKeys() {
        for held in activeHeldKeys.reversed() {
            _ = postKeyRelease(keyCode: held.keyCode, modifiers: held.modifiers)
        }
        activeHeldKeys.removeAll()
    }

    private func handleSendHotkey(id: String, key: String, modifiers: [String], mode: String) {
        guard let keyCode = resolveKeyCode(key) else {
            writer.emit(ActionResultEvent(id: id, ok: false, error: "Unsupported key: \(key)"))
            return
        }

        let normalizedMode = mode.lowercased()
        let ok: Bool
        if normalizedMode == "hold" {
            // Release any previously held synthetic key so modifiers never accumulate
            releaseAllHeldKeys()
            ok = postKeyHold(keyCode: keyCode, modifiers: modifiers)
            if ok {
                activeHeldKeys.append((keyCode: keyCode, modifiers: modifiers))
            }
        } else if normalizedMode == "release" {
            ok = postKeyRelease(keyCode: keyCode, modifiers: modifiers)
            activeHeldKeys.removeAll { $0.keyCode == keyCode }
            // Also release any other held synthetic keys as a safety net
            if !activeHeldKeys.isEmpty {
                releaseAllHeldKeys()
            }
        } else {
            let flags = buildModifierFlags(modifiers)
            ok = postKeyStroke(keyCode: keyCode, flags: flags)
        }

        if ok {
            writer.emit(ActionResultEvent(id: id, ok: true, error: nil))
        } else {
            writer.emit(ActionResultEvent(id: id, ok: false, error: "Failed to synthesize CGEvent for key: \(key)"))
        }
    }

    private func handlePasteText(id: String, text: String, pressEnter: Bool, restoreDelayMs: Int) {
        let pasteboard = NSPasteboard.general

        // Snapshot all pasteboard items and their representations before overwriting.
        var savedItems: [[(NSPasteboard.PasteboardType, Data)]] = []
        if let items = pasteboard.pasteboardItems {
            for item in items {
                var reps: [(NSPasteboard.PasteboardType, Data)] = []
                for type in item.types {
                    if let data = item.data(forType: type) {
                        reps.append((type, data))
                    }
                }
                if !reps.isEmpty {
                    savedItems.append(reps)
                }
            }
        }

        pasteboard.clearContents()
        guard pasteboard.setString(text, forType: .string) else {
            writer.emit(ActionResultEvent(id: id, ok: false, error: "Failed to write text to NSPasteboard"))
            return
        }
        let expectedChangeCount = pasteboard.changeCount

        // Cmd+V (kVK_ANSI_V = 9)
        guard postKeyStroke(keyCode: 9, flags: .maskCommand) else {
            writer.emit(ActionResultEvent(id: id, ok: false, error: "Failed to synthesize Cmd+V"))
            return
        }

        if pressEnter {
            DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(50)) { [weak self] in
                guard let self else { return }
                let ok = postKeyStroke(keyCode: 36, flags: [])
                if ok {
                    self.writer.emit(ActionResultEvent(id: id, ok: true, error: nil))
                } else {
                    self.writer.emit(ActionResultEvent(id: id, ok: false, error: "Failed to synthesize Return key"))
                }
            }
        } else {
            writer.emit(ActionResultEvent(id: id, ok: true, error: nil))
        }

        let effectiveDelayMs = max(pressEnter ? 100 : 0, restoreDelayMs)
        DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(effectiveDelayMs)) {
            guard pasteboard.changeCount == expectedChangeCount else {
                return
            }
            pasteboard.clearContents()
            if !savedItems.isEmpty {
                var restored: [NSPasteboardItem] = []
                restored.reserveCapacity(savedItems.count)
                for reps in savedItems {
                    let pbItem = NSPasteboardItem()
                    for (type, data) in reps {
                        pbItem.setData(data, forType: type)
                    }
                    restored.append(pbItem)
                }
                pasteboard.writeObjects(restored)
            }
        }
    }

    private func handleSetLeds(id: String, mask: Int) {
        let target = attachedDevices.values.first(where: { $0.seized && $0.opened })
            ?? attachedDevices.values.first(where: { $0.opened })

        guard let entry = target else {
            writer.emit(ActionResultEvent(id: id, ok: false, error: "No open HID device connected"))
            return
        }

        var report: [UInt8] = [UInt8(mask & 0x07)]
        let status = IOHIDDeviceSetReport(
            entry.device,
            kIOHIDReportTypeOutput,
            0,
            &report,
            report.count
        )

        if status == kIOReturnSuccess {
            writer.emit(ActionResultEvent(id: id, ok: true, error: nil))
        } else {
            let err = String(format: "IOHIDDeviceSetReport failed (IOReturn 0x%08X)", UInt32(bitPattern: status))
            writer.emit(ActionResultEvent(id: id, ok: false, error: err))
        }
    }
}

// MARK: - C Callbacks for IOKit & CoreGraphics

private func suppressionEventTapCallback(
    proxy: CGEventTapProxy,
    type: CGEventType,
    event: CGEvent,
    userInfo: UnsafeMutableRawPointer?
) -> Unmanaged<CGEvent>? {
    guard let userInfo else {
        return Unmanaged.passUnretained(event)
    }
    let bridge = Unmanaged<CompyBridge>.fromOpaque(userInfo).takeUnretainedValue()
    return bridge.handleEventTap(type: type, event: event)
}

private func hidDeviceMatchingCallback(
    context: UnsafeMutableRawPointer?,
    result: IOReturn,
    sender: UnsafeMutableRawPointer?,
    device: IOHIDDevice
) {
    guard result == kIOReturnSuccess, let context else { return }
    let bridge = Unmanaged<CompyBridge>.fromOpaque(context).takeUnretainedValue()
    bridge.handleDeviceMatching(device)
}

private func hidDeviceRemovalCallback(
    context: UnsafeMutableRawPointer?,
    result: IOReturn,
    sender: UnsafeMutableRawPointer?,
    device: IOHIDDevice
) {
    guard let context else { return }
    let bridge = Unmanaged<CompyBridge>.fromOpaque(context).takeUnretainedValue()
    bridge.handleDeviceRemoval(device)
}

private func hidInputReportCallback(
    context: UnsafeMutableRawPointer?,
    result: IOReturn,
    sender: UnsafeMutableRawPointer?,
    type: IOHIDReportType,
    reportID: UInt32,
    report: UnsafeMutablePointer<UInt8>,
    reportLength: CFIndex
) {
    guard result == kIOReturnSuccess, let context else { return }
    let bridge = Unmanaged<CompyBridge>.fromOpaque(context).takeUnretainedValue()
    bridge.handleInputReport(report, length: reportLength)
}

// MARK: - CLI Parsing & Entry Point

private func parseIntArg(_ raw: String) -> Int? {
    let s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    if s.hasPrefix("0x") || s.hasPrefix("0X") {
        return Int(s.dropFirst(2), radix: 16)
    }
    return Int(s, radix: 10)
}

private func parseCliArgs(_ args: [String]) -> (vid: Int, pid: Int) {
    var vid = 0xFFFE
    var pid = 0x0101

    var i = 1
    while i < args.count {
        let arg = args[i]
        if arg == "--vid", i + 1 < args.count {
            if let parsed = parseIntArg(args[i + 1]) {
                vid = parsed
            }
            i += 2
            continue
        } else if arg.hasPrefix("--vid=") {
            if let parsed = parseIntArg(String(arg.dropFirst("--vid=".count))) {
                vid = parsed
            }
        } else if arg == "--pid", i + 1 < args.count {
            if let parsed = parseIntArg(args[i + 1]) {
                pid = parsed
            }
            i += 2
            continue
        } else if arg.hasPrefix("--pid=") {
            if let parsed = parseIntArg(String(arg.dropFirst("--pid=".count))) {
                pid = parsed
            }
        }
        i += 1
    }

    return (vid, pid)
}

setbuf(stdout, nil)

let cli = parseCliArgs(CommandLine.arguments)
let app = NSApplication.shared
app.setActivationPolicy(.prohibited)

let bridge = CompyBridge(vendorId: cli.vid, productId: cli.pid)
bridge.start()

RunLoop.main.run()
