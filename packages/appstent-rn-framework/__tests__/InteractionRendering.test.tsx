import React from 'react';
import { AccessibilityInfo, Animated, Linking, Modal, Text, TouchableOpacity } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { AppstentLocalization, AppstentView, ViewContent, type AppstentViewProps } from '../src';
import { entranceMotion } from '../src/components/EntranceMotion';
import { StyledContent } from '../src/components/StyledContent';
import { ViewContentCache } from '../src/cache/ViewContentCache';
import taps from './fixtures/tap-propagation.json';
import controls from './fixtures/actions-accessibility.json';
import tabs from './fixtures/tabs.json';
import motion from './fixtures/built-in-motion.json';
import motionOptions from './fixtures/entrance-motion-options.json';

jest.mock('@react-native-async-storage/async-storage', () =>
    require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-video', () => 'Video');
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

jest.mock('react-native/Libraries/AppState/AppState', () => ({ __esModule: true, default: { currentState: 'active' } }));

const mockSetPage = jest.fn();
const mockSetPageWithoutAnimation = jest.fn();
jest.mock('react-native-pager-view', () => {
    const ReactModule = require('react');
    return ReactModule.forwardRef((props: unknown, ref: unknown) => {
        ReactModule.useImperativeHandle(ref, () => ({
            setPage: mockSetPage, setPageWithoutAnimation: mockSetPageWithoutAnimation,
        }));
        return ReactModule.createElement('FixturePager', props);
    });
});

let root: ReactTestRenderer;
const originalFetch = globalThis.fetch;
const render = async (props: AppstentViewProps) => {
    await act(async () => { root = create(<AppstentView {...props} />); });
};
const pressControl = async (name: string) => {
    const control = root.root.findAllByType(TouchableOpacity).find(button =>
        button.props.accessibilityLabel === name ||
        button.findAllByType(Text).some(label => label.props.children === name));
    expect(control).toBeDefined();
    await act(async () => { await control!.props.onPress(); });
};
const pressContent = (name: string) => {
    const target = root.root.findAllByType(StyledContent)
        .find(node => node.props.content.get('tapHandlerName') === name);
    expect(target?.props.onPress).toEqual(expect.any(Function));
    act(() => target!.props.onPress());
};

afterEach(() => {
    if (root) act(() => root.unmount());
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
    jest.useRealTimers();
    mockSetPage.mockClear();
    mockSetPageWithoutAnimation.mockClear();
});

test('dispatches the tapped node and its ancestors once in deepest-first order', async () => {
    const onAction = jest.fn();
    const tapHandler = jest.fn();
    await render({ viewContent: taps, onAction, tapHandler });
    pressContent('childAction');
    expect(onAction.mock.calls).toEqual([
        ['childAction', { origin: 'child' }], ['parentAction', { origin: 'parent' }],
    ]);
    onAction.mockClear();
    pressContent('parentAction');
    expect(onAction.mock.calls).toEqual([['parentAction', { origin: 'parent' }]]);
    expect(tapHandler).not.toHaveBeenCalled();
});

test('combines control behavior, custom context and accessibility semantics', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const onAction = jest.fn();
    const dataProvider = {
        stringForFieldName: () => 'Example name',
        visibilityForFieldName: (name: string) => name !== 'hidden',
    };
    const customViewFromName = jest.fn<React.ReactNode, Parameters<
        NonNullable<AppstentViewProps['customViewProvider']>['customViewFromName']
    >>((name, context) => <Text>{name}: {context.dataProvider?.stringForFieldName('name')}</Text>);
    await render({
        viewContent: { ...controls, views: [
            ...controls.views,
            { type: 'text', text: 'Data-hidden', fieldVisibility: 'hidden' },
            { type: 'link', text: 'Disabled link', url: 'https://example.test', isEnabled: false,
                tapHandlerName: 'disabledLink' },
        ] },
        onAction,
        customDataProvider: dataProvider,
        customViewProvider: { customViewFromName },
        designTokens: { spacing: { $value: 24 } },
    });
    const styled = root.root.findAllByType(StyledContent);
    expect(styled[0].props.accessibility).toMatchObject({
        accessibilityLabel: 'Phase 3 interaction examples', testID: 'phase3.root',
    });
    expect(styled.find(node => node.props.content.type === 'image')?.props.accessibility).toMatchObject({
        accessible: false, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants',
    });
    expect(styled.find(node => node.props.content.type === 'custom')?.props.accessibility).toMatchObject({
        accessibilityRole: 'button', accessibilityLabel: 'Account card',
        accessibilityHint: 'Opens the account', accessibilityState: { selected: true },
    });
    expect(styled.some(node => node.props.content.get('text') === 'Data-hidden')).toBe(false);
    const [, custom] = customViewFromName.mock.calls[0];
    expect(custom.viewContent.descriptor.customPayload).toEqual({ accountID: 'example' });
    expect(custom.style.number('{spacing}')).toBe(24);
    act(() => custom.performAction?.('customProviderAction', 1));
    expect(onAction.mock.calls).toEqual([['customProviderAction', 1]]);
    onAction.mockClear();
    await act(async () => {
        const link = root.root.findAllByType(TouchableOpacity)
            .find(button => button.props.accessibilityLabel === 'Open documentation');
        expect(link?.props).toMatchObject({ accessibilityRole: 'link', accessibilityHint: 'Opens the documentation website' });
        await link?.props.onPress();
    });
    expect(openURL).toHaveBeenCalledWith('https://appstent.com/docs');
    expect(onAction.mock.calls).toEqual([['linkAction', undefined]]);
    expect(root.root.findAllByType(TouchableOpacity).some(button =>
        button.props.testID === 'navigation.profile' && button.props.accessibilityRole === 'link')).toBe(true);

    await pressControl('Disabled link');
    expect(openURL).toHaveBeenCalledTimes(1);
    await pressControl('Actions');
    expect(root.root.findByType(Modal).props.visible).toBe(true);
    pressContent('saveAction');
    expect(root.root.findByType(Modal).props.visible).toBe(false);
    await pressControl('Details');
    expect(root.root.findAllByType(TouchableOpacity).some(button =>
        button.props.accessibilityState?.expanded === true)).toBe(true);
    pressContent('customAction');
    expect(onAction.mock.calls).toEqual([
        ['linkAction', undefined], ['saveAction', { origin: 'menu' }],
        ['disclosureLabelAction', undefined], ['customAction', undefined],
    ]);
});

