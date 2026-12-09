import AppKit
import SwiftUI

private let viewport = NSSize(width: 402, height: 874)

@main
struct RN3FixtureApp: App {
    private let bundleURL = Bundle.main.url(forResource: "main", withExtension: "jsbundle")

    var body: some Scene {
        WindowGroup("Appstent RN3") {
            if let bundleURL {
                FixturePane(bundleURL: bundleURL)
                    .frame(minWidth: 500, minHeight: 420)
            } else {
                Text("Missing React Native bundle")
            }
        }
        .defaultSize(width: 900, height: 940)
        .defaultLaunchBehavior(.presented)
    }
}

private struct FixturePane: View {
    @StateObject private var runtime: RuntimeOwner

    init(bundleURL: URL) {
        _runtime = StateObject(wrappedValue: RuntimeOwner(bundleURL: bundleURL))
    }

    var body: some View {
        HStack(spacing: 16) {
            PreviewSurface(runtime: runtime.bridge, id: "left")
            PreviewSurface(runtime: runtime.bridge, id: "right")
        }
        .padding(16)
        .onAppear { runtime.startVerification() }
    }
}

private final class RuntimeOwner: ObservableObject {
    let bridge: FixtureRuntime
    private var verification: Verification?
    private var trackpadCheck: Task<Void, Never>?

    init(bundleURL: URL) {
        bridge = FixtureRuntime(bundleURL: bundleURL)
    }

    deinit { trackpadCheck?.cancel() }

    @MainActor
    func startVerification() {
        let arguments = ProcessInfo.processInfo.arguments
        if let flag = arguments.firstIndex(of: "--trackpad"), arguments.indices.contains(flag + 2),
           ["horizontal", "vertical"].contains(arguments[flag + 1]) {
            guard trackpadCheck == nil else { return }
            let vertical = arguments[flag + 1] == "vertical"
            let evidence = URL(fileURLWithPath: arguments[flag + 2])
            bridge.show(revision: vertical ? "left-vertical-pager" : "left-features", on: "left")
            trackpadCheck = Task { [bridge] in
                for await note in NotificationCenter.default.notifications(named: .init("RN3PagerTrackpadSnap")) {
                    var result = note.userInfo ?? [:]
                    try? await Task.sleep(for: .milliseconds(400))
                    guard let sample = bridge.pagerRotation(surface: "left", vertical: vertical),
                          let progress = sample["progress"], let page = result["page"] as? Int else { continue }
                    result["settledProgress"] = progress
                    result["settled"] = abs(progress.doubleValue - Double(page)) < 0.015
                    if let data = try? JSONSerialization.data(withJSONObject: result),
                       let line = String(data: data, encoding: .utf8) {
                        let previous = (try? String(contentsOf: evidence, encoding: .utf8)) ?? ""
                        try? (previous + line + "\n").write(to: evidence, atomically: true, encoding: .utf8)
                    }
                }
            }
            return
        }
        if let flag = arguments.firstIndex(of: "--voiceover"), arguments.indices.contains(flag + 3),
           let width = Double(arguments[flag + 1]), let height = Double(arguments[flag + 2]) {
            let evidence = URL(fileURLWithPath: arguments[flag + 3])
            bridge.onEvent = { event in
                if event["type"] as? String == "action",
                   let data = try? JSONSerialization.data(withJSONObject: event),
                   let line = String(data: data, encoding: .utf8) {
                    let previous = (try? String(contentsOf: evidence, encoding: .utf8)) ?? ""
                    try? (previous + line + "\n").write(to: evidence, atomically: true, encoding: .utf8)
                }
            }
            Task {
                for _ in 0..<30 {
                    if bridge.resize(NSSize(width: width, height: height), on: "left") { return }
                    try? await Task.sleep(for: .milliseconds(100))
                }
            }
            return
        }
        guard verification == nil, let flag = arguments.firstIndex(of: "--verify"),
              arguments.indices.contains(flag + 1) else { return }
        let directory = URL(fileURLWithPath: arguments[flag + 1], isDirectory: true)
        let run = Verification(runtime: bridge, directory: directory)
        verification = run
        Task { await run.run() }
    }
}

private struct PreviewSurface: NSViewControllerRepresentable {
    let runtime: FixtureRuntime
    let id: String

