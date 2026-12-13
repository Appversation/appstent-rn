import React from 'react';
import { ActivityIndicator, Button, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Video from 'react-native-video';
import { createNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AppstentLocalization, AppstentView, ViewContent } from '../src';
import { ViewContentCache } from '../src/cache/ViewContentCache';
import navigation from './fixtures/navigation.json';
import actions from './fixtures/actions-accessibility.json';

test('late included content cannot restore the previous locale', async () => {
    const catalogs = [
        { catalogVersion: 1 as const, locale: 'en', strings: { 'home.heading': 'Home' } },
        { catalogVersion: 1 as const, locale: 'fr', strings: { 'home.heading': 'Accueil' } },
    ];
    const loading: Array<(document: { type: string; text: string }) => void> = [];
    const resolveDocument = jest.fn(() => new Promise<{ type: string; text: string }>(resolve => loading.push(resolve)));
    const document = { type: 'included', source: 'home' };
    const root = (locale: string) => (
        <AppstentView resolveDocument={resolveDocument} viewContent={ViewContent.fromDescriptor(document, 'ios',
            new AppstentLocalization({ sourceLocale: 'en', preferredLocales: [locale], catalogs }))} />
    );
    let renderer!: ReactTestRenderer;
    await act(async () => { renderer = create(root('en')); });
    await act(async () => { renderer.update(root('fr')); });
    expect(loading).toHaveLength(2);
    await act(async () => { loading[1]({ type: 'text', text: '{{home.heading}}' }); });
    await act(async () => { loading[0]({ type: 'text', text: 'Old request' }); });
    expect(renderer.root.findAllByType(Text).some(node => node.props.children === 'Accueil')).toBe(true);
    expect(renderer.root.findAllByType(Text).some(node => node.props.children === 'Old request')).toBe(false);
    await act(async () => { renderer.unmount(); });
});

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
                pageIndexMode: 'show',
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

test('keeps sibling authored navigators independent inside a host screen and preserves host links', () => {
    const HostStack = createNativeStackNavigator<{ Home: undefined; HostDetails: undefined }>();
    const hostNavigation = createNavigationContainerRef<{ Home: undefined; HostDetails: undefined }>();
    let renderer: ReactTestRenderer | undefined;
    try {
        act(() => {
            renderer = create(
                <NavigationContainer ref={hostNavigation}>
                    <HostStack.Navigator>
                        <HostStack.Screen name="Home">{() => <AppstentView viewContent={{
                            type: 'vStack',
                            views: [
                                {
                                    type: 'navigationView',
                                    views: [
                                        {
                                            type: 'navigationLink', route: 'Details',
                                            triggerView: { type: 'text', text: 'Open authored details' },
                                        },
                                        { type: 'text', navLinkDestination: 'Details', text: 'Authored details' },
                                    ],
                                },
                                {
                                    type: 'tabbedView',
                                    tabs: [{
                                        title: 'Sibling tab',
                                        tabContent: {
                                            type: 'navigationLink', route: 'HostDetails',
                                            triggerView: { type: 'text', text: 'Open host details' },
                                        },
                                    }],
                                },
                            ],
                        }} />}</HostStack.Screen>
                        <HostStack.Screen name="HostDetails">{() => <Text>Host details</Text>}</HostStack.Screen>
                    </HostStack.Navigator>
                </NavigationContainer>,
            );
        });
        const press = (label: string) => {
            const trigger = renderer!.root.findAllByType(TouchableOpacity).find(control =>
                control.findAllByType(Text).some(text => text.props.children === label));
            expect(trigger).toBeDefined();
            act(() => trigger!.props.onPress());
        };
        expect(renderer!.root.findAllByType(Text).map(text => text.props.children)).toContain('Sibling tab');
        press('Open authored details');
        expect(renderer!.root.findAllByType(Text).map(text => text.props.children)).toContain('Authored details');
        expect(hostNavigation.getCurrentRoute()?.name).toBe('Home');
        press('Open host details');
        expect(hostNavigation.getCurrentRoute()?.name).toBe('HostDetails');
    } finally {
        if (renderer) act(() => renderer?.unmount());
    }
});

test('opens an authored stack destination from a link inside its bottom tabs', () => {
    let renderer: ReactTestRenderer | undefined;
    try {
        act(() => {
            renderer = create(<AppstentView viewContent={{
                type: 'navigationView',
                views: [
                    {
                        type: 'tabbedView',
                        tabs: [{
                            nodeId: 'AppstentDestination',
                            title: 'Browse',
                            tabContent: {
                                type: 'navigationLink', route: 'Details',
                                triggerView: { type: 'text', text: 'Open tab details' },
                            },
                        }],
                    },
                    { type: 'text', navLinkDestination: 'Details', text: 'Tab details' },
                ],
            }} />);
        });
        const trigger = renderer!.root.findAllByType(TouchableOpacity).find(control =>
            control.findAllByType(Text).some(text => text.props.children === 'Open tab details'));
        expect(trigger).toBeDefined();
        act(() => trigger!.props.onPress());
        expect(renderer!.root.findAllByType(Text).map(text => text.props.children)).toContain('Tab details');
    } finally {
        if (renderer) act(() => renderer?.unmount());
    }
});

test('shows a retryable route error after an empty host response', async () => {
    let firstReply!: (value: null) => void;
    const resolveDocument = jest.fn()
        .mockImplementationOnce(() => new Promise<null>(resolve => { firstReply = resolve; }))
        .mockResolvedValueOnce({ type: 'text', text: 'Component reference' });
    let renderer: ReactTestRenderer | undefined;
    try {
        act(() => {
            renderer = create(<AppstentView resolveDocument={resolveDocument} viewContent={{
                type: 'navigationView',
                views: [{ type: 'navigationLink', route: 'Examples/Controls/ComponentsReference',
                    triggerView: { type: 'text', text: 'Controls demo' } }],
            }} />);
        });
        act(() => renderer!.root.findByType(TouchableOpacity).props.onPress());
        expect(renderer!.root.findByType(ActivityIndicator).props.accessibilityLabel).toBe('Loading content');
        await act(async () => { firstReply(null); });
        expect(renderer!.root.findAllByType(Text).some(node => node.props.children === 'Unable to load this content.'))
            .toBe(true);
        await act(async () => { renderer!.root.findByType(Button).props.onPress(); });
        expect(resolveDocument).toHaveBeenCalledTimes(2);
        expect(renderer!.root.findAllByType(Text).some(node => node.props.children === 'Component reference')).toBe(true);
    } finally {
        if (renderer) act(() => renderer?.unmount());
    }
});

test('fills vertical video pages and plays only the selected page', () => {
    let renderer: ReactTestRenderer | undefined;
    try {
        act(() => {
            renderer = create(<AppstentView viewContent={{
                type: 'tabbedView', tabStyle: 'pageStyle', pagerAxis: 'vertical',
                tabs: ['first', 'second'].map(source => ({
                    tabContent: { type: 'video', source, autoplay: true, scalingMode: 'scaledToFill' },
                })),
            }} />);
        });
        const players = () => renderer!.root.findAllByType(Video);
        expect(players().map(player => player.props.paused)).toEqual([false, true]);
        expect(renderer!.root.findAllByType(View).map(node => StyleSheet.flatten(node.props.style)))
            .toContainEqual(expect.objectContaining({ width: '100%', height: '100%', aspectRatio: undefined }));
        const pager = renderer!.root.findAll(node => node.props.orientation === 'vertical' && node.props.onPageSelected).at(-1);
        act(() => pager!.props.onPageSelected({ nativeEvent: { position: 1 } }));
        expect(players().map(player => player.props.paused)).toEqual([true, false]);
    } finally {
        if (renderer) act(() => renderer?.unmount());
    }
});


test('loads the authored standard route and dispatches toolbar and destination actions', async () => {
    const originalFetch = globalThis.fetch;
    const onAction = jest.fn();
    let renderer: ReactTestRenderer | undefined;
    try {
        await ViewContentCache.getInstance().clear();
        ViewContent.configure({
            apiKey: 'navigation-test', basePath: 'https://example.test/', contentEnvironment: 'qa',
            automaticallyLoadDesignTokens: false,
        });
        globalThis.fetch = jest.fn().mockResolvedValue({
            ok: true, json: async () => ({ type: 'text', text: 'Remote destination', tapHandlerName: 'destinationAction' }),
        });
        act(() => { renderer = create(<AppstentView viewContent={navigation} onAction={onAction} />); });
        const toolbar = renderer!.root.findAll(node => typeof node.props.onPress === 'function' &&
            node.findAllByType(Text).some(label => label.props.children === 'Toolbar')).at(-1);
        expect(toolbar).toBeDefined();
        act(() => toolbar!.props.onPress());
        const trigger = renderer!.root.findAllByType(TouchableOpacity).find(control =>
            control.findAllByType(Text).some(label => label.props.children === 'Open details'));
        await act(async () => trigger!.props.onPress());
        expect(globalThis.fetch).toHaveBeenCalledWith('https://example.test/details',
            expect.objectContaining({ headers: expect.objectContaining({ 'content-environment': 'qa' }) }));
        const target = renderer!.root.findAll(node => typeof node.props.onPress === 'function' &&
            node.findAllByType(Text).some(label => label.props.children === 'Remote destination')).at(-1);
        expect(target).toBeDefined();
        act(() => target!.props.onPress());
        expect(onAction.mock.calls).toEqual([['toolbarAction', undefined], ['destinationAction', undefined]]);
    } finally {
        if (renderer) act(() => renderer?.unmount());
        globalThis.fetch = originalFetch;
    }
});

test('opens the custom route using customViewName and provides the originating descriptor', () => {
    const onAction = jest.fn();
    const customViewFromName = jest.fn(() => <Text>Custom profile</Text>);
    let renderer: ReactTestRenderer | undefined;
    try {
        act(() => {
            renderer = create(<AppstentView viewContent={{ ...navigation, views: [actions.views[1]] }}
                onAction={onAction} customViewProvider={{ customViewFromName }} />);
        });
        const trigger = renderer!.root.findAllByType(TouchableOpacity)
            .find(control => control.props.testID === 'navigation.profile');
        act(() => trigger!.props.onPress());
        expect(onAction.mock.calls).toEqual([['navigationAction', undefined]]);
        expect(customViewFromName).toHaveBeenCalledWith('profile', expect.objectContaining({
            viewContent: expect.objectContaining({ descriptor: actions.views[1] }), performAction: onAction,
        }));
        expect(renderer!.root.findAllByType(Text).some(text => text.props.children === 'Custom profile')).toBe(true);
    } finally {
        if (renderer) act(() => renderer?.unmount());
    }
});
