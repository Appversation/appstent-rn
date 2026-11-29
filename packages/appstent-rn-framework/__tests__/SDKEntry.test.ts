import { AppRegistry } from 'react-native';

jest.mock('@react-native-async-storage/async-storage', () =>
    require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-video', () => 'Video');
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
jest.mock('@react-navigation/native', () => ({ useNavigation: jest.fn() }));
jest.mock('@react-navigation/native-stack', () => ({ createNativeStackNavigator: jest.fn() }));
jest.mock('@react-navigation/bottom-tabs', () => ({ createBottomTabNavigator: jest.fn() }));
jest.mock('@react-navigation/material-top-tabs', () => ({ createMaterialTopTabNavigator: jest.fn() }));

test('exports the SDK from the package root without registering the demo', () => {
    const registerComponent = jest.spyOn(AppRegistry, 'registerComponent');

    try {
        const sdk: typeof import('appstent-rn-framework') = require('appstent-rn-framework');
        const { AppstentView, useViewContent, ViewContent } = sdk;
        const content = ViewContent.fromDescriptor({ type: 'text', text: 'Hello' });

        expect(typeof AppstentView).toBe('function');
        expect(typeof useViewContent).toBe('function');
        expect(content.get<string>('text')).toBe('Hello');
        expect(registerComponent).not.toHaveBeenCalled();
    } finally {
        registerComponent.mockRestore();
    }
});
