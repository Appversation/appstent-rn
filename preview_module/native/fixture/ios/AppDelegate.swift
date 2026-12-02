import AppstentPreviewBridge
import AVFoundation
import Network
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider
import UIKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    private let delegate = PreviewReactDelegate()
    private var factory: RCTReactNativeFactory?
    private var left: APPreviewSurface!
    private var right: APPreviewSurface!
    private var rightLayout = false
    private var frames = Set<String>()
    private var updated = false
    private var reattachingRight = false
    private var completed = false
    private var checkingControls = false
    private var controlChecks = Set<String>()
    private var media: [String: FixtureCamera] = [:]
    private var pendingLeft: APPreviewDocumentReply?
    private var offlineMonitor: NWPathMonitor?

    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let configuration = UISceneConfiguration(name: nil, sessionRole: session.role)
        configuration.delegateClass = FixtureSceneDelegate.self
        return configuration
    }

    func start(window: UIWindow) {
        guard ProcessInfo.processInfo.arguments.contains("--require-offline") else {
            startPreview(window: window)
            return
        }
        let monitor = NWPathMonitor()
        offlineMonitor = monitor
        monitor.pathUpdateHandler = { [weak self] path in
            guard let self, let monitor = self.offlineMonitor else { return }
            monitor.cancel()
            self.offlineMonitor = nil
            guard path.status == .unsatisfied else {
                NSLog("RN2 FAIL expected an unsatisfied network path at launch")
                return
            }
            NSLog("RN2 offline path unsatisfied")
            self.startPreview(window: window)
        }
        monitor.start(queue: .main)
    }

    private func startPreview(window: UIWindow) {
        delegate.dependencyProvider = RCTAppDependencyProvider()
        let factory = RCTReactNativeFactory(delegate: delegate)
        self.factory = factory
        let controller = UIViewController()
        controller.view.backgroundColor = .white
        window.rootViewController = controller
        self.window = window
        window.makeKeyAndVisible()

        left = surface("left", factory: factory)
        right = surface("right", factory: factory)
        let height: CGFloat = 155
        left.frame = CGRect(x: 16, y: 105, width: window.bounds.width - 32, height: height)
        right.frame = left.frame.offsetBy(dx: 0, dy: height + 14)
        controller.view.addSubview(left)
        right.layoutIfNeeded()
        installRevision(left, "left", "r1", "ios")
        installRevision(right, "right", "r1", "android")
        DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in
            if self?.completed != true { NSLog("RN2 FAIL timeout") }
        }
    }

    private func surface(_ id: String, factory: RCTReactNativeFactory) -> APPreviewSurface {
        let root = factory.rootViewFactory.view(withModuleName: "AppstentPreview", initialProperties: ["surfaceId": id])
        let view = APPreviewSurface(surfaceID: id, contentView: root, resolver: { [weak self] request, reply in
            self?.resolve(id, request: request, reply: reply)
        }, event: { [weak self] event in self?.event(id, event) })
        view.backgroundColor = id == "left" ? UIColor(red: 0.91, green: 0.96, blue: 1, alpha: 1)
            : UIColor(red: 0.90, green: 0.98, blue: 0.93, alpha: 1)
        return view
    }

    private func installRevision(_ view: APPreviewSurface, _ id: String, _ revision: String, _ profile: String) {
        media[id]?.removeFromSuperview()
        let clip = "\(id)_\(revision)"
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(clip + ".mp4")
        try! NSDataAsset(name: clip)!.data.write(to: url, options: .atomic)
        view.setSnapshot(snapshot(id, revision, profile, url: url))
        let next = FixtureCamera(clip: clip)
        next.frame.origin.x = view.bounds.width - 64
        view.addSubview(next)
        media[id] = next
        guard view.registerMediaLayer(next.camera, revision: revision, frame: { [weak next] in next?.provideFrame == true ? next?.cameraFrame : nil })
        else { NSLog("RN2 FAIL current media registration"); return }
        if revision == "r2", view.registerMediaLayer(next.camera, revision: "r1", frame: { nil }) {
            NSLog("RN2 FAIL obsolete media registration")
        }
        if let sibling = media[id == "left" ? "right" : "left"],
           view.registerMediaLayer(sibling.camera, revision: revision, frame: { nil }) {
            NSLog("RN2 FAIL cross-surface media registration")
        }
    }

    private func resolve(_ id: String, request: [AnyHashable: Any], reply: @escaping APPreviewDocumentReply) {
        let revision = request["revision"] as? String ?? ""
        let identifier = request["identifier"] as? String ?? ""
        if checkingControls && id == "left" && revision == "r2" && identifier == "shared" {
            NSLog("RN2 invalidation requested left:r2")
            reply(["type": "text", "text": "Invalidated left include"])
            completeControl("invalidate")
            return
        }
        NSLog("RN2 request %@ %@ %@", id, revision, identifier)
        guard identifier == "shared" else { reply(nil); return }
        if id == "left", revision == "r1", !updated {
            pendingLeft = reply
            updateWhenBothAttached()
        } else {
            reply(["type": "text", "text": "Incorrect profile", "ios:text": "\(id) \(revision) iOS include",
                   "android:text": "\(id) \(revision) Android include", "fontSize": 24])
        }
    }

    private func event(_ id: String, _ event: [AnyHashable: Any]) {
        let type = event["type"] as? String ?? ""
        let revision = event["revision"] as? String ?? ""
        let surface = id == "left" ? left : right
        let attached = surface?.window != nil
        NSLog("RN2 %@ %@:%@ attached=%@", type, id, revision, attached ? "true" : "false")
        if type == "motionReplayed" {
            guard id == "left", revision == "r2", event["replay"] as? Int == 1 else {
                NSLog("RN2 FAIL replay scope"); return
            }
            completeControl("replay")
        }
        if id == "right", type == "layoutReady", !rightLayout {
            rightLayout = true
            guard !attached else { NSLog("RN2 FAIL right layout was not detached"); return }
            expectRejected(right, "r1", "initial-detached")
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
                guard let self, !frames.contains("right:r1") else { NSLog("RN2 FAIL premature frame"); return }
                window?.rootViewController?.view.addSubview(right)
                NSLog("RN2 attached right")
                expectRejected(right, "r1", "initial-before-frame")
            }
        }
        if type == "frameReady" {
            if id == "right", revision == "r1", reattachingRight {
                reattachingRight = false
                DispatchQueue.main.async { [weak self] in self?.confirmReattachedCapture() }
                return
            }
            if !attached || !frames.insert("\(id):\(revision)").inserted { NSLog("RN2 FAIL misplaced frame") }
            updateWhenBothAttached()
            if id == "left", revision == "r2" { finish() }
        }
    }

    private func updateWhenBothAttached() {
        guard !updated, pendingLeft != nil, frames.contains("right:r1"), frames.contains("left:r1") else { return }
        updated = true
        captureBeforeUpdate(remainingAttempts: 40)
    }

    private func captureBeforeUpdate(remainingAttempts: Int) {
        guard remainingAttempts > 0 else { NSLog("RN2 FAIL initial media never became ready"); return }
        guard hasReadyVideo(in: left.layer, clip: "left_r1"),
              hasReadyVideo(in: right.layer, clip: "right_r1"),
              left.capture(revision: "r1") != nil, right.capture(revision: "r1") != nil else {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [weak self] in
                self?.captureBeforeUpdate(remainingAttempts: remainingAttempts - 1)
            }
            return
        }
        media["left"]?.provideFrame = false
        expectRejected(left, "r1", "media-frame-unavailable")
        media["left"]?.provideFrame = true
        guard save(left, "r1", "left-r1-before-update.png") else { return }
        NSLog("RN2 capture accepted left-before-update")
        installRevision(left, "left", "r2", "ios")
        expectRejected(left, "r1", "superseded-left")
        expectRejected(left, "r2", "left-before-frame")
        guard save(right, "r1", "right-r1-during-update.png") else { return }
        NSLog("RN2 capture accepted right-during-update")
    }

    private func finish() {
        guard let reply = pendingLeft else { NSLog("RN2 FAIL missing late reply"); return }
        pendingLeft = nil
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { [weak self] in
            reply(["type": "text", "text": "OBSOLETE LEFT"])
            NSLog("RN2 late reply left:r1")
            self?.captureFinalRevisions(remainingAttempts: 40)
        }
    }

    private func expectRejected(_ view: APPreviewSurface, _ revision: String, _ scenario: String) {
        NSLog(view.capture(revision: revision) == nil ? "RN2 capture rejected %@" : "RN2 FAIL capture accepted %@",
             scenario)
    }

    private func captureFinalRevisions(remainingAttempts: Int) {
        guard remainingAttempts > 0 else { NSLog("RN2 FAIL updated media never became ready"); return }
        guard hasReadyVideo(in: left.layer, clip: "left_r2"),
              let leftImage = left.capture(revision: "r2"), let rightImage = right.capture(revision: "r1") else {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { [weak self] in
                self?.captureFinalRevisions(remainingAttempts: remainingAttempts - 1)
            }
            return
        }
        expectRejected(left, "r1", "left-after-late-reply")
        expectRejected(right, "r2", "wrong-surface-revision")
        guard save(leftImage, "left-r2.png"), save(rightImage, "right-r1.png") else { return }
        guard let parent = right.superview else { NSLog("RN2 FAIL missing right parent"); return }
        right.removeFromSuperview()
        expectRejected(right, "r1", "detached-after-frame")
        reattachingRight = true
        parent.addSubview(right)
        expectRejected(right, "r1", "reattached-before-frame")
    }

    private func hasReadyVideo(in layer: CALayer, clip: String) -> Bool {
        if let player = layer as? AVPlayerLayer, player.isReadyForDisplay,
           let asset = player.player?.currentItem?.asset as? AVURLAsset {
            return asset.url.lastPathComponent == clip + ".mp4"
        }
        return layer.sublayers?.contains { hasReadyVideo(in: $0, clip: clip) } ?? false
    }

    private func confirmReattachedCapture() {
        guard right.capture(revision: "r1") != nil else { NSLog("RN2 FAIL reattached capture"); return }
        NSLog("RN2 capture accepted reattached-right")
        checkingControls = true
        guard left.setSelectedPath("$.views[0]", revision: "r2"),
              !left.setSelectedPath("$.views[0]", revision: "r1"),
              !right.setSelectedPath("$.views[0]", revision: "r1"),
              !left.invalidateDocument("shared", revision: "r1"),
              left.invalidateDocument("shared", revision: "r2"),
              !right.replayMotion(revision: "r1"), left.replayMotion(revision: "r2") else {
            NSLog("RN2 FAIL native revision controls"); return
        }
    }

    private func completeControl(_ control: String) {
        controlChecks.insert(control)
        if controlChecks == ["invalidate", "replay"] {
            completed = true
            NSLog("RN2 PASS native revision controls")
            NSLog("RN2 PASS native snapshots and revision sequence")
        }
    }

    private func save(_ view: APPreviewSurface, _ revision: String, _ name: String) -> Bool {
        guard let image = view.capture(revision: revision) else { NSLog("RN2 FAIL missing capture %@", name); return false }
        return save(image, name)
    }

    private func save(_ image: UIImage, _ name: String) -> Bool {
        guard let data = image.pngData(), let cgImage = image.cgImage else {
            NSLog("RN2 FAIL invalid capture %@", name)
            return false
        }
        let directory = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        do {
            try data.write(to: directory.appendingPathComponent(name), options: .atomic)
            NSLog("RN2 capture saved %@ %dx%d", name, cgImage.width, cgImage.height)
            return true
        } catch {
            NSLog("RN2 FAIL capture write %@", name)
            return false
        }
    }

    private func snapshot(_ id: String, _ revision: String, _ profile: String, url: URL) -> [String: Any] {
        ["bridgeVersion": 1, "revision": revision, "profile": profile,
         "interactionMode": id == "left" ? "livePreview" : "sample",
         "fontFamilies": ["Fixture": id == "left" ? "CourierNewPSMT" : "Georgia"],
         "document": [
            "type": "vStack", "spacing": 12, "views": [
                ["type": "text", "text": "\(id) \(revision) root", "fontSize": 28, "font": "Fixture",
                 "motion": ["preset": "fadeIn", "durationMs": 100]],
                ["type": "included", "source": "shared"],
                ["type": "video", "source": url.absoluteString, "autoplay": true, "autoLoop": true,
                 "isMuted": true, "width": 52, "height": 52]
            ]
        ]]
    }
}

