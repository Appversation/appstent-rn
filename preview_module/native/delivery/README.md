# Appstent React Native mobile renderer delivery

This private source package carries the Preview entry point, native bridge adapters,
Preview test fixtures, frozen npm dependencies, and the verified SDK tarball. The
`delivery.json` manifest records the renderer and SDK versions, source base commit,
and SHA-256 for each staged file. Pin and verify the checksum of the delivered
archive before extraction in a host.

Run `npm ci --ignore-scripts` in the extracted directory with Node 20.19.4 or
newer. Point the host's React Native autolinking and release bundle build at this
directory. Build the native dependencies and bundle together from the same install.

- **iOS** uses the `native/ios` local CocoaPod and React Native 0.81.5's CocoaPods
  integration. Use the host's Release bundle phase to embed Hermes bytecode and
  Metro assets. Point its bundle phase at this package's `index.js`.
- **Android** uses the React Native Gradle plugin and `native/android` as a source
  directory. Register the Preview bridge with the app's React host. Point the
  plugin's project root and entry file at this package to embed the release
  Hermes bundle and resources in the app.
- The React component is `AppstentPreview`. Host-created roots pass a unique
  `surfaceId` prop and use the native bridge to deliver document revisions.

The RN4 sample consumer is created by `preview_module/native/fixture/prepare.sh`
in the SDK repository. It embeds two Preview surfaces and verifies render and
capture behavior. CocoaPods and Gradle build the actual platform artifacts from
this staged input. This package is intended for internal mobile host integration.
