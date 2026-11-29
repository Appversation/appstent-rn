# AppstentRN SDK parity review

Reviewed November 28, 2026 against ViewContent contract `1.0.0`, AppstentUI `441d35a`, AppstentCompose `v1.10.4`, and AppstentFlutter `0.1.4` (`a5c4804`). The RN baseline was `c5106da` plus the workspace changes preserved alongside this review.

RN dispatches 20 of 21 schema view types. SwiftUI, Compose, and Flutter each dispatch 21. Actual RN rendering coverage is lower because several dispatched views drop schema-valid children, return an empty result, or throw. The schema declares AppstentUI and AppstentCompose support for the native targets. Flutter and RN have no separate support declarations.

## Implementation handoff

Each section can be assigned in a separate agent conversation. Start with the package and descriptor foundations. The loading work can proceed in parallel with the descriptor work if the agents agree on the request and include-resolution interfaces. Land renderer work against those foundations. Paths below are relative to this repository unless they name a sibling checkout.

### 1. SDK entry point and type checking

**Finding.** The private workspace package points `main` at an app registration script. The SDK exports live in `src/index.ts` and the example uses deep imports. The package type check reported eight errors involving the demo’s NewAppScreen import, gradient unit points, RN grid styles, navigation types, the timer type, and the UUID implementation.

**Acceptance.** A host can import `ViewContent` and `AppstentView` from the package root without registering the sample app. The example exercises those imports. Package type checking and Jest pass. Coordinate gradient, grid, and navigation fixes with the owners of those renderers if their changes land separately. Keep publication a separate decision.

[package manifest](../packages/appstent-rn-framework/package.json), [app entry point](../packages/appstent-rn-framework/index.js), [SDK exports](../packages/appstent-rn-framework/src/index.ts), [example](../example/App.js).

### 2. Descriptor decoding and recursive rendering

**Finding.** `AppstentView` rejects anything without `isLoaded`. Stacks wrap inline descriptors, while lists, grids, tabs, menus, navigation and disclosure groups pass raw JSON to the same renderer. Property lookup always prefers `ios:*`. The descriptor model also lacks versioned validation and stable `nodeId` handling.

**Acceptance.** Use one recursive path for root and nested JSON. Verify list sections, grid cells, tab content and icons, disclosure labels and content, menu items, toolbar views, and navigation triggers. Resolve platform overrides for the active iOS or Android target, including nested descriptors and base fallback. Honor canonical keys and documented legacy aliases. Preserve custom payload fields and stable `nodeId` values. Keep permissive legacy decoding and add explicit diagnostics for invalid versioned descriptors. Use `schema-parity` and `schema-evolution` fixtures.

[render entry](../packages/appstent-rn-framework/src/components/AppstentView.tsx), [model and property lookup](../packages/appstent-rn-framework/src/ViewContent.ts), [list](../packages/appstent-rn-framework/src/components/views/ListContentView.tsx), [stack](../packages/appstent-rn-framework/src/components/views/StackContentView.tsx).

### 3. Loading lifecycle, environment isolation, and includes

**Finding.** Scoped preflight, typed HTTP errors, and persistent storage exist. The example polls mutable load state and stops at the first loaded value, which can be stale cached content. A request started in one environment can write its response into another environment’s cache after reconfiguration. The include renderer only reads `includedContent`, so the schema’s `source` never loads.

**Acceptance.** Capture request configuration before asynchronous work. Verify that switching environments during a request cannot cross-write cache data or mislabel errors, and cover isolation when the base path or account changes. Provide a reactive host path for loading, cached content, refresh, and failure. Resolve includes by `source` with the same loading context. Merge wrapper overrides while preserving the resolved type and source and keeping the include document ID out of the resolved view’s source. Exercise `included-overrides` and an environment-switch regression.

[SDK loading](../packages/appstent-rn-framework/src/ViewContent.ts), [storage](../packages/appstent-rn-framework/src/cache/ViewContentCache.ts), [include renderer](../packages/appstent-rn-framework/src/components/views/IncludedView.tsx), [example polling](../example/App.js).

### 4. Media, text, gradient, and progress

**Finding.** Video and web renderers read `url` instead of the schema’s `source`. Video flag spellings also differ. Images treat every source as a URI, ignore schema `scalingMode`, and read dimensions without applying them. Text supports a small subset of the typography and dynamic text contract. Nonempty gradients call a missing unit-point helper. The dispatcher has no `progressView` case.

**Acceptance.** Render schema-authored media with canonical source and playback flags, applicable local and system image sources, and schema scaling. Preserve useful legacy aliases and test canonical precedence. Implement gradient unit points and the progress styles, labels, and values exercised by the other SDKs. Match schema text alignment, typography, Markdown, and dynamic text behavior. Use `media-flags`, `text-alignment`, `image-unframed-fit`, and `image-bounded-fit-fill`, with focused gradient and progress cases.