test('passes localized link labels and hints to the native accessibility props', async () => {
    const label = 'فتح تفاصيل الطلب';
    const hint = 'يعرض محتويات الطلب';
    const localization = new AppstentLocalization({
        sourceLocale: 'en',
        preferredLocales: ['ar'],
        catalogs: [{
            catalogVersion: 1,
            locale: 'ar',
            strings: { 'checkout.label': label, 'checkout.hint': hint },
        }],
    });
    const viewContent = ViewContent.fromDescriptor({
        type: 'link',
        text: 'التفاصيل',
        url: 'https://example.test',
        accessibilityLabel: '{{checkout.label}}',
        accessibilityHint: '{{checkout.hint}}',
    }, 'ios', localization);
    await render({ viewContent });
    const link = root.root.findAllByType(TouchableOpacity)
        .find(node => node.props.accessibilityRole === 'link');
    expect(link?.props).toMatchObject({ accessibilityLabel: label, accessibilityHint: hint });
});

test('advances the actual pager from initial selection and the latest swipe', async () => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    await render({ viewContent: { ...tabs, autorotate: true, initialTabId: 'second-tab' } });
    const pager = () => root.root.findByType('FixturePager' as React.ElementType);
    expect(pager().props).toMatchObject({ orientation: 'horizontal', initialPage: 1 });
    expect(root.root.findAll(node => node.props.accessibilityRole === 'tab')).toHaveLength(0);
    act(() => jest.advanceTimersByTime(3000));
    expect(mockSetPage).toHaveBeenLastCalledWith(0);
    act(() => pager().props.onPageSelected({ nativeEvent: { position: 0 } }));
    act(() => jest.advanceTimersByTime(3000));
    expect(mockSetPage).toHaveBeenLastCalledWith(1);
    act(() => pager().props.onPageScrollStateChanged({ nativeEvent: { pageScrollState: 'dragging' } }));
    act(() => jest.advanceTimersByTime(3000));
    expect(mockSetPage).toHaveBeenCalledTimes(2);
});

