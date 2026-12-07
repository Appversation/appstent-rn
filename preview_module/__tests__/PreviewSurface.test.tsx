import { ViewContent } from '@appstent/react-native';
import React from 'react';
import { AccessibilityInfo, Animated, Button, Platform, StyleSheet, Text, TouchableOpacity, View, type LayoutChangeEvent } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PreviewSurface } from '../src/PreviewSurface';
import { sdkVersion, type PreviewControls, type PreviewHost, type PreviewSnapshot } from '../src/bridge';
import document from './fixtures/surface.json';

jest.mock('@react-native-async-storage/async-storage', () =>
    jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-native-vector-icons/material-icons', () => ({ MaterialIcons: 'MaterialIcons' }));
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Circle: 'Circle' }));
jest.mock('react-native-sfsymbols', () => ({ SFSymbol: 'SFSymbol' }));
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-pager-view', () => require('react-native').View);
jest.mock('react-native-video', () => 'Video');
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);

const snapshot: PreviewSnapshot = { bridgeVersion: 1, revision: 'r1', profile: 'ios', document };
const layout = { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 400 } } } as LayoutChangeEvent;
let renderer: ReactTestRenderer;

beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest.useFakeTimers();
});

afterEach(() => {
    act(() => renderer?.unmount());
    jest.useRealTimers();
    jest.restoreAllMocks();
});

const frames = () => renderer.root.findAllByType(View).filter(node => node.props.collapsable === false && node.props.onLayout);
const label = (text: string) => renderer.root.findAllByType(Text).find(node => node.props.children === text);
const actions = () => renderer.root.findAll(node => node.props?.testID === 'details' && !!node.props.onPress);

test('lets the sample retry an unavailable Home include', async () => {
    const resolveDocument = jest.fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ type: 'text', text: 'Controls demo' });
    await act(async () => {
        renderer = create(<PreviewSurface surfaceId="sample" host={{ resolveDocument, onEvent: jest.fn() }}
            snapshot={{ ...snapshot, interactionMode: 'sample',
                document: { type: 'included', source: 'Showcase/AppstentHome' } }} />);
    });
    expect(label('Unable to load this content.')).toBeDefined();
    await act(async () => { renderer.root.findByType(Button).props.onPress(); });
    expect(label('Controls demo')).toBeDefined();
});

test('renders two surfaces with independent inline content, tokens, asset callbacks, and allowlisted actions', () => {
    const left = {
        onEvent: jest.fn(),
        resolveImage: jest.fn(() => 1),
        renderCustomView: jest.fn(() => <Text>Left badge</Text>),
    };
    const right = {
        onEvent: jest.fn(),
        resolveImage: jest.fn(() => 2),
        renderCustomView: jest.fn(() => <Text>Right badge</Text>),
    };
    act(() => {
        renderer = create(<>
            <PreviewSurface surfaceId="left" host={left} snapshot={{
                ...snapshot, values: { greeting: 'Left' }, allowedActions: ['openDetails'],
                designTokens: { theme: { text: { $value: '#112233' } } },
            }} />
            <PreviewSurface surfaceId="right" host={right} snapshot={{
                ...snapshot, values: { greeting: 'Right' },
                designTokens: { theme: { text: { $value: '#334455' } } },
            }} />
        </>);
    });
    expect(StyleSheet.flatten(label('Left')?.props.style).color).toBe('#112233');
    expect(StyleSheet.flatten(label('Right')?.props.style).color).toBe('#334455');
    expect(label('Left badge')).toBeDefined();
    expect(label('Right badge')).toBeDefined();
    expect(left.resolveImage).toHaveBeenCalledWith('cover', 'local');
    expect(right.resolveImage).toHaveBeenCalledWith('cover', 'local');
    expect(actions()).toHaveLength(2);
    act(() => actions().forEach(node => node.props.onPress()));
    expect(left.onEvent).toHaveBeenCalledWith({
        type: 'action', surfaceId: 'left', revision: 'r1', name: 'openDetails', data: { item: 'fixture' },
    });
    expect(right.onEvent.mock.calls.some(([event]) => event.type === 'action')).toBe(false);
});

