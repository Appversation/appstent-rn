# Appstent React Native Framework

React Native rendering framework for Appstent CMS content.

## SDK imports

```tsx
import { AppstentView, ViewContent } from 'appstent-rn-framework';

const content = ViewContent.fromDescriptor({ type: 'text', text: 'Hello' });
const view = <AppstentView viewContent={content} />;
```

## Configuration

Configure the SDK once during app startup. `contentEnvironment` is optional and defaults to `prod`.

```ts
import { ViewContent } from 'appstent-rn-framework';

ViewContent.configure({
  apiKey: process.env.APPSTENT_API_KEY,
  contentEnvironment: process.env.APPSTENT_CONTENT_ENVIRONMENT || 'prod',
});
```

`contentEnvironment` remains a flexible customer string. The SDK normalizes it to lowercase and rejects values that do not match the backend rule:

```text
^[a-z0-9][a-z0-9_-]{0,62}$
```

## Release Preflight

Host apps and CI release jobs can validate the configured content environment before shipping a build. The validation call uses the scoped `__appstent/environment` endpoint with the selected `content-environment` header.

```ts
import { ViewContent } from 'appstent-rn-framework';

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
import { AppstentView, useViewContent } from 'appstent-rn-framework';

function ContentScreen({ documentId }: { documentId: string }) {
  const { viewContent, isLoading, isRefreshing, error, refresh } = useViewContent(documentId);

  return (
    <>
      {isLoading && <Text>Loading content…</Text>}
      {error && <Text>{error.message}</Text>}
      {viewContent && <AppstentView viewContent={viewContent} />}
      {(viewContent || error) && (
        <Button title={isRefreshing ? 'Refreshing…' : 'Refresh'} onPress={refresh} disabled={isRefreshing} />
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
