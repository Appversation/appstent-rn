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

## Runtime Errors

When the backend rejects a content request, `ViewContent` sets `cacheStatus` to `CacheStatus.ERROR` and stores the parsed error on `viewContent.error`. HTTP failures use `ViewContentRequestError`, which includes:

- `status`
- `statusText`
- `body`
- `contentEnvironment`
- `url`

This keeps unknown or inactive environment failures explicit instead of falling back to `prod`.
