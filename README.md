# Appstent RN

A React Native library for CMS-driven rendering engine that generates React Native views from remote JSON content.

## Project Structure

```
.
├── packages/
│   └── appstent-rn-framework/  # Core library package
├── example/                    # Example Expo app
└── package.json               # Root package.json for monorepo
```

## Features

- CMS-driven view generation from JSON
- Expo example app for development
- TypeScript support
- Monorepo structure for easy development and testing

## Getting Started

### Prerequisites

- Node.js 20.19.4 or newer
- Yarn Classic 1.22.22

### Installation

1. Clone the repository:
```bash
git clone https://github.com/Appversation/appstent-rn.git
cd appstent-rn
```

2. Install dependencies:
```bash
yarn install --frozen-lockfile
```

3. Start the example app:
```bash
yarn start
```

## Development

See the [SDK parity review and implementation handoff](docs/sdk-parity-review.md) for the ViewContent contract gaps and follow-up tasks.

See the [renderer integration and SDK publishing plan](docs/renderer-integration-plan.md) for the npm release and the AppstentAuthor, iOS Preview, and Android Preview integrations.

Run `yarn workspace @appstent/react-native typecheck` and `yarn workspace @appstent/react-native test --runInBand` to verify the SDK. Run `npm run sdk:pack` to build declarations, check the package contents, and write the candidate tarball and its reported checksums. The tarball is written to `dist/sdk/`. See the [SDK setup guide](packages/appstent-rn-framework/README.md) for the peer dependencies and native build steps.

### Host data and images

Pass `customDataProvider` to `AppstentView` to supply dynamic text, image, and progress values throughout the descriptor tree. Pass `resolveImageSource` to map local or system image names to React Native image sources, such as a Metro `require('./assets/banner.png')`. Return `undefined` to use the platform default. System images use SF Symbols when the iOS native module is linked and Material Icons on Android.

### Design tokens

After configuration, `AppstentView` automatically loads the active design tokens for its content environment. The API key needs permission to read design tokens. References such as `{space.card}` and `{color.surface}` resolve across nested descriptors, includes, and overlays.

Pass `automaticallyLoadDesignTokens: false` to `ViewContent.configure` to opt out. To use a specific DTCG token document for a view and its descendants, pass the `designTokens` prop.

```tsx
<AppstentView
  viewContent={{ type: 'text', text: 'Welcome', padding: '{space.card}', backgroundColor: '{color.surface}' }}
  designTokens={{
    space: { card: { $type: 'dimension', $value: '12dp' } },
    color: { surface: { $type: 'color', $value: '#E8EEF9' } },
  }}
/>
```

### Working with the Library

The core library is located in `packages/appstent-rn-framework`. To make changes:

1. Navigate to the package:
```bash
cd packages/appstent-rn-framework
```

2. Make your changes and test them in the example app.

### Testing

Run tests using:
```bash
yarn test
```

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
