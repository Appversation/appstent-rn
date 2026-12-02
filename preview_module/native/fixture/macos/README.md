# RN3 macOS authored Preview fixture

This arm64 Release fixture embeds the RN2 Preview shell and SDK 0.0.5 in two AppKit React roots in a SwiftUI window. The roots share one Hermes runtime and fit into two 402 × 874 logical viewports. Each root has its own bridge revision, document, iOS document profile, design tokens, and host-resolved include. The app launches from its embedded Metro bundle.

## Run the fixture

Use an arm64 Mac with Xcode 27, an arm64 Node installation (tested with Node 24.22.3 and npm 11.8.0), and CocoaPods 1.17.0. Run from the fixture directory with CocoaPods and its gems available to the same Ruby on `PATH`. The script uses the RN2 candidate at `dist/sdk/appstent-react-native-0.0.5.tgz` in AppstentRN. Set `APPSTENT_SDK_ARCHIVE` to use another copy of the same archive. The script verifies its SHA-256 before the locked install.

```sh
./script/build_and_run.sh --verify /tmp/rn3-preview-evidence
```

Use a new evidence directory for each run. The verifier writes `result.txt`, bridge `events.json`, and per-surface PNGs. Run without arguments for interactive use, or use `--build-only` to skip launch. The script generates an Xcode workspace and places the ad hoc signed app in `build/DerivedData/Build/Products/Release`.

For a screen-reader session, launch the fixture with `--voiceover 680 650 /tmp/rn3-voiceover-actions.jsonl` after `open -n <app> --args`. Use a separate log for the 550 × 515 session. This mode sizes the window and records authored actions while leaving both starting documents in place. Reopen the app from the Dock if macOS restores it with no window.

### Trackpad check

Launch with `open -n <app> --args --trackpad horizontal /tmp/rn3-horizontal.jsonl` or use `vertical` and a separate evidence file. With the pointer inside the authored pager on the left, use two fingers to scroll along its axis. Check that a short drag returns to the starting page, a longer drag or flick settles on the adjacent page, and a reverse gesture returns to the first page. Check that the indicator and page content agree. The log records the release offset in pages and whether the final position reached the target.

Synthetic precise scroll streams with momentum settled on pages 0, 1, and 0 on both axes. The short gestures stopped at 0.44 pages horizontally and 0.29 pages vertically before snapping back to 0. The test Mac had no physical trackpad available.

### Developer ID distribution

