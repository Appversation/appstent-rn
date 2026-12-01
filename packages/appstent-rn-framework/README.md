# Appstent React Native Framework

React Native rendering framework for Appstent CMS content.

## Installation

The first release targets React 19.1.0 and React Native 0.81.5 on iOS and Android, in bare React Native apps and Expo SDK 54 development builds. These versions are the release validation baseline. Native build and launch verification is required before release.

Install the candidate tarball and its peers directly in the app so CocoaPods and Gradle can autolink the native dependencies. The SDK uses the app’s React Navigation instance for navigation and theme context. Use `@appstent/react-native` in place of the tarball path when the package is available on npm. The app supplies the pinned React and React Native versions.

```sh
npm install /path/to/appstent-react-native-0.0.3.tgz \
  @react-native-async-storage/async-storage@2.1.2 \
  @react-native-vector-icons/material-icons@12.4.0 \
  '@react-navigation/native@^7.1.14' \
  react-native-linear-gradient@2.8.3 react-native-pager-view@6.9.1 \
  react-native-safe-area-context@~5.6.0 react-native-screens@~4.16.0 \
  react-native-sfsymbols@1.2.2 react-native-svg@15.12.1 \
  react-native-video@6.16.1 react-native-webview@13.13.5
```

- For bare iOS, run `bundle exec pod install` from the app’s `ios` directory when the app uses Bundler, or run `pod install`. Rebuild the app in Xcode. For bare Android, rebuild the app with Gradle so it picks up the native modules. [React Native environment setup](https://reactnative.dev/docs/0.81/set-up-your-environment)
- For Expo, install `expo-dev-client` with `npx expo install expo-dev-client`. Build with `npx expo run:ios` or `npx expo run:android`, or use an EAS development build. Rebuild the development client after changing native dependencies. [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/)

## SDK imports

```tsx
import { AppstentView, ViewContent } from '@appstent/react-native';

const content = ViewContent.fromDescriptor({ type: 'text', text: 'Hello' });
const view = <AppstentView viewContent={content} />;
```

### Host-owned documents

An embedded renderer can supply a document resolver for one `AppstentView` subtree and choose which authored platform overrides to apply.

```tsx
const content = ViewContent.fromDescriptor(authoredDocument, 'ios');
const view = <AppstentView viewContent={content} resolveDocument={resolveAuthorizedDocument} />;
```

The resolver receives the identifier and `{ kind, signal }`. Return the original authored descriptor or `null` if the host cannot serve it. This subtree resolves nested includes and navigation destinations through the host, including when the SDK has a global configuration. The SDK bypasses its shared document cache for these reads and aborts obsolete requests. Keep the resolver stable for a revision and replace it when the host's authorization or content scope changes. Omitting the document profile keeps the SDK's runtime-platform default.

## Configuration

Configure the SDK once during app startup with a client-visible Appstent publishable key scoped to the intended environment and documents. Include `readDesignTokens` permission for automatic environment tokens. `contentEnvironment` is optional and defaults to `prod`.

```ts
import { ViewContent } from '@appstent/react-native';

export function configureAppstent(publishableKey: string) {
  ViewContent.configure({ apiKey: publishableKey, contentEnvironment: 'prod' });
}
```

`contentEnvironment` remains a flexible customer string. The SDK normalizes it to lowercase and rejects values that do not match the backend rule:

```text
^[a-z0-9][a-z0-9_-]{0,62}$
```

## Release Preflight

Host apps and CI release jobs can validate the configured content environment before shipping a build. The validation call uses the scoped `__appstent/environment` endpoint with the selected `content-environment` header.

```ts
import { ViewContent } from '@appstent/react-native';

ViewContent.configure({
  apiKey: process.env.APPSTENT_API_KEY,
  contentEnvironment: process.env.APPSTENT_CONTENT_ENVIRONMENT || 'prod',
});

await ViewContent.assertContentEnvironmentIsActive();
```

For tooling that should print a status instead of throwing:

```ts
const result = await ViewContent.validateContentEnvironment();

if (!result.isValid) {
  throw new Error(result.message);
}
```

## Loading documents

After configuring the SDK at startup, call `useViewContent(documentId)` from a host component.

```tsx
import { Button, Text } from 'react-native';
import { AppstentView, useViewContent } from '@appstent/react-native';

function ContentScreen({ documentId }: { documentId: string }) {
  const { viewContent, isLoading, isRefreshing, error, refresh } = useViewContent(documentId);

  return (
    <>
      {isLoading && <Text>Loading content…</Text>}
      {error && <Text>{error.message}</Text>}
      {viewContent && <AppstentView viewContent={viewContent} />}
      {(viewContent || error) && (
        <Button title={isRefreshing ? 'Refreshing…' : error ? 'Retry' : 'Refresh'} onPress={refresh} disabled={isRefreshing} />
      )}
    </>
  );
}
```

The hook renders available cached content while fetching the latest document. It retains the displayed content if refresh fails and exposes the error so the host can offer a retry. When the document ID or SDK configuration changes, the hook loads the new document and scope. Imperatively constructed `ViewContent` instances keep the configuration they started with. They expose `getSnapshot()`, `subscribe()`, and `refresh()` for hosts that manage their own subscriptions.

The persistent cache is scoped by endpoint, content environment, and API credential. The first load after upgrading populates the new cache namespace for each document. Descriptors with `type: 'included'` load the document named by `source` in the enclosing document's scope. A legacy `includedContent` value can supply a document inline.

## Design tokens

`AppstentView` automatically requests `__appstent/design-tokens` with the same API key and content environment as its content. The key needs the `readDesignTokens` scope. Views in the same configuration share the result, and content can render while the request is pending or if tokens are unavailable.

Pass `designTokens` to supply a DTCG document for a view and its descendants. Set `automaticallyLoadDesignTokens: false` in `ViewContent.configure` to disable automatic requests. Hosts that want to fetch the response directly or handle HTTP errors can call `await ViewContent.fetchActiveDesignTokens()` and use its `tokens` field.

## Actions and custom views

Pass `onAction(name, data)` to the root `AppstentView` to receive authored action names and their `tapHandlerData`. A press dispatches the activated descriptor's action first, followed by its authored ancestors. The legacy `tapHandler(data)` callback remains available for hosts that only need the payload.

A `customViewProvider` can render custom descriptors and custom navigation destinations through `customViewFromName(name, context)`. The context supplies the full descriptor through `context.viewContent.descriptor`, the data provider, `performAction`, and the style token resolver. To provide data-backed visibility for a descriptor's `fieldVisibility`, implement `visibilityForFieldName(fieldName)` on the `customDataProvider`.

Within a `navigationView`, standard links use the route as a document ID in the enclosing content scope when an inline destination does not match. A custom link resolves its destination through `customViewName`.

## Runtime Errors

When the backend rejects a content request, `ViewContent` sets `cacheStatus` to `CacheStatus.ERROR` and stores the parsed error on `viewContent.error`. HTTP failures use `ViewContentRequestError`, which includes:

- `status`
- `statusText`
- `body`
- `contentEnvironment`
- `url`

This keeps unknown or inactive environment failures explicit instead of falling back to `prod`.