test.each([
    ['built-in-motion', motion, [0, 0, 0, 0], [250, 250, 300, 400]],
    ['entrance-motion-options', motionOptions, [0, 0, 200, 400, 600], [250, 900, 900, 900, 1200]],
] as const)('runs the shared %s fixture including loaded wrapper motion', async (_, fixture, delays, durations) => {
    await ViewContentCache.getInstance().clear();
    ViewContent.configure({
        apiKey: 'fixture-motion', basePath: 'https://example.test/', automaticallyLoadDesignTokens: false,
    });
    globalThis.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ type: 'text', text: 'Included base' }) });
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    const timing = jest.spyOn(Animated, 'timing').mockReturnValue({
        start: jest.fn(), stop: jest.fn(), reset: jest.fn(),
    });
    await render({ viewContent: fixture });
    expect(root.root.findAllByType(Text).map(node => node.props.children)).toContain('Included base');
    expect(timing.mock.calls.map(([, config]) => config.delay).sort((a, b) => Number(a) - Number(b))).toEqual(delays);
    expect(timing.mock.calls.map(([, config]) => config.duration).sort((a, b) => Number(a) - Number(b))).toEqual(durations);
    expect(timing.mock.calls.every(([, config]) => config.useNativeDriver)).toBe(true);
});

test('parses physical motion directions and easing from the options fixture', () => {
    const configurations = motionOptions.views.slice(0, 4).map(view => entranceMotion(ViewContent.fromDescriptor(view)));
    expect(configurations.map(option => [option?.axis, option?.offset, option?.easingName])).toEqual([
        ['x', -48, 'linear'], ['x', 32, 'easeIn'], ['y', -16, 'easeOut'], ['y', 16, 'easeInOut'],
    ]);
    expect(configurations[0]).toMatchObject({ fade: true, slide: true, duration: 1200, delay: 600 });
    expect(entranceMotion(ViewContent.fromDescriptor({
        type: 'link', motion: { preset: 'fadeIn' },
    }))).toBeUndefined();
    expect(entranceMotion(ViewContent.fromDescriptor({
        type: 'text', motion: { preset: 'fadeIn', distance: 20 },
    }))).toBeUndefined();
});

test('selects a vertical page from its indicator and reflects native selection', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await render({ viewContent: { ...tabs, pagerAxis: 'vertical', pageIndexMode: 'show' } });
    const pager = root.root.findByType('FixturePager' as React.ElementType);
    expect(pager.props.orientation).toBe('vertical');
    const indicator = (title: string) => root.root.findAll(node =>
        node.props.accessibilityRole === 'tab' && node.props.accessibilityLabel === title &&
        typeof node.props.onPress === 'function').at(-1);
    expect(indicator('First')?.props.accessibilityState.selected).toBe(true);
    expect(indicator('Second')).toBeDefined();
    act(() => indicator('Second')?.props.onPress());
    expect(mockSetPageWithoutAnimation).toHaveBeenCalledWith(1);
    act(() => pager.props.onPageSelected({ nativeEvent: { position: 1 } }));
    expect(indicator('Second')?.props.accessibilityState.selected).toBe(true);
});

test('skips entrance motion when reduced motion is enabled', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const timing = jest.spyOn(Animated, 'timing');
    await render({ viewContent: {
        type: 'vStack', motion: { preset: 'fadeIn' }, views: [
            { type: 'link', text: 'Does not animate', url: 'https://example.test', motion: { preset: 'fadeIn' } },
        ],
    } });
    expect(root.root.findAllByType(Text).some(node => node.props.children === 'Does not animate')).toBe(true);
    expect(timing).not.toHaveBeenCalled();
});
