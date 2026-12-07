# React Native Preview module

This private module registers `AppstentPreview` through `index.js`. The mobile lockfile pins the verified SDK `0.0.7-rc.2` tarball, which contains the RN2 document and presentation hooks. The SDK schema SHA-256 is `59b168a3a50de1ffc52d17c60a86ba70e550433938e3088d33a0194e42ca6962`.

Run from the repository root with Node 20.19.4 or newer. Use the pinned SDK 0.0.7-rc.2 archive. The stage command checks its SHA-256 against the pin. Stage the mobile source package and install its frozen dependencies in a fresh directory.

If the archive is missing, rebuild it from the SDK source in a clean checkout using
`yarn install --frozen-lockfile` and `npm run sdk:pack`. The rebuilt archive must
match the pin before it can be used.

```sh
node preview_module/native/delivery/stage-mobile.cjs \
  dist/sdk/appstent-react-native-0.0.7-rc.2.tgz /tmp/appstent-preview-mobile
cd /tmp/appstent-preview-mobile
npm ci --ignore-scripts
npm run typecheck
npm test
npm run bundle -- --platform ios --out /tmp/appstent-preview-ios.js
npm run bundle -- --platform android --out /tmp/appstent-preview-android.js
```

To hand off the source package, archive a fresh staging directory before
installing dependencies. Name the archive using the renderer version in
`delivery.json` and distribute its SHA-256 alongside it.

```sh
cd /tmp
node /path/to/AppstentRN/preview_module/native/delivery/stage-mobile.cjs \
  /path/to/appstent-react-native-0.0.7-rc.2.tgz appstent-preview-mobile-0.0.7
COPYFILE_DISABLE=1 tar -czf appstent-preview-mobile-0.0.7.tgz appstent-preview-mobile-0.0.7
shasum -a 256 appstent-preview-mobile-0.0.7.tgz > appstent-preview-mobile-0.0.7.tgz.sha256
```

## Bridge draft

`bridge.ts` specifies the first RN2 messages independently of the existing Flutter channel. Mount a `PreviewSurface` with a stable `surfaceId`. Pass `null` to clear it or supply an immutable snapshot with a unique revision, bridge version, native document profile, and original authored JSON. A snapshot may carry design tokens, preview values, per-field visibility, an action allowlist, and positive finite viewport dimensions. Treat omitted design tokens as an empty document. Deliver snapshots in order and assign a new revision when their contents change.

The host supplies authorized document resolution. `resolveDocument` receives the identifier, request kind, surface ID, revision, and request ID. Return original authored JSON or `null` for an unavailable or unauthorized document. The same identifier can resolve differently on two surfaces. Scope caching and authorization in the host. The transport completes canceled requests with `null` and ignores late native replies. The JS host adapter also supports synchronous image and custom-view callbacks for JS consumers.

`runtimeReady` reports the installed SDK version and both supported document profiles. A surface applies its chosen profile to root content, includes, routes, and nested descriptor properties. Native components use the actual runtime platform. `revisionAccepted` confirms root descriptor decoding. `layoutReady` follows a positive React Native layout for that revision. The native wrappers emit `frameReady` for the current revision on each attachment after checking that both the host and React Native root views are visible, laid out, and attached across a frame boundary. Replacing or clearing a revision cancels its pending work. Call `close` during teardown and stop the React Native root through the platform host.

### Revision-local controls

- Set `interactionMode: "livePreview"` in the snapshot to report the deepest hit authored node as `previewSelection` with its surface, revision, and path. Existing Author paths are preserved. Other nodes use descriptor paths such as `$.views[1]`. A remote include or route appends ` -> identifier` to the originating node path. Taps still activate authored actions and navigation. Pass a path or null via native `setSelectedPath` to set or clear the selection outline.
- Call native `invalidateDocument` with a document identifier and the current revision after invalidating any host-side cached value. Pending requests for that identifier are canceled and matching mounted includes and routes reload. The current screen and other documents keep their state.
- Supply `fontFamilies` as an authored-family-to-native-family map on the snapshot. Register custom fonts with the platform before sending their names, such as an iOS PostScript name from a bundled font or an Android alias registered with React Native's font manager. Custom family names apply when the descriptor supplies a positive font size. Unmapped custom families use the default text font. Semantic sizes and text emphasis still apply. Two surfaces may map the same authored name to different fonts.
- Call native `replayMotion` with the active live revision to restart its mounted entrance animations while keeping navigation and other presentation state. `motionReplayed` acknowledges the replay after the presentation updates. Animations continue to respect the system reduced-motion setting.