test('uses the selected profile and rejects unknown profiles', () => {
    const host = { onEvent: jest.fn() };
    act(() => { renderer = create(<PreviewSurface surfaceId="a" host={host} snapshot={snapshot} />); });
    const title = label('iOS title');
    expect(StyleSheet.flatten(title?.props.style).textAlign).toBe('center');
    expect(title?.parent?.props.viewContent.get('width')).toBeNull();

    act(() => renderer.update(<PreviewSurface surfaceId="a" host={host}
        snapshot={{ ...snapshot, revision: 'r2', profile: 'macos' as PreviewSnapshot['profile'] }} />));
    expect(frames()).toHaveLength(0);
    expect(host.onEvent).toHaveBeenLastCalledWith({
        type: 'failure', code: 'unsupported_profile', surfaceId: 'a', revision: 'r2',
    });
});

test('centers the logical document viewport only when requested by the host', () => {
    act(() => {
        renderer = create(<>
            <PreviewSurface surfaceId="author" snapshot={{ ...snapshot, centerDocument: true }} />
            <PreviewSurface surfaceId="mobile" snapshot={snapshot} />
        </>);
    });
    const styles = renderer.root.findAllByType(SafeAreaProvider).map(node => StyleSheet.flatten(node.props.style));
    expect(styles).toEqual([
        { flex: 1, justifyContent: 'center', alignItems: 'center' },
        { flex: 1 },
    ]);
});

test.each(['ios', 'android'] as const)('fills unspecified native slot dimensions for %s while preserving authored sizes', profile => {
    const host: PreviewHost = {
        onEvent: jest.fn(),
        renderCustomView: (name, { viewContent }) => <Text>{String(viewContent.get('id') ?? name)}</Text>,
    };
    const content = { type: 'vStack', views: [
        { type: 'custom', id: 'settings', customViewName: 'settings', fillModifier: 'fillMaxHeight' },
        { type: 'custom', id: 'scanner', customViewName: 'badge', width: 48,
            [`${profile}:customView`]: 'scanner', [`${profile}:width`]: 64, [`${profile}:fillMaxHeight`]: false },
        { type: 'custom', id: 'badge', customViewName: 'badge' },
    ] };
    act(() => { renderer = create(<PreviewSurface surfaceId="a" host={host} snapshot={{
        ...snapshot, profile, document: content, nativeCustomViews: ['settings', 'scanner'],
    }} />); });
    const slot = (id: string) => label(id)?.parent?.props.viewContent as ViewContent;
    expect(slot('settings').get('fillMaxWidth')).toBe(true);
    expect(slot('settings').get('fillModifier')).toBe('fillMaxHeight');
    expect(slot('scanner').get('width')).toBe(64);
    expect(slot('scanner').get('fillMaxWidth')).toBeUndefined();
    expect(slot('scanner').get('fillMaxHeight')).toBe(false);
    expect(slot('badge').get('fillMaxWidth')).toBeUndefined();
    expect(content.views[0]).not.toHaveProperty('fillMaxWidth');
});

test('applies the host auth visibility value to both authored rule spellings', () => {
    const host = { onEvent: jest.fn() };
    const document = { type: 'vStack', views: [
        { type: 'text', text: 'Sign in', visibility: [{ ruleName: 'user_state', ruleValue: 'logged_out' }] },
        { type: 'text', text: 'Your documents', visibility: [{ ruleName: 'userState', ruleValue: 'loggedIn' }] },
    ] };
    const mount = (revision: string, user_state: string) => <PreviewSurface surfaceId="a" host={host}
        snapshot={{ ...snapshot, profile: 'android', revision, document, values: { user_state } }} />;
    act(() => { renderer = create(mount('signed-out', 'logged_out')); });
    expect(label('Sign in')).toBeDefined();
    expect(label('Your documents')).toBeUndefined();
    act(() => renderer.update(mount('signed-in', 'logged_in')));
    expect(label('Sign in')).toBeUndefined();
    expect(label('Your documents')).toBeDefined();
});