[view dispatch](../packages/appstent-rn-framework/src/components/AppstentView.tsx), [media and leaf renderers](../packages/appstent-rn-framework/src/components/views), [format utilities](../packages/appstent-rn-framework/src/utils/ContentFormatUtil.ts).

### 5. Layout, modifiers, and design tokens

**Finding.** A shared `flex: 1` wrapper stands in for the schema’s intrinsic sizing and modifier pipeline. Stack spacing and arrangement are ignored, the Z stack uses ordinary flow, and count-based grids use CSS grid keys that RN rejects. Shared frames, relative sizing, fill, paint order, overlays, and token resolution are missing.

**Acceptance.** Match intrinsic stack sizing, bounded scrolling containers, grid track behavior, list viewport and styles, and Z-stack layering. Apply shared style modifiers in contract order, including frames before backgrounds, with consistent design token resolution and fallback. Use `stack-spacing`, `relative-sizing`, `fill-modifier-sizing`, `frame-background-order`, the stack and grid fixtures, and the list fixtures. Compare measured bounds where layout behavior is the assertion.

[view wrapper](../packages/appstent-rn-framework/src/components/AppstentView.tsx), [stack](../packages/appstent-rn-framework/src/components/views/StackContentView.tsx), [grid](../packages/appstent-rn-framework/src/components/views/GridContentView.tsx), [list](../packages/appstent-rn-framework/src/components/views/ListContentView.tsx).

**RN verification.** The 12 shared layout fixtures passed on the iOS 27.0 simulator and the Android 13 emulator in Expo Go SDK 54. Native layout events confirmed a 280 × 72 framed background, 16-point stack gaps, 154-point vertical grid tracks, 84-point horizontal grid tracks, 72/116/96-point mixed tracks, and a 320 × 240 list viewport, within native pixel rounding. Unframed viewports now receive the stack's finite size, which corrected zero-width lists on Android. Supplemental captures verified circle clipping with a separate corner radius and overlay. Real swipes changed the visible rows in the list, horizontal grid, and vertical stack on both platforms. These runs covered native React Native layout and paint. They did not exercise standalone SDK linking or compare blur and shadow rendering across OS versions.

### 6. Actions, accessibility, navigation, and motion

**Finding.** The root callback receives the action payload without the handler name and is lost at nested render boundaries. Shared enabled state, accessibility fields, and data-backed visibility are unwired. Custom navigation reads `customView` where the schema expects `customViewName`. The tab autorotation timer updates local state without selecting a route. Entrance motion is absent.

**Acceptance.** Dispatch named actions with payloads through nested renderers and native controls, with one invocation per authored action and consistent enabled state. Implement accessibility roles, labels, hints, identifiers, and decorative semantics. Pass data, action, and styling context to custom renderers. Cover standard and custom routes, page selection and autorotation, and eligible entrance motion with reduced-motion handling. Use `tap-propagation`, `actions-accessibility`, `navigation`, `tabs`, `built-in-motion`, and `entrance-motion-options`.

[root actions and visibility](../packages/appstent-rn-framework/src/components/AppstentView.tsx), [navigation link](../packages/appstent-rn-framework/src/components/views/NavigationLinkContentView.tsx), [tabs](../packages/appstent-rn-framework/src/components/views/TabBarContentView.tsx), [provider interfaces](../packages/appstent-rn-framework/src/providers).

**RN verification.** Package type checking and 69 Jest tests passed, using unmodified copies of all six shared fixtures. Expo Go SDK 54 on the iOS 27.0 simulator and Android 13 emulator confirmed child-first action dispatch, menu selection, disclosure, custom card activation, toolbar actions, standard and custom navigation, horizontal swipes, and autorotation from the second page to the first. A native vertical swipe also changed the selected page on Android. Both motion fixtures and their included content rendered on both platforms. Jest checked motion timing, directions, easing, and reduced-motion behavior. Native runs used local route data and platform accessibility trees. The link test used a mocked OS URL handler.

## Contract and verification

- The canonical schema is in the AppstentAuthor checkout at `Shared/ViewContent.schema.json`. Its SwiftUI and Flutter copies are byte-identical. Reuse `Audits/fixtures/manifest.json`, the corresponding fixtures, and `Audits/conformance/RELEASE_MATRIX.md`. The matrix distinguishes shared behavior from permitted platform differences.
- The Authoring validator passed all 25 fixtures. RN Jest passed five tests across environment validation and inline descriptor construction. These tests do not exercise renderer output.
- Targeted JavaScript probes reproduced blank raw children, source-only web, video and included content, missing progress dispatch, the gradient exception, and an environment-switch cache write. The probes used mocked native components. Device and simulator parity remains unverified.
- Run the shared fixture suite on RN iOS and Android before advertising RN capabilities in Authoring. Record runtime, interaction, and layout evidence against the fixture manifest.