    func makeNSViewController(context: Context) -> NSViewController {
        let controller = NSViewController()
        controller.view = ViewportView(surface: runtime.makeSurface(id: id))
        return controller
    }

    func updateNSViewController(_ controller: NSViewController, context: Context) {}
}

@MainActor
private final class Verification {
    private struct Failure: LocalizedError {
        let detail: String
        var errorDescription: String? { detail }
    }

    private struct Expected {
        let surface: String
        let revision: String
        let background: UInt32
        let action: UInt32
        let videoChannel: Int
        let label: String

        static let left = Self(surface: "left", revision: "left-r1", background: 0xE4EEF9,
                               action: 0xAFCCE9, videoChannel: 0, label: "Inspect left")
        static let right = Self(surface: "right", revision: "right-r1", background: 0xE7F4E5,
                                action: 0xB4D7B0, videoChannel: 2, label: "Inspect right")
        static let updated = Self(surface: "left", revision: "left-r2", background: 0xFBE8D8,
                                  action: 0xE9BB9A, videoChannel: 1, label: "Inspect updated left")
    }

    private let runtime: FixtureRuntime
    private let directory: URL
    private var events: [[String: Any]] = []

    init(runtime: FixtureRuntime, directory: URL) {
        self.runtime = runtime
        self.directory = directory
        runtime.onEvent = { [weak self] event in self?.events.append(event) }
    }

    func run() async {
        let result: String
        do {
            try require(runtime.capture(surface: "left", revision: "left-r1") == nil, "Capture before readiness")
            try await waitFor("fixture window") { self.runtime.resize(NSSize(width: 900, height: 907), on: "left") }
            try await pause()
            let left = try await frame(.left)
            let right = try await frame(.right)
            try save(left, as: "left-r1")
            try save(right, as: "right-r1")

            let baseline = try await accessibility(.left)
            try require(runtime.resize(NSSize(width: 680, height: 650), on: "left"), "Could not resize AppKit window")
            try await pause()
            let scaled = try await accessibility(.left)
            let ratio = scaled / baseline
            try require((0.55...0.85).contains(ratio), "Unexpected accessibility frame scale \(ratio)")
            _ = try await accessibility(.right)
            try await interact(.left, frame: try await frame(.left))
            try await interact(.right, frame: try await frame(.right))
            try checkKeyboardActivation(.left)
            try await waitFor("keyboard action") {
                self.events.filter { self.matches($0, "action", .left) }.count == 2
            }
            try save(try await frame(.left, selected: true), as: "left-medium-selected")

            try require(runtime.resize(NSSize(width: 550, height: 515), on: "left"), "Could not further resize AppKit window")
            try await pause()
            let smaller = try await accessibility(.right)
            try require((0.40...0.69).contains(smaller / baseline), "Unexpected smaller accessibility frame")
            let rightSelected = try await frame(.right, selected: true)
            try save(rightSelected, as: "right-before-update")
            try save(try await frame(.left, selected: true), as: "left-selected")

            runtime.show(revision: "left-pending", on: "left")
            try require(runtime.capture(surface: "left", revision: "left-r1") == nil, "Obsolete capture")
            try await waitFor("first deferred include") { self.deferredEvents("documentRequested").count == 1 }
            runtime.invalidate(document: "shared", on: "left")
            try await waitFor("include abort and replacement") {
                self.deferredEvents("documentCancelled").contains { $0["cause"] as? String == "abort" } &&
                    self.deferredEvents("documentRequested").count == 2
            }
            runtime.show(revision: "left-r2", on: "left")
            try require(runtime.capture(surface: "left", revision: "left-r2") == nil, "Capture before new layout")
            try require(runtime.capture(surface: "right", revision: "right-r1") != nil, "Sibling lost readiness")

            let updated = try await frame(.updated)
            try save(updated, as: "left-r2")
            let rightAfter = try await frame(.right, selected: true)
            try save(rightAfter, as: "right-after-update")
            try require(sameStaticPixels(rightSelected, rightAfter), "Right document pixels changed outside video")
            _ = try await accessibility(.updated)
            try await interact(.updated, frame: updated)
            try save(try await frame(.updated, selected: true), as: "left-r2-selected")
            try checkKeyboardActivation(.updated)
            try await waitFor("keyboard action at the smaller scale") {
                self.events.filter { self.matches($0, "action", .updated) }.count == 2
            }
            try await waitFor("late include replies") { self.deferredEvents("documentReplyDropped").count == 2 }
            try require(deferredEvents("documentResolved").isEmpty, "Obsolete include reached the renderer")
            try require(deferredEvents("documentCancelled").contains { $0["cause"] as? String == "revisionChanged" },
                        "Missing revision cancellation")
            try require(events.filter { $0["type"] as? String == "action" }.count == 5, "Unexpected extra action")
            try require(events.filter { $0["type"] as? String == "previewSelection" }.count == 3, "Unexpected extra selection")
            try await verifyAdapters()
            result = "PASS: macOS adapters, native pager rotation, scaled input and accessibility, async isolation, and decoded video PNGs"
        } catch {
            result = "FAIL: \(error.localizedDescription)"
        }

        do {
            let log = try JSONSerialization.data(withJSONObject: events, options: [.prettyPrinted, .sortedKeys])
            try log.write(to: directory.appendingPathComponent("events.json"), options: .atomic)
            try (result + "\n").write(to: directory.appendingPathComponent("result.txt"), atomically: true, encoding: .utf8)
        } catch {
            NSLog("Could not write RN3 verification: %@", error.localizedDescription)
        }
    }