test('applies Android overrides to the same authored JSON on an iOS runtime', () => {
    const host = { onEvent: jest.fn() };
    act(() => { renderer = create(<PreviewSurface surfaceId="a" host={host}
        snapshot={{ ...snapshot, profile: 'android' }} />); });
    const title = label('Android title');
    expect(title).toBeDefined();
    expect(label('iOS title')).toBeUndefined();
    expect(title?.parent?.props.viewContent.get('width')).toBe(80);
    expect(host.onEvent).toHaveBeenCalledWith({
        type: 'runtimeReady', surfaceId: 'a', bridgeVersion: 1, sdkVersion, profiles: ['ios', 'android'],
        capabilities: ['authoredSelection', 'documentInvalidation', 'fontFamilies', 'motionReplay', 'nativeCustomViews'],
    });
});

test('drops obsolete layout and action callbacks on revision change and clear', () => {
    const host = { onEvent: jest.fn() };
    act(() => { renderer = create(<PreviewSurface surfaceId="a" host={host}
        snapshot={{ ...snapshot, allowedActions: ['openDetails'] }} />); });
    expect(host.onEvent.mock.calls.map(([event]) => event.type)).toEqual(['runtimeReady', 'revisionAccepted']);

    const oldLayout = frames()[0].props.onLayout;
    const oldAction = actions()[0].props.onPress;
    act(() => oldLayout(layout));
    act(() => renderer.update(<PreviewSurface surfaceId="a" host={host} snapshot={{ ...snapshot, revision: 'r2' }} />));
    act(() => {
        oldLayout(layout);
        oldAction();
        frames()[0].props.onLayout(layout);
        jest.runOnlyPendingTimers();
    });
    expect(host.onEvent.mock.calls.map(([event]) => event.type)).toEqual([
        'runtimeReady', 'revisionAccepted', 'revisionAccepted', 'layoutReady',
    ]);
    expect(host.onEvent).toHaveBeenLastCalledWith({
        type: 'layoutReady', surfaceId: 'a', revision: 'r2', width: 300, height: 400,
    });

    const clearedLayout = frames()[0].props.onLayout;
    act(() => renderer.update(<PreviewSurface surfaceId="a" host={host} snapshot={null} />));
    act(() => { clearedLayout(layout); jest.runOnlyPendingTimers(); });
    expect(host.onEvent).toHaveBeenCalledTimes(4);
    expect(renderer.toJSON()).toBeNull();
});

test.each<[PreviewSnapshot, string]>([
    [{ ...snapshot, bridgeVersion: 2 }, 'unsupported_bridge'],
    [{ ...snapshot, viewport: { width: Infinity, height: 400 } }, 'invalid_snapshot'],
    [{ ...snapshot, document: { schemaVersion: '2.0.0', type: 'text', text: 'Invalid' } }, 'invalid_document'],
])('reports an unsupported or invalid snapshot without laying it out', (input, code) => {
    const host = { onEvent: jest.fn() };
    act(() => { renderer = create(<PreviewSurface surfaceId="a" host={host} snapshot={input} />); });
    expect(host.onEvent).toHaveBeenLastCalledWith({ type: 'failure', code, surfaceId: 'a', revision: 'r1' });
    expect(frames()).toHaveLength(0);
});