The Appstent Apple Developer team uses ID `33VFWX82LD`. Install a **Developer ID Application** identity for that team, including its private key. The Account Holder can create one in Xcode or the developer portal if the team needs a new identity. In Terminal, run `xcrun notarytool store-credentials Appstent-RN3` and enter the credentials at the interactive prompt. Use an app-specific password or an authorized App Store Connect API key. [Apple Developer ID setup](https://developer.apple.com/help/account/certificates/create-developer-id-certificates) · [Apple notarization guide](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution/)

```sh
./script/test_distribution.sh --check
./script/build_and_run.sh --build-only
./script/test_distribution.sh /tmp/rn3-distribution
```

The distribution script signs the fixture and embedded Hermes framework with hardened runtime and secure timestamps, submits a ZIP to Apple, saves the notarization response and log, staples the app, and packages it again. It then extracts the final ZIP and validates its signature, ticket, and Gatekeeper assessment. Use `RN3_NOTARY_PROFILE` for a differently named Keychain profile and `RN3_DEVELOPER_ID` with an identity SHA-1 when multiple identities match. For a first-launch Gatekeeper test, download the final ZIP on a clean Mac, extract it with Archive Utility, and open the app from Finder.

The fixture uses the legacy bridge and builds React Native macOS from source. The Podfile links Async Storage, Safe Area Context, SVG, and WebView. The build generates the RN2 solid-color H.264 clips and bundles the pinned Material Icons font and glyph map. Fixture-local build patches address fmt constant evaluation, SVG's legacy AppKit image callback, and WebView's macOS layout hook. Hermes uses the prebuilt framework from React Native 0.81.5. [fmt compatibility issue](https://github.com/fmtlib/fmt/issues/4740)

Metro maps the mobile-only imports to fixture adapters. Stack and tabs use React Navigation routers with desktop controls. Paging uses the macOS React Native scroll view. AppKit sends fractional scroll offsets directly into the SDK's native Animated graph, which applies the authored 3D rotation. Indicator presses animate the clip on the AppKit run loop. With Reduce Motion enabled the indicator changes pages immediately. Gradients use Core Animation. The image loader resolves SF Symbols and falls back to the bundled Material Icons font. AVFoundation playback draws decoded frames into an AppKit view so viewport capture includes video pixels. The SDK archive stays checksum-pinned.

## Verification

- Xcode 27.0 (27A266a) built the arm64 Release app on macOS 27.3. Strict code-signature verification passed for the ad hoc app and its embedded Hermes framework.
- Both RN2 surfaces negotiated bridge version 1 and SDK 0.0.5, laid out at 402 × 874, applied the authored iOS titles, and resolved the same include ID to distinct content. The verifier compares actual AppKit pixels against each document's background token, include color, and selected outline using the capture's display profile.
- AppKit mouse clicks, Return-key activation, and scaled AX button labels, roles, and bounds are checked at two reduced window sizes. The click returns the exact `$.views[1] -> shared` path and the host verifies the resulting selection outline in the PNG.
- The fixture invalidates a delayed include while it is pending and then supersedes the replacement with a new revision. It checks both native cancellation causes, drops both late replies, and resolves the updated include. Capture rejects pending and obsolete revisions. The right surface stays capturable and its pixels outside the video rectangle match before and after the left update.
- The verifier checks red, blue, and green decoded H.264 frames by surface and revision, authored gradient and SVG pixels, two system glyphs, embedded WebKit content, and navigation, tabs, and page controls. It saves a WebKit PNG and blends the WebKit surface into the AppKit viewport PNG. The revision check discards an in-flight composite when the host switches documents.
- Authored horizontal and vertical `3DRotate` documents produced changing native Core Animation transforms at fractional scroll offsets and selected the indicator at the final page. The AppKit accessibility tree exposed the active page and omitted the offscreen page.
- VoiceOver traversed both starting documents in order at 680 × 650 and 550 × 515. Its captions identified the Inspect left and Inspect right buttons, and activating each through VoiceOver emitted the action for the matching surface and revision.
- The Release app and embedded Hermes framework were signed with Apple Development and hardened runtime. Strict signature verification and the full fixture verifier passed on the app extracted from the ZIP. Distribution assessment rejected this copy. The keychain had no valid distribution identity and the bundle had no stapled notarization ticket.

## Runtime and SDK pins

- React Native macOS 0.81.2 declares React Native 0.81.5 and React `^19.1.4`. The frozen SDK 0.0.5 archive declares React `19.1.0`. This private fixture installs the exact archive with npm's peer enforcement disabled locally and validates a single React 19.1.4 resolution from the SDK, React Native macOS, and shared shell. The entry point also checks the running React version, macOS platform, and Hermes. A distribution candidate needs compatible published peer metadata. [React Native macOS 0.81.2 release](https://github.com/microsoft/react-native-macos/releases/tag/v0.81.2)
- SDK 0.0.5 has tarball SHA-256 `77c8b0dc050f2d1b9bd338303ceb48b5a71d954655d440db4dd1f0130c55fb25` and schema SHA-256 `59b168a3a50de1ffc52d17c60a86ba70e550433938e3088d33a0194e42ca6962`. The mobile Preview module also pins this archive.

## Consume the RN4 framework candidate

Verify the checksum of `appstent-preview-macos-0.0.1.zip` before extracting it
with `ditto -x -k`. The extracted directory contains both framework bundles and
`delivery.json` with the SDK, React Native macOS, Hermes and lockfile pins.
Point AppstentAuthor's `APPSTENT_RN_FRAMEWORK_DIR` at that directory and set
`APPSTENT_REQUIRE_RN_PREVIEW=YES`. Its existing embed phase signs both
frameworks with the host identity. The renderer is arm64, matching the current
AppstentAuthor Release target.

## SDK dependency inventory

This inventory is based on the mobile Preview module's pinned packages.

| Dependency | Authored behavior | macOS evidence | Remaining coverage |
| --- | --- | --- | --- |
| Async Storage 2.1.2 | Content cache | Builds in the fixture. | Storage-backed SDK cache |
| Material Icons 12.4.0 | Named system image fallback | Bundled and registered. The `directions-car` fallback rendered through the image loader. | Wider glyph and tint checks |
| Linear Gradient 2.8.3 | Authored gradients | Core Animation adapter rendered both ends of a horizontal gradient. | Vertical and diagonal stops and clipping |
| Pager View 6.9.1 | Swipeable pages and page selection | The adapter drove horizontal and vertical 3D rotation from native scroll progress and exposed native selected state. | Physical trackpad snap |
| Safe Area Context 5.6.2 | Shell insets and navigation layout | Explicit pod integration passed in both embedded roots. | Insets in more complex layouts |
| Screens 4.16.0 and React Navigation | Authored native stack, tabs and back behavior | Desktop React Navigation adapters exercised a scoped route, Back, and a tab change. | Nested stacks and focus handoff |
| SF Symbols 1.2.2 | Named Apple system images | AppKit loader rendered `star.fill` from the original authored identifier. | Broader symbol and tint checks |
| SVG 15.12.1 | SVG rendering and progress graphics | macOS pod and legacy AppKit image callback built. Authored circular progress was captured. | Richer SVG usage and external resources |
| Video 6.16.1 | Authored video and snapshot composition | AVFoundation adapter decoded three bundled H.264 clips into revision-matched viewport snapshots. | Remote playback, other formats, and playback control parity |
| WebView 13.13.5 | Authored web content | Desktop layout adapter rendered authored HTML and captured its pixels at a reduced scale. | Remote content and focus behavior |

The fixture covers local includes and routes, invalidation, revision supersession, and AppKit capture. AppstentAuthor still needs host resource and media coverage, broader focus traversal, app sandboxing, and a distribution-signed build.