    private func frame(_ expected: Expected, selected: Bool = false) async throws -> NSBitmapImageRep {
        for _ in 0..<100 {
            if let failure = events.first(where: { $0["type"] as? String == "failure" }) {
                throw Failure(detail: "Renderer returned \(failure)")
            }
            if events.contains(where: { matches($0, "documentResolved", expected) && $0["identifier"] as? String == "shared" }),
               let bitmap = runtime.capture(surface: expected.surface, revision: expected.revision),
               hasColor(expected.background, in: bitmap, atX: 0.1, y: 0.9),
               hasDecodedVideo(channel: expected.videoChannel, in: bitmap),
               selected ? hasSelectionBorder(in: bitmap) : actionCenter(expected.action, in: bitmap) != nil {
                try require(events.contains(where: { $0["type"] as? String == "runtimeReady" &&
                    $0["surfaceId"] as? String == expected.surface && $0["sdkVersion"] as? String == "0.0.10" }),
                    "Missing matching SDK handshake")
                try require(events.contains(where: { matches($0, "revisionAccepted", expected) }), "Missing revision acceptance")
                return bitmap
            }
            try await pause()
        }
        if let bitmap = runtime.capture(surface: expected.surface, revision: expected.revision) {
            try save(bitmap, as: "debug-\(expected.revision)")
        }
        throw Failure(detail: "Timed out waiting for \(selected ? "selected" : "initial") snapshot on \(expected.revision)")
    }

    private func interact(_ expected: Expected, frame: NSBitmapImageRep) async throws {
        guard let point = actionCenter(expected.action, in: frame) else {
            throw Failure(detail: "Missing action in \(expected.revision)")
        }
        try require(runtime.click(surface: expected.surface, at: point), "Could not post AppKit mouse events")
        for _ in 0..<50 {
            let action = events.contains { event in
                matches(event, "action", expected) && event["name"] as? String == "inspect" &&
                    (event["data"] as? [String: String])?["value"] == expected.revision
            }
            let selection = events.contains { event in
                matches(event, "previewSelection", expected) && (event["path"] as? String) == "$.views[1] -> shared"
            }
            if action && selection { return }
            try await pause()
        }
        throw Failure(detail: "Missing named action or deepest selection for \(expected.revision)")
    }

    private func matches(_ event: [String: Any], _ type: String, _ expected: Expected) -> Bool {
        event["type"] as? String == type && event["surfaceId"] as? String == expected.surface &&
            event["revision"] as? String == expected.revision
    }

    private func deferredEvents(_ type: String) -> [[String: Any]] {
        events.filter { $0["type"] as? String == type && $0["surfaceId"] as? String == "left" &&
            $0["revision"] as? String == "left-pending" }
    }

    private func waitFor(_ operation: String, predicate: () -> Bool) async throws {
        for _ in 0..<60 {
            if predicate() { return }
            try await pause()
        }
        throw Failure(detail: "Timed out waiting for \(operation)")
    }