test('isolates async includes and pushed routes through overlapping surface revisions', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected SDK fetch'));
    ViewContent.configure({ apiKey: 'fixture-key', basePath: 'https://example.test/' });
    type Request = Parameters<NonNullable<PreviewHost['resolveDocument']>>[0];
    const pending: { request: Request; reply(value: unknown): void }[] = [];
    const host: PreviewHost = {
        onEvent: jest.fn(),
        resolveDocument: request => new Promise(reply => pending.push({ request, reply })),
    };
    const start: PreviewSnapshot = { ...snapshot, document: {
        type: 'navigationView', isBarHidden: true,
        views: [{ type: 'vStack', views: [
            { type: 'included', source: 'shared' },
            { type: 'navigationLink', route: 'shared', triggerView: {
                type: 'text', text: 'Open details', 'ios:text': 'Open left', 'android:text': 'Open right',
            } },
        ] }],
    } };
    const right: PreviewSnapshot = { ...start, profile: 'android' };
    const left = (current: PreviewSnapshot | null) => <>
        <PreviewSurface surfaceId="left" host={host} snapshot={current} />
        <PreviewSurface surfaceId="right" host={host} snapshot={right} />
    </>;
    const press = (title: string) => {
        const control = renderer.root.findAllByType(TouchableOpacity).find(node => node.props.accessibilityLabel === title);
        expect(control).toBeDefined();
        control!.props.onPress();
    };
    const get = (surfaceId: string, revision: string, kind: Request['kind'], identifier = 'shared') => {
        const match = pending.find(entry => {
            const request = entry.request;
            return request.surfaceId === surfaceId && request.revision === revision && request.kind === kind &&
                request.identifier === identifier;
        });
        expect(match).toBeDefined();
        return match!;
    };
    const localized = (text: string) => ({ type: 'text', 'ios:text': `${text} iOS`, 'android:text': `${text} Android` });

    await act(async () => { renderer = create(left(start)); });
    await act(async () => { press('Open left'); press('Open right'); });
    expect(pending).toHaveLength(4);
    const oldInclude = get('left', 'r1', 'include');
    const oldRoute = get('left', 'r1', 'route');
    const rightInclude = get('right', 'r1', 'include');
    const rightRoute = get('right', 'r1', 'route');
    expect(oldInclude.request.requestId).not.toBe(oldRoute.request.requestId);

    await act(async () => {
        rightInclude.reply(localized('Right include'));
        rightRoute.reply(localized('Right route'));
    });
    expect(label('Right include Android')).toBeDefined();
    expect(label('Right route Android')).toBeDefined();

    await act(async () => renderer.update(left({ ...start, revision: 'r2' })));
    expect(oldInclude.request.signal.aborted).toBe(true);
    expect(oldRoute.request.signal.aborted).toBe(true);
    expect(rightRoute.request.signal.aborted).toBe(false);
    expect(label('Right route Android')).toBeDefined();
    expect(pending.filter(({ request }) => request.surfaceId === 'right')).toHaveLength(2);

    await act(async () => {
        oldInclude.reply(localized('Obsolete include'));
        oldRoute.reply(localized('Obsolete route'));
        get('left', 'r2', 'include').reply(localized('Left include'));
        press('Open left');
    });
    await act(async () => get('left', 'r2', 'route').reply({ type: 'vStack', views: [
        localized('Left route'), { type: 'included', source: 'nested' },
        { type: 'included', source: 'denied' }, { type: 'included', source: 'shared' },
    ] }));
    const nested = get('left', 'r2', 'include', 'nested');
    await act(async () => {
        nested.reply(localized('Left nested'));
        get('left', 'r2', 'include', 'denied').reply(null);
    });

    for (const text of ['Left route iOS', 'Left include iOS', 'Left nested iOS', 'Right route Android']) {
        expect(label(text)).toBeDefined();
    }
    for (const text of ['Obsolete route iOS', 'Obsolete include iOS', 'Left route Android', 'Right route iOS']) {
        expect(label(text)).toBeUndefined();
    }
    expect(pending.filter(({ request }) => request.surfaceId === 'left' && request.revision === 'r2' &&
        request.kind === 'include' && request.identifier === 'shared')).toHaveLength(1);

    await act(async () => renderer.update(left(null)));
    expect(nested.request.signal.aborted).toBe(true);
    expect(label('Left nested iOS')).toBeUndefined();
    expect(label('Right route Android')).toBeDefined();
    expect(fetch).not.toHaveBeenCalled();
});


