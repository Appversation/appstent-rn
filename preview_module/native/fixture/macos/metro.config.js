const { getDefaultConfig } = require('@react-native/metro-config');
const config = getDefaultConfig(__dirname);
const adapters = {
  '@react-navigation/bottom-tabs': './adapters/navigation',
  '@react-navigation/native-stack': './adapters/navigation',
  'react-native-linear-gradient': './adapters/gradient',
  'react-native-pager-view': './adapters/pager',
  'react-native-sfsymbols': './adapters/symbol',
  'react-native-video': './adapters/video',
  'react-native-webview': './adapters/web',
};

config.serializer.getModulesRunBeforeMainModule = () => [
  require.resolve('react-native-macos/Libraries/Core/InitializeCore'),
];
config.resolver.platforms = ['macos'];
config.resolver.resolveRequest = (context, name, platform) => {
  if (Object.hasOwn(adapters, name)) {
    return { type: 'sourceFile', filePath: require.resolve(adapters[name]) };
  }
  const macName = name.replace(/^react-native(?=\/|$)/, 'react-native-macos');
  return context.resolveRequest(context, macName, platform);
};

module.exports = config;
