import { AppRegistry } from 'react-native';
import { NativePreviewRoot } from './src/NativePreviewRoot';
import { previewComponentName } from './src/bridge';

AppRegistry.registerComponent(previewComponentName, () => NativePreviewRoot);