test('reports the deepest tapped authored path without changing the action payload, and reflects host selection', () => {
    const events = { onEvent: jest.fn() };
    const start: PreviewSnapshot = { ...snapshot, interactionMode: 'livePreview', document: {
        type: 'vStack', accessibilityIdentifier: 'stack', 'ios:views': [{
            type: 'text', text: 'Selected', accessibilityIdentifier: 'child', __appstentPreviewPath: '$.author.child',
            tapHandlerName: 'openDetails', tapHandlerData: { type: 'custom', content: { type: 'text' } },
        }],
    }, allowedActions: ['openDetails'] };
    const mount = (controls?: PreviewControls) => <>
        <PreviewSurface surfaceId="left" host={events} snapshot={start} controls={controls} />
        <PreviewSurface surfaceId="right" host={events} snapshot={{ ...start, interactionMode: 'sample' }}
            controls={controls} />
    </>;
    act(() => { renderer = create(mount()); });
    const target = renderer.root.findAll(node => node.props?.testID === 'child' && node.props.onTouchEnd)[0];
    const touch = { nativeEvent: { pageX: 2, pageY: 3 }, stopPropagation: jest.fn() };
    act(() => {
        target.props.onTouchStart(touch);
        target.props.onTouchEnd({ ...touch, nativeEvent: { pageX: 40, pageY: 3 } });
        target.props.onTouchStart(touch);
        target.props.onTouchEnd(touch);
        target.props.onPress();
    });
    expect(touch.stopPropagation).toHaveBeenCalledTimes(2);
    const selections = events.onEvent.mock.calls.map(([event]) => event).filter(event => event.type === 'previewSelection');
    expect(selections).toEqual([{ type: 'previewSelection', surfaceId: 'left', revision: 'r1', path: '$.author.child' }]);
    expect(events.onEvent).toHaveBeenCalledWith({ type: 'action', surfaceId: 'left', revision: 'r1', name: 'openDetails',
        data: { type: 'custom', content: { type: 'text' } } });
    act(() => renderer.update(mount({ selectedPath: '$.author.child' })));
    expect(renderer.root.findAllByType(View).filter(node => node.props.testID === 'appstent-preview-selection')).toHaveLength(1);
    act(() => renderer.update(mount({ selectedPath: null })));
    expect(renderer.root.findAllByType(View).filter(node => node.props.testID === 'appstent-preview-selection')).toHaveLength(0);
    const { onTouchStart, onTouchEnd } = target.props;
    act(() => renderer.update(<PreviewSurface surfaceId="left" host={events} snapshot={null} />));
    act(() => { onTouchStart(touch); onTouchEnd(touch); });
    expect(events.onEvent.mock.calls.filter(([event]) => event.type === 'previewSelection')).toHaveLength(1);
});

test('invalidates only the named includes and open route, discards prior replies, and keeps route selection context', async () => {
    type Request = Parameters<NonNullable<PreviewHost['resolveDocument']>>[0];
    const pending: { request: Request; reply: (value: unknown) => void }[] = [];
    const host: PreviewHost = {
        onEvent: jest.fn(),
        resolveDocument: request => new Promise(reply => pending.push({ request, reply })),
    };
    const start: PreviewSnapshot = { ...snapshot, interactionMode: 'livePreview', document: {
        type: 'navigationView', isBarHidden: true, views: [{ type: 'vStack', views: [
            { type: 'included', source: 'shared' }, { type: 'included', source: 'other' },
            { type: 'navigationLink', route: 'shared', triggerView: { type: 'text', text: 'Open' } },
        ] }],
    } };
    const mount = (controls?: PreviewControls) => <>
        <PreviewSurface surfaceId="left" host={host} snapshot={start} controls={controls} />
        <PreviewSurface surfaceId="right" host={host} snapshot={start} />
    </>;
    await act(async () => { renderer = create(mount()); });
    await act(async () => {
        renderer.root.findAllByType(TouchableOpacity).filter(node => node.props.accessibilityLabel === 'Open')
            .forEach(node => node.props.onPress());
    });
    expect(pending).toHaveLength(6);
    const initial = [...pending];
    const unaffected = initial.filter(({ request }) => request.surfaceId === 'right' || request.identifier === 'other');
    await act(async () => {
        unaffected.forEach(({ request, reply }) => reply({ type: 'text',
            text: `${request.surfaceId}-${request.kind}-${request.identifier}` }));
    });
    await act(async () => renderer.update(mount({ invalidations: { shared: 1 } })));
    const outdated = initial.filter(entry => !unaffected.includes(entry));
    expect(outdated).toHaveLength(2);
    expect(outdated.every(({ request }) => request.signal.aborted)).toBe(true);
    expect(unaffected.every(({ request }) => !request.signal.aborted)).toBe(true);
    expect(pending.slice(6).map(({ request }) => [request.surfaceId, request.identifier, request.kind])).toEqual([
        ['left', 'shared', 'include'], ['left', 'shared', 'route'],
    ]);
    await act(async () => {
        outdated.forEach(({ reply }) => reply({ type: 'text', text: 'obsolete' }));
        pending.slice(6).forEach(({ request, reply }) => reply({
            type: 'text', text: `updated-${request.kind}`, accessibilityIdentifier: `updated-${request.kind}`,
        }));
    });
    expect(label('obsolete')).toBeUndefined();
    for (const text of ['left-include-other', 'right-route-shared', 'updated-include', 'updated-route']) {
        expect(label(text)).toBeDefined();
    }
    const touch = { nativeEvent: { pageX: 0, pageY: 0 }, stopPropagation: jest.fn() };
    for (const kind of ['include', 'route']) {
        const node = renderer.root.findAll(node => node.props?.testID === `updated-${kind}` && node.props.onTouchEnd)[0];
        act(() => { node.props.onTouchStart(touch); node.props.onTouchEnd(touch); });
    }
    expect(host.onEvent).toHaveBeenCalledWith({
        type: 'previewSelection', surfaceId: 'left', revision: 'r1', path: '$.views[0].views[0] -> shared',
    });
    expect(host.onEvent).toHaveBeenCalledWith({
        type: 'previewSelection', surfaceId: 'left', revision: 'r1', path: '$.views[0].views[2] -> shared',
    });
});