    private func verifyAdapters() async throws {
        let revision = "left-features"
        runtime.show(revision: revision, on: "left")
        try await waitFor("adapter layout") { self.runtime.capture(surface: "left", revision: revision) != nil }
        try await pause()
        if let bitmap = runtime.capture(surface: "left", revision: revision) {
            try save(bitmap, as: "adapters-initial")
        }
        try await waitFor("gradient endpoints, SVG progress, and system glyph pixels") {
            guard let frame = self.runtime.capture(surface: "left", revision: revision) else { return false }
            return self.containsColor(0xDD1020, in: frame, tolerance: 32) &&
                self.containsColor(0x193CE2, in: frame, tolerance: 32) &&
                self.containsColor(0x087D5A, in: frame, tolerance: 35) &&
                self.hasSystemGlyphs(in: frame)
        }
        var pageText: String?
        for _ in 0..<30 {
            pageText = await withCheckedContinuation { continuation in
                runtime.readWebText(surface: "left") { continuation.resume(returning: $0) }
            }
            if pageText == "RN3 WebKit fixture" { break }
            try await pause()
        }
        try require(pageText == "RN3 WebKit fixture", "Embedded WebKit page did not load")
        let webImage: NSImage? = await withCheckedContinuation { continuation in
            runtime.captureWeb(surface: "left", revision: revision) { continuation.resume(returning: $0) }
        }
        guard let tiff = webImage?.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff) else {
            throw Failure(detail: "WebKit page did not produce a PNG source")
        }
        try require(hasColor(0xE0F3FF, in: bitmap, atX: 0.75, y: 0.75, tolerance: 8),
                    "WebKit capture did not contain the authored background")
        try save(bitmap, as: "webkit")
        try await clickAdapter("Open detail", showing: 0xE1B633)
        try await waitFor("host-owned route and detail screen") {
            self.events.contains { $0["revision"] as? String == revision && $0["type"] as? String == "documentResolved" &&
                $0["identifier"] as? String == "detail" && $0["kind"] as? String == "route" } &&
                self.runtime.hasAccessible(surface: "left", label: "Back")
        }
        try require(runtime.clickAccessible(surface: "left", label: "Back"), "Could not find stack Back control")
        try await waitFor("stack root after Back") {
            self.runtime.hasAccessible(surface: "left", label: "Open detail") &&
                !self.runtime.hasAccessible(surface: "left", label: "Back")
        }
        try await clickAdapter("Beta tab", showing: 0x63AF47)
        try require(runtime.isAccessibleSelected(surface: "left", label: "Beta tab"), "Tab selection was not exposed to AppKit")
        try await verifyPagerRotation(vertical: false, indicator: "Second page")
        try await waitFor("selected second page indicator") {
            self.runtime.isAccessibleSelected(surface: "left", label: "Second page") &&
                !self.runtime.isAccessibleSelected(surface: "left", label: "First page")
        }
        let composite: NSBitmapImageRep? = await withCheckedContinuation { continuation in
            runtime.captureComposite(surface: "left", revision: revision) { continuation.resume(returning: $0) }
        }
        guard let composite else { throw Failure(detail: "WebKit viewport composition failed") }
        try require(hasColor(0xE0F3FF, in: composite, atX: 0.6, y: 0.75, tolerance: 10),
                    "Composited viewport did not contain the WebKit pixels")
        try save(composite, as: "adapters-interacted")
        events.append(["type": "adaptersVerified", "revision": revision, "surfaceId": "left"])

        let obsolete: NSBitmapImageRep? = await withCheckedContinuation { continuation in
            runtime.captureComposite(surface: "left", revision: revision) { continuation.resume(returning: $0) }
            runtime.show(revision: "left-r2", on: "left")
        }
        try require(obsolete == nil, "Superseded WebKit capture escaped the revision check")
        try require(runtime.capture(surface: "right", revision: "right-r1") != nil,
                    "Sibling capture was disrupted by the superseded WebKit capture")
        events.append(["type": "staleCompositeRejected", "revision": revision, "surfaceId": "left"])