The native controller methods return whether the addressed revision accepted a command. The JS `PreviewSurface` accepts cumulative `controls` for its current revision through props. Reset those controls when supplying a new revision. The native transport resets them automatically and preserves the latest state across initial snapshot reads and event delivery.

## Native fixture

The iOS adapter is the local `AppstentPreviewBridge` CocoaPod. The Android adapter is `PreviewBridgePackage` and `PreviewSurfaceView`. Register the same package instance with the React host that the views use. Create a React root for `AppstentPreview` with its unique `surfaceId` as an initial prop. Register the native wrapper before delivering snapshots. Use a new revision string for each snapshot on that surface. Both adapters support multiple surfaces sharing one React runtime.

Call `capture(revision:)` on iOS or `capture(revision) { bitmap -> … }` on Android from the main thread with the revision from `frameReady`. Both return an image cropped to the surface's visible bounds. The Android callback runs on main and the caller owns the bitmap. The synchronous Android overload remains available for surfaces without separately composited media. Capture returns no image when the revision or attachment changes, or when a visible registered media source cannot supply a current frame. A layout can report `frameReady` before the decoder or camera supplies its first frame.

The adapters discover authored video inside the mounted React presentation for the revision. iOS reads the bound player's item output and applies the layer's video gravity. Android uses `PixelCopy` for `SurfaceView` and reads the backing bitmap for `TextureView`. Android hosts using the pinned video dependency must supply a `ComponentActivity` when creating the React surface. [Apple video item output](https://developer.apple.com/documentation/avfoundation/avplayeritemvideooutput) · [Android PixelCopy](https://developer.android.com/reference/android/view/PixelCopy)

Register host-owned camera or video after setting each snapshot. On iOS, call `registerMediaLayer(_:revision:frame:)` with the dedicated Preview layer and a provider for the current revision. Use `APPreviewImageFromPixelBuffer` with frames from `AVCaptureVideoDataOutput` and apply the preview's orientation and mirroring to the supplied image. On Android, call `registerMediaView(view, revision) { … }` with its `SurfaceView` or with a `TextureView` that fills a dedicated `FrameLayout`. The callback must attest that the producer presented a frame for that revision. Registration is cleared on snapshot replacement. Register the source again if its producer changes within the revision. Android composition follows the regular view draw order for these sources. Protected media or overlays outside the Preview view require a separate host integration.

From the repository root, prepare the disposable bare React Native consumer with the same archive.

```sh
bash preview_module/native/fixture/prepare.sh \
  dist/sdk/appstent-react-native-0.0.7-rc.2.tgz /tmp/appstent-rn4-fixture
```

From the fixture's iOS directory, run `RCT_USE_RN_DEP=1 RCT_USE_PREBUILT_RNCORE=1 pod install --deployment` with CocoaPods 1.17.0 and build the Release scheme `AppstentRNFramework` for a simulator. From the Android directory, build with `bash gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a`. Both fixture apps use bundle ID `com.appstent.rn2fixture`.

The fixture mounts two React roots in one runtime. It holds the right root off-window after JS layout, waits for its attached frame, replaces the left root's revision while both are attached and its include is pending, then delivers the obsolete reply. It plays distinct H.264 clips through authored video nodes and feeds deterministic camera-preview buffers into native layers. It writes `left-r1-before-update.png`, `right-r1-during-update.png`, `left-r2.png`, and `right-r1.png` to the iOS app's Documents directory or the Android app's external files directory. Export the files with the platform prefix and pass the native `RN2` event log to `native/fixture/verify.py` with `--capture-dir`, `--platform`, `--media`, and `--controls`. The media check uses macOS Vision and Core Graphics to confirm the rendered labels and media pixels. The camera fixture checks native composition with synthetic input. Live camera hardware and production host integration are separate acceptance checks.

For iOS offline verification, sign the fixture with an Apple Development identity
and a profile that includes the test device. Connect by USB and launch the
installed build once with networking available to complete any first-launch
provisioning check. Then turn off the device's networking and cold-launch the same
installation with `--require-offline`. The fixture requires an unsatisfied
default network path before starting React Native. Pass `--offline` to the log
verifier to require that event before runtime readiness.
[Apple provisioning profile updates](https://developer.apple.com/help/account/provisioning-profiles/provisioning-profile-updates/)

Authoring WebSocket delivery is verified in the RN5 and RN6 host phases.