private final class FixtureSceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene, let app = UIApplication.shared.delegate as? AppDelegate else { return }
        let window = UIWindow(windowScene: scene)
        self.window = window
        app.start(window: window)
    }
}

private class PreviewReactDelegate: RCTDefaultReactNativeFactoryDelegate {
    override func sourceURL(for bridge: RCTBridge) -> URL? { bundleURL() }
    override func bundleURL() -> URL? { Bundle.main.url(forResource: "main", withExtension: "jsbundle") }
}

private final class FixtureCamera: UIView {
    let camera = AVSampleBufferDisplayLayer()
    var provideFrame = true
    private(set) var cameraFrame: UIImage?

    init(clip: String) {
        super.init(frame: CGRect(x: 0, y: 90, width: 52, height: 52))
        camera.frame = bounds
        camera.contentsGravity = .resizeAspect
        layer.addSublayer(camera)
        let cameraColors: [String: UInt32] = ["left_r1": 0xfff09020, "left_r2": 0xff20c0c0, "right_r1": 0xffc020c0]
        showCameraSample(cameraColors[clip]!)
    }

    required init?(coder: NSCoder) { fatalError("Fixture is programmatic") }

    private func showCameraSample(_ color: UInt32) {
        var buffer: CVPixelBuffer?
        let side = 32
        precondition(CVPixelBufferCreate(nil, side, side, kCVPixelFormatType_32BGRA,
                                        [kCVPixelBufferIOSurfacePropertiesKey: [:]] as CFDictionary, &buffer) == kCVReturnSuccess)
        let pixels = buffer!
        CVPixelBufferLockBaseAddress(pixels, [])
        let base = CVPixelBufferGetBaseAddress(pixels)!
        let stride = CVPixelBufferGetBytesPerRow(pixels)
        for y in 0..<side {
            base.advanced(by: y * stride).assumingMemoryBound(to: UInt32.self).update(repeating: color, count: side)
        }
        CVPixelBufferUnlockBaseAddress(pixels, [])
        var format: CMVideoFormatDescription?
        CMVideoFormatDescriptionCreateForImageBuffer(allocator: nil, imageBuffer: pixels, formatDescriptionOut: &format)
        var timing = CMSampleTimingInfo(duration: .invalid, presentationTimeStamp: .zero, decodeTimeStamp: .invalid)
        var sample: CMSampleBuffer?
        CMSampleBufferCreateReadyWithImageBuffer(allocator: nil, imageBuffer: pixels, formatDescription: format!,
                                                 sampleTiming: &timing, sampleBufferOut: &sample)
        let attachments = CMSampleBufferGetSampleAttachmentsArray(sample!, createIfNecessary: true)!
        let attachment = unsafeBitCast(CFArrayGetValueAtIndex(attachments, 0), to: CFMutableDictionary.self)
        CFDictionarySetValue(attachment, Unmanaged.passUnretained(kCMSampleAttachmentKey_DisplayImmediately).toOpaque(),
                             Unmanaged.passUnretained(kCFBooleanTrue).toOpaque())
        camera.enqueue(sample!)
        cameraFrame = CMSampleBufferGetImageBuffer(sample!).flatMap(APPreviewImageFromPixelBuffer)
    }
}