        runtime.show(revision: "left-vertical-pager", on: "left")
        try await waitFor("vertical pager layout") {
            self.runtime.isAccessibleSelected(surface: "left", label: "Top page")
        }
        try await verifyPagerRotation(vertical: true, indicator: "Bottom page")
    }

    private func verifyPagerRotation(vertical: Bool, indicator: String) async throws {
        try require(runtime.clickAccessible(surface: "left", label: indicator), "Could not find \(indicator)")
        var samples: [[String: NSNumber]] = []
        for _ in 0..<90 {
            if let sample = runtime.pagerRotation(surface: "left", vertical: vertical) {
                samples.append(sample)
                if (sample["progress"]?.doubleValue ?? 0) >= 0.999,
                   runtime.isAccessibleSelected(surface: "left", label: indicator) { break }
            }
            try await Task.sleep(for: .milliseconds(8))
        }
        let axis = vertical ? "vertical" : "horizontal"
        let fractional = samples.filter { (0.15...0.85).contains($0["progress"]?.doubleValue ?? 0) }
        events.append(["type": "pagerRotationSamples", "axis": axis,
                       "reduceMotion": NSWorkspace.shared.accessibilityDisplayShouldReduceMotion, "samples": samples])
        try require((samples.last?["progress"]?.doubleValue ?? 0) >= 0.99, "\(axis) pager did not settle")
        if NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
            try require(samples.allSatisfy { ($0["rotation"]?.doubleValue ?? 0) < 0.001 },
                        "\(axis) pager rotated with Reduce Motion enabled")
        } else {
            let distinctAngles = Set(fractional.map { Int(($0["rotation"]?.doubleValue ?? 0) * 1000) })
            try require(distinctAngles.filter { $0 > 10 }.count >= 2,
                        "\(axis) pager had no changing native 3D transforms at fractional offsets: \(samples)")
        }
        try require(runtime.isAccessibleSelected(surface: "left", label: indicator), "\(axis) selection did not update")
        events.append(["type": "pagerRotationVerified", "axis": axis])
    }

    private func clickAdapter(_ label: String, showing color: UInt32) async throws {
        try require(runtime.clickAccessible(surface: "left", label: label), "Could not find adapter control \(label)")
        try await waitFor("adapter control \(label)") {
            guard let frame = self.runtime.capture(surface: "left", revision: "left-features") else { return false }
            return self.containsColor(color, in: frame, tolerance: 24)
        }
    }

    private func containsColor(_ color: UInt32, in frame: NSBitmapImageRep, tolerance: Double = 9) -> Bool {
        for row in 2..<98 {
            if (2..<48).contains(where: { column in
                hasColor(color, in: frame, atX: Double(column) / 50, y: Double(row) / 100, tolerance: tolerance)
            }) { return true }
        }
        return false
    }

    private func hasSystemGlyphs(in frame: NSBitmapImageRep) -> Bool {
        // The 44-point glyph slots begin at x=20 and x=76 in the feature stack.
        [0.104, 0.244].allSatisfy { x in
            (60..<68).contains { row in
                hasColor(0x000000, in: frame, atX: x, y: Double(row) / 100, tolerance: 80)
            }
        }
    }

    private func accessibility(_ expected: Expected) async throws -> Double {
        var info: [String: Any]?
        try await waitFor("accessibility element for \(expected.revision)") {
            info = self.runtime.accessibility(surface: expected.surface, identifier: "inspect")
            return info != nil
        }
        try require(info?["role"] as? String == "AXButton" && info?["label"] as? String == expected.label &&
                    info?["insideSurface"] as? Bool == true, "Unexpected AppKit accessibility element \(info ?? [:])")
        guard let width = info?["width"] as? Double, width > 0, (info?["height"] as? Double ?? 0) > 0 else {
            throw Failure(detail: "AppKit accessibility frame had no area")
        }
        events.append(["type": "accessibilityVerified", "surfaceId": expected.surface,
                       "revision": expected.revision, "element": info ?? [:]])
        return width
    }

    private func checkKeyboardActivation(_ expected: Expected) throws {
        try require(runtime.pressReturn(surface: expected.surface, identifier: "inspect"),
                    "Could not focus or send Return to \(expected.revision)")
    }

    private func require(_ condition: @autoclosure () -> Bool, _ detail: String) throws {
        if !condition() { throw Failure(detail: detail) }
    }

    private func pause() async throws {
        try await Task.sleep(for: .milliseconds(100))
    }

    @discardableResult
    private func save(_ frame: NSBitmapImageRep, as name: String) throws -> Data {
        guard let data = frame.representation(using: .png, properties: [:]) else {
            throw Failure(detail: "Could not encode \(name)")
        }
        try data.write(to: directory.appendingPathComponent(name + ".png"), options: .atomic)
        return data
    }

    private func hasColor(_ rgb: UInt32, in frame: NSBitmapImageRep, atX x: Double, y: Double,
                          tolerance: Double = 3) -> Bool {
        guard let actual = rgbComponents(in: frame, atX: x, y: y) else { return false }
        return zip(actual, [16, 8, 0]).allSatisfy { component, shift in
            abs(component * 255 - Double((rgb >> shift) & 255)) <= tolerance
        }
    }

    private func rgbComponents(in frame: NSBitmapImageRep, atX x: Double, y: Double) -> [Double]? {
        guard let pixel = frame.colorAt(x: Int(x * Double(frame.pixelsWide)),
                                        y: Int(y * Double(frame.pixelsHigh))) else { return nil }
        // AppKit captures in the window's display color space.
        let components = [pixel.redComponent, pixel.greenComponent, pixel.blueComponent, pixel.alphaComponent]
        let tagged = NSColor(colorSpace: frame.colorSpace, components: components, count: components.count)
        guard let color = tagged.usingColorSpace(.sRGB) else { return nil }
        return [color.redComponent, color.greenComponent, color.blueComponent]
    }

    private func hasDecodedVideo(channel: Int, in frame: NSBitmapImageRep) -> Bool {
        // VideoToolbox and display color conversion vary the exact H.264 RGB values.
        (19..<30).filter { row in
            guard let rgb = rgbComponents(in: frame, atX: 0.25, y: Double(row) / 100) else { return false }
            return rgb[channel] > 0.55 && rgb.indices.filter { $0 != channel }.allSatisfy { rgb[channel] - rgb[$0] > 0.35 }
        }.count >= 5
    }

    private func sameStaticPixels(_ before: NSBitmapImageRep, _ after: NSBitmapImageRep) -> Bool {
        let width = before.pixelsWide
        let height = before.pixelsHigh
        guard after.pixelsWide == width, after.pixelsHigh == height else { return false }
        // The solid H.264 clip can still vary by decoded frame. Exclude only its
        // authored rectangle and check its color separately on each capture.
        let video = CGRect(x: 32 / viewport.width * Double(width), y: 161 / viewport.height * Double(height),
                           width: 160 / viewport.width * Double(width), height: 100 / viewport.height * Double(height))
            .insetBy(dx: -2, dy: -2)
        for y in 0..<height {
            for x in 0..<width where !video.contains(CGPoint(x: x, y: y)) {
                if before.colorAt(x: x, y: y) != after.colorAt(x: x, y: y) { return false }
            }
        }
        return true
    }

    private func actionCenter(_ color: UInt32, in frame: NSBitmapImageRep) -> NSPoint? {
        let matchingRows = (1..<100).filter { row in
            hasColor(color, in: frame, atX: 0.28, y: Double(row) / 100)
        }
        guard let first = matchingRows.first, let last = matchingRows.last, last - first >= 3 else { return nil }
        return NSPoint(x: viewport.width * 0.28, y: viewport.height * Double(first + last) / 200)
    }

    private func hasSelectionBorder(in frame: NSBitmapImageRep) -> Bool {
        // At narrow scales the outline can occupy a single raster row.
        let height = Double(frame.pixelsHigh)
        return (Int(height * 0.07)..<Int(height * 0.17)).contains { row in
            let y = Double(row) / height
            return hasColor(0x3478F6, in: frame, atX: 0.23, y: y, tolerance: 24) &&
                hasColor(0x3478F6, in: frame, atX: 0.69, y: y, tolerance: 24)
        }
    }
}

private final class ViewportView: NSView {
    private let surface: NSView

    init(surface: NSView) {
        self.surface = surface
        super.init(frame: .zero)
        addSubview(surface)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError() }

    override func layout() {
        super.layout()
        let scale = min(1, bounds.width / viewport.width, bounds.height / viewport.height)
        guard scale > 0 else { return }
        let size = NSSize(width: viewport.width * scale, height: viewport.height * scale)
        surface.frame = NSRect(x: (bounds.width - size.width) / 2,
                               y: (bounds.height - size.height) / 2,
                               width: size.width, height: size.height)
        surface.bounds = NSRect(origin: .zero, size: viewport)
    }
}