test('resolves registered font families per surface and replays only the live surface without remounting', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    const timing = jest.spyOn(Animated, 'timing').mockImplementation(() => ({
        start: jest.fn(), stop: jest.fn(), reset: jest.fn(),
    }));
    const host = { onEvent: jest.fn() };
    const source: PreviewSnapshot = { ...snapshot, interactionMode: 'livePreview', document: {
        type: 'vStack', font: 'Editorial', fontSize: 23, views: [
            { type: 'text', dynamicText: 'label', motion: { preset: 'fadeIn' } },
            { type: 'text', text: 'Missing font', font: 'Unavailable' },
            { type: 'text', text: 'Semantic title', font: 'title', fontSize: 28 },
        ],
    } };
    const left = { ...source, values: { label: 'Left serif' }, fontFamilies: { Editorial: 'LeftFont' } };
    const right = { ...source, interactionMode: 'sample' as const, values: { label: 'Right serif' },
        fontFamilies: { Editorial: 'RightFont' } };
    const mount = (motionReplay?: number) => <>
        <PreviewSurface surfaceId="left" host={host} snapshot={left} controls={{ motionReplay }} />
        <PreviewSurface surfaceId="right" host={host} snapshot={right} controls={{ motionReplay }} />
    </>;
    await act(async () => { renderer = create(mount()); });
    expect(StyleSheet.flatten(label('Left serif')!.props.style).fontFamily).toBe('LeftFont');
    expect(StyleSheet.flatten(label('Right serif')!.props.style).fontFamily).toBe('RightFont');
    expect(StyleSheet.flatten(label('Missing font')!.props.style).fontFamily).toBeUndefined();
    expect(StyleSheet.flatten(label('Semantic title')!.props.style).fontFamily).toBeUndefined();
    expect(timing).toHaveBeenCalledTimes(2);
    const leftText = label('Left serif');
    await act(async () => renderer.update(mount(1)));
    expect(label('Left serif')).toBe(leftText);
    expect(timing).toHaveBeenCalledTimes(3);
    await act(async () => renderer.update(mount(1)));
    expect(timing).toHaveBeenCalledTimes(3);
    expect(host.onEvent.mock.calls.map(([event]) => event).filter(event => event.type === 'motionReplayed')).toEqual([
        { type: 'motionReplayed', surfaceId: 'left', revision: 'r1', replay: 1 },
    ]);
    expect(host.onEvent.mock.calls.map(([event]) => event.type).filter(type => type === 'revisionAccepted')).toHaveLength(2);
});


test('acknowledges live motion replay with reduced motion enabled', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const timing = jest.spyOn(Animated, 'timing');
    const host = { onEvent: jest.fn() };
    const source: PreviewSnapshot = { ...snapshot, interactionMode: 'livePreview',
        document: { type: 'text', text: 'Visible', motion: { preset: 'fadeIn' } } };
    await act(async () => { renderer = create(<PreviewSurface surfaceId="left" host={host} snapshot={source} />); });
    await act(async () => renderer.update(<PreviewSurface surfaceId="left" host={host} snapshot={source}
        controls={{ motionReplay: 1 }} />));
    expect(timing).not.toHaveBeenCalled();
    expect(host.onEvent).toHaveBeenCalledWith({ type: 'motionReplayed', surfaceId: 'left', revision: 'r1', replay: 1 });
});
