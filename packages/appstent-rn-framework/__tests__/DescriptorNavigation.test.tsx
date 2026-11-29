import React from 'react';
import { Platform, Text, TouchableOpacity } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AppstentView } from '../src';

jest.mock('@react-native-async-storage/async-storage', () =>
    require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-video', () => 'Video');
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('react-native-pager-view', () => require('react-native').View);

test.each([
    ['ios', 'default'],
    ['ios', 'pageStyle'],
    ['android', 'default'],
    ['android', 'pageStyle'],
] as const)('renders %s %s tab content and icons with React Navigation', (platform, tabStyle) => {
    const platformMock = jest.replaceProperty(Platform, 'OS', platform);
    let renderer: ReactTestRenderer | undefined;
    try {
        act(() => {
            renderer = create(<AppstentView viewContent={{
                type: 'tabbedView',
                tabStyle,
                tabs: [{
                    nodeId: 'first',
                    title: 'First',
                    tabContent: { type: 'text', text: 'Tab content' },
                    icon: { type: 'text', text: 'Tab icon' },
                }],
            }} />);
        });
        expect(renderer!.root.findAllByType(Text).map(text => text.props.children))
            .toEqual(expect.arrayContaining(['Tab content', 'Tab icon']));
    } finally {
        if (renderer) act(() => renderer?.unmount());
        platformMock.restore();
    }
});

test('renders a toolbar and navigates from a raw trigger descriptor through a native stack', () => {
    let renderer: ReactTestRenderer | undefined;
    try {
        act(() => {
            renderer = create(<AppstentView viewContent={{
                type: 'navigationView',
                toolbarViews: [{ type: 'text', text: 'Toolbar' }],
                views: [
                    {
                        type: 'navigationLink',
                        route: 'Details',
                        triggerView: { type: 'text', text: 'Open details' },
                    },
                    { type: 'text', title: 'Details', text: 'Details page' },
                ],
            }} />);
        });
        expect(renderer!.root.findAllByType(Text).map(text => text.props.children))
            .toEqual(expect.arrayContaining(['Toolbar', 'Open details']));
        const trigger = renderer!.root.findAllByType(TouchableOpacity)
            .find(button => button.findAllByType(Text).some(text => text.props.children === 'Open details'));
        expect(trigger).toBeDefined();
        act(() => trigger?.props.onPress());
        expect(renderer!.root.findAllByType(Text).map(text => text.props.children)).toContain('Details page');
    } finally {
        if (renderer) act(() => renderer?.unmount());
    }
});
