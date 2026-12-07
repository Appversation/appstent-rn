import React from 'react';
import { FlatList, Platform, SectionList, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { CacheStatus, useViewContent, ViewContent, ViewDescriptorError, type ViewDescriptor } from '../src';
import { ViewContentCache } from '../src/cache/ViewContentCache';
import { AppstentView, setCustomViewProvider } from '../src/components/AppstentView';
// Unmodified fixtures from AppstentAuthor/Audits/fixtures.
import schemaParity from './fixtures/schema-parity.json';
import schemaEvolution from './fixtures/schema-evolution.json';
import includedOverrides from './fixtures/included-overrides.json';

jest.mock('@react-native-async-storage/async-storage', () =>
    require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-video', () => 'Video');
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));

const mockDispatch = jest.fn();
jest.mock('@react-navigation/native', () => ({
    NavigationContainer: ({ children }: React.PropsWithChildren) => children,
    NavigationIndependentTree: ({ children }: React.PropsWithChildren) => children,
    ThemeContext: require('react').createContext(undefined),
    NavigationContext: require('react').createContext({
        dispatch: (action: unknown) => mockDispatch(action),
        getState: () => ({ type: 'stack', routeNames: ['AppstentDestination'] }),
        isFocused: () => true,
    }),
    StackActions: { push: (name: string, params: unknown) => ({ name, params }) },
}));

// Exercise the SDK's screen, icon and toolbar render callbacks without mounting native navigation.
const mockScreenOptions = jest.fn();
const mockRouteOptions = jest.fn();

function mockCreateNavigator() {
    return {
        Navigator: ({ children, screenOptions }: React.PropsWithChildren<{ screenOptions?: unknown }>) => {
            mockScreenOptions(screenOptions);
            return children;
        },
        Screen: ({ name, children, options }: any) => {
            mockRouteOptions(name, options);
            return name === 'AppstentDestination' ? null : (
                <>{options?.headerRight?.()}{options?.tabBarIcon?.()}{children()}</>
            );
        },
    };
}

jest.mock('@react-navigation/bottom-tabs', () => ({ createBottomTabNavigator: mockCreateNavigator }));
jest.mock('react-native-pager-view', () => require('react-native').View);
jest.mock('@react-navigation/native-stack', () => ({ createNativeStackNavigator: mockCreateNavigator }));

let renderer: ReactTestRenderer;
const originalFetch = globalThis.fetch;

function render(descriptor: ViewDescriptor | ViewContent) {
    act(() => { renderer = create(<AppstentView viewContent={descriptor} />); });
}

function renderedText() {
    return renderer.root.findAllByType(Text).map(text => text.props.children);
}

afterEach(() => {
    if (renderer) act(() => renderer.unmount());
    ViewContent.configure({ apiKey: '' });
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
    mockDispatch.mockClear();
});

test('renders raw shared schema-parity content, disclosure children and open menu items', () => {
    render(schemaParity);
    expect(renderedText()).toEqual(expect.arrayContaining([
        'Appstent schema parity', 'Disclosure details', 'Expanded from the shared schema descriptor.',
        'Open documentation', 'Options',
    ]));
    const centeredText = renderer.root.findAllByType(Text)
        .find(text => text.props.children === 'text_alignment: center');
    expect(StyleSheet.flatten(centeredText?.props.style).textAlign).toBe('center');

    const menuButton = renderer.root.findAllByType(TouchableOpacity)
        .find(button => button.findAllByType(Text).some(text => text.props.children === 'Options'));
    act(() => menuButton?.props.onPress());
    expect(renderedText()).toEqual(expect.arrayContaining(['First action', 'Second action']));
});

test('decodes the versioned schema-evolution fixture and renders its nested grid, list and page', () => {
    const content = ViewContent.fromDescriptor(schemaEvolution);
    const overlay = content.get<ViewDescriptor>('overlayView');
    const tabs = content.getArray<ViewDescriptor>('views').find(view => view.type === 'tabbedView');
    expect(ViewContent.fromDescriptor(tabs).nodeId).toBe('versioned-tabs');
    expect(tabs?.tabs[0].nodeId).toBe('versioned-tab-one');
    expect(overlay).toMatchObject({ type: 'text', text: 'v1' });

    render(content);
    expect(renderedText()).toEqual(expect.arrayContaining([
        'Versioned ViewContent', 'Token-sized grid', 'Semantic list style', 'Token-capable rotation',
    ]));
    expect(renderer.root.findByType(FlatList).props.data).toHaveLength(1);
});

test.each(['ios', 'android'] as const)('resolves nested %s overrides across container boundaries', platform => {
    jest.replaceProperty(Platform, 'OS', platform);
    const triggerView = { type: 'text', text: 'Open details', 'android:text': 'Android details' };
    const row = { type: 'text', nodeId: 'row', text: 'Base row', 'ios:text': 'iOS row', 'android:text': 'Android row' };
    render({
        schemaVersion: '1.0.0',
        type: 'vStack',
        views: [
            {
                type: 'list',
                sections: [{ nodeId: 'section', title: 'Base section', 'android:title': 'Android section', views: [row] }],
            },
            {
                type: 'tabbedView',
                tabs: [{
                    nodeId: 'tab',
                    tabContent: { type: 'text', text: 'Base tab' },
                    'android:tabContent': { type: 'text', text: 'Android tab' },
                    icon: { type: 'text', text: 'Base icon', 'ios:text': 'iOS icon' },
                }],
            },
            {
                type: 'navigationView',
                toolbarViews: [{ type: 'text', text: 'Toolbar', width: 120, 'android:width': null }],
                views: [{ type: 'navigationLink', triggerView, route: 'details' }],
            },
        ],
    });
    expect(renderedText()).toEqual(expect.arrayContaining(platform === 'ios' ? [
        'Base section', 'iOS row', 'Base tab', 'iOS icon', 'Toolbar', 'Open details',
    ] : [
        'Android section', 'Android row', 'Android tab', 'Base icon', 'Toolbar', 'Android details',
    ]));
    const list = renderer.root.findByType(SectionList);
    expect(list.props.sections[0].key).toBe('section');
    expect(list.props.keyExtractor(row, 0)).toBe('row');
    const trigger = renderer.root.findByType(TouchableOpacity);
    act(() => trigger.props.onPress());
    expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({ params: expect.objectContaining({ route: 'details' }) }));
});

test('keeps authored child identity when a stack is reordered', () => {
    let nextInstance = 0;
    const StatefulChild = ({ name }: { name: string }) => {
        const [instance] = React.useState(() => ++nextInstance);
        return <Text>{`${name}: ${instance}`}</Text>;
    };
    setCustomViewProvider({
        viewForContent: content => <StatefulChild name={content.get<string>('customViewName') ?? ''} />,
    });
    const first = { type: 'custom', nodeId: 'first', customViewName: 'First' };
    const second = { type: 'custom', nodeId: 'second', customViewName: 'Second' };
    try {
        render({ type: 'vStack', views: [first, second] });
        expect(renderedText()).toEqual(['First: 1', 'Second: 2']);
        act(() => {
            renderer.update(<AppstentView viewContent={{ type: 'vStack', views: [second, first] }} />);
        });
        expect(renderedText()).toEqual(['Second: 2', 'First: 1']);
    } finally {
        setCustomViewProvider({ viewForContent: () => null });
    }
});

test('keeps custom payloads intact and resolves canonical keys before aliases within a platform', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const payload = { type: 'custom-data', schemaVersion: 'any', 'android:text': 'raw' };
    const content = ViewContent.fromDescriptor({
        type: 'text',
        schemaVersion: '1.0.0',
        text: 'Base',
        textAlignment: 'leading',
        text_alignment: 'trailing',
        'android:textAlignment': 'center',
        'android:text_alignment': 'trailing',
        'android:isEnabled': false,
        tapHandlerData: payload,
        customNull: null,
    });
    expect(content.get('textAlignment')).toBe('center');
    expect(content.get('isEnabled')).toBe(false);
    expect(content.get('customNull')).toBeNull();
    expect(content.descriptor.tapHandlerData).toBe(payload);
    expect(content.get('tapHandlerData')).toEqual({ type: 'custom-data', schemaVersion: 'any', text: 'raw' });
});

test('keeps unversioned decoding permissive and reports invalid versioned fields at their descriptor paths', () => {
    expect(() => ViewContent.fromDescriptor({ type: 'vStack', views: [{ type: 'text' }, null] })).not.toThrow();
    expect(() => ViewContent.fromDescriptor({ schemaVersion: '2.0.0', type: 'spacer' }))
        .toThrow(/\/schemaVersion/);
    expect(() => ViewContent.fromDescriptor({
        schemaVersion: '1.0.0',
        type: 'vStack',
        views: [{ type: 'list', sections: [{ views: [{ type: 'text', nodeId: '' }] }] }],
    })).toThrow(ViewDescriptorError);
    try {
        ViewContent.fromDescriptor({
            schemaVersion: '1.0.0',
            type: 'tabbedView',
            tabs: [{ tabContent: { type: 'text' }, icon: { type: 'spacer', nodeId: '' } }],
        });
        throw new Error('Expected descriptor decoding to fail');
    } catch (error) {
        expect(error).toMatchObject({
            issues: expect.arrayContaining([
                expect.objectContaining({ path: '/tabs/0/tabContent', message: expect.stringContaining('text') }),
                expect.objectContaining({ path: '/tabs/0/icon/nodeId' }),
            ]),
        });
    }
});

test.each([
    ['ios', false],
    ['android', true],
] as const)('uses the resolved bottom-tab header visibility on %s', (platform, headerShown) => {
    jest.replaceProperty(Platform, 'OS', platform);
    mockScreenOptions.mockClear();
    render({
        schemaVersion: '1.0.0',
        type: 'tabbedView',
        'ios:isBarHidden': true,
        tabs: [{ title: 'Scan', tabContent: { type: 'text', text: 'Scan content' } }],
    });
    expect(mockScreenOptions).toHaveBeenCalledWith(expect.objectContaining({ headerShown }));
    expect(renderedText()).toContain('Scan content');
});

test.each([
    [true, false, true],
    [false, true, true],
    [true, false, false],
])('applies a preview header override only to the root', (hideRoot, rootShown, destinationsShown) => {
    mockScreenOptions.mockClear();
    mockRouteOptions.mockClear();
    render({
        schemaVersion: '1.0.0',
        type: 'navigationView',
        isBarHidden: !destinationsShown,
        __appstentPreviewHideRootNavigationBar: hideRoot,
        views: [{ type: 'text', text: 'Home content' }],
    });
    expect(mockScreenOptions).toHaveBeenCalledWith(expect.objectContaining({ headerShown: destinationsShown }));
    expect(mockRouteOptions).toHaveBeenCalledWith('AppstentRoot', expect.objectContaining({ headerShown: rootShown }));
    expect(mockRouteOptions).toHaveBeenCalledWith('AppstentDestination', expect.any(Function));
    expect(renderedText()).toContain('Home content');
});

test.each(['ios', 'android'] as const)('validates both versioned platform profiles on %s', platform => {
    jest.replaceProperty(Platform, 'OS', platform);
    const text = { schemaVersion: '1.0.0', type: 'text', text: 'Base' };
    const invalid: [ViewDescriptor, string][] = [
        [{ ...text, 'ios:text': 123 }, '/ios:text'],
        [{ ...text, 'android:text': 123 }, '/android:text'],
        [{ ...text, 'ios:text': null }, '/ios:text'],
        [{ ...text, shadow: { radius: 2, 'android:radius': false } }, '/shadow/android:radius'],
        [{ schemaVersion: '1.0.0', type: 'vStack', views: [], 'ios:views': [
            { type: 'text', text: 'Child', 'ios:text': false },
        ] }, '/ios:views/0/ios:text'],
        [{ schemaVersion: '1.0.0', type: 'tabbedView', tabs: [
            { tabContent: text, 'android:title': 123 },
        ] }, '/tabs/0/android:title'],
        [{ ...text, 'android:type': 'progressView', label: [] }, '/label'],
    ];
    for (const [document, path] of invalid) {
        expect(() => ViewContent.fromDescriptor(document)).toThrow(path);
    }
    const localized = ViewContent.fromDescriptor({ ...text, 'ios:text': 'Apple', 'android:text': 'Android' });
    expect(localized.get('text')).toBe(platform === 'ios' ? 'Apple' : 'Android');
    const nested = ViewContent.fromDescriptor({
        ...text, width: 12, [`${platform}:width`]: null,
        textAlignment: 'leading', [`${platform}:text_alignment`]: 'trailing',
        shadow: { radius: 2, [`${platform}:radius`]: 8 },
    });
    expect(nested.get('width')).toBeNull();
    expect(nested.get('text')).toBe('Base');
    expect(nested.get('textAlignment')).toBe('trailing');
    expect(nested.get('shadow')).toEqual({ radius: 8 });
    expect(nested.descriptor.shadow).toEqual({ radius: 2, [`${platform}:radius`]: 8 });
    expect(() => ViewContent.fromDescriptor({ type: 'text', text: 'Legacy', 'android:text': 123 })).not.toThrow();
    expect(() => ViewContent.fromDescriptor({
        schemaVersion: '1.0.0', type: 'custom', customViewName: 'Card',
        'android:customPayload': { schemaVersion: 'provider-owned', 'ios:text': 123 },
    })).not.toThrow();
});


test('loads the shared include fixture in the root document scope and applies the wrapper once', async () => {
    await ViewContentCache.getInstance().clear();
    ViewContent.configure({
        apiKey: 'fixture-key', contentEnvironment: 'qa', basePath: 'https://example.test/content/',
        automaticallyLoadDesignTokens: false,
    });
    const includedBase = {
        type: 'text', source: 'base-asset', 'ios:source': 'ios-base-asset', nodeId: 'base',
        text: 'Base text', foregroundColor: '#000000', padding: 1, tapHandlerData: { value: 'base' },
    };
    const fetchMock = jest.fn().mockResolvedValue({
        ok: true, json: async () => includedBase,
    });
    fetchMock.mockResolvedValueOnce({
        ok: true, json: async () => ({ ...includedOverrides, 'ios:source': includedOverrides.source }),
    });
    globalThis.fetch = fetchMock;
    jest.replaceProperty(Platform, 'OS', 'ios');

    const root = new ViewContent('include-root');
    ViewContent.configure({ apiKey: 'other-key', contentEnvironment: 'prod', basePath: 'https://other.test/content/' });
    const tapHandler = jest.fn();
    await act(async () => {
        renderer = create(<AppstentView viewContent={root} tapHandler={tapHandler} />);
        await root.refresh();
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
        'https://example.test/content/conformance/included-base',
        expect.objectContaining({
            headers: expect.objectContaining({ 'x-api-key': 'fixture-key', 'content-environment': 'qa' }),
        }),
    );

    const result = renderer.root.findAllByType(AppstentView).at(-1)?.props.viewContent as ViewContent;
    expect(result.type).toBe('text');
    expect(result.nodeId).toBe('base');
    expect(result.get('source')).toBe('ios-base-asset');
    expect(result.get('padding')).toBe(12);
    expect(result.get('tapHandlerName')).toBe('includedAction');
    expect(renderedText()).toEqual(['Wrapper override']);
    expect(StyleSheet.flatten(renderer.root.findByType(Text).props.style).color).toBe('#C0392B');
    const presses = new Set(renderer.root.findAll(node => typeof node.props.onPress === 'function')
        .map(node => node.props.onPress));
    expect(presses.size).toBe(1);
    act(() => presses.forEach(press => press()));
    expect(tapHandler).toHaveBeenCalledTimes(1);
    expect(tapHandler).toHaveBeenCalledWith({ value: 'base' });
});

test('stops remote include cycles within a document tree', async () => {
    await ViewContentCache.getInstance().clear();
    ViewContent.configure({
        apiKey: 'fixture-key', basePath: 'https://example.test/content/', automaticallyLoadDesignTokens: false,
    });
    const fetchMock = jest.fn().mockResolvedValueOnce({
        ok: true, json: async () => ({ type: 'vStack', views: [{ type: 'included', source: 'child' }] }),
    }).mockResolvedValueOnce({
        ok: true, json: async () => ({ type: 'included', source: 'root' }),
    });
    globalThis.fetch = fetchMock;

    const root = new ViewContent('root');
    await act(async () => {
        renderer = create(<AppstentView viewContent={root} />);
        await root.refresh();
    });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        'https://example.test/content/root', 'https://example.test/content/child',
    ]);
    expect(renderedText()).toEqual([]);
});

test('shows cached content while revalidating, refreshes it, and retains it on failure', async () => {
    await ViewContentCache.getInstance().clear();
    ViewContent.configure({
        apiKey: 'fixture-key', basePath: 'https://example.test/content/', automaticallyLoadDesignTokens: false,
    });
    const document = (text: string) => ({ ok: true, json: async () => ({ type: 'text', text }) });
    const fetchMock = jest.fn().mockResolvedValueOnce(document('Cached'));
    globalThis.fetch = fetchMock;
    await new ViewContent('lifecycle').refresh();

    let completeRefresh!: (value: unknown) => void;
    fetchMock.mockReturnValueOnce(new Promise(resolve => { completeRefresh = resolve; }));
    const states: ReturnType<typeof useViewContent>[] = [];
    function Host() {
        const state = useViewContent('lifecycle');
        states.push(state);
        return <AppstentView viewContent={state.viewContent} />;
    }
    await act(async () => { renderer = create(<Host />); });
    expect(states[0]).toMatchObject({ viewContent: null, isLoading: true });
    expect(states.at(-1)).toMatchObject({ isLoading: false, isRefreshing: true, cacheStatus: CacheStatus.CACHED });
    expect(renderedText()).toEqual(['Cached']);

    await act(async () => { completeRefresh(document('Fresh')); });
    expect(states.at(-1)).toMatchObject({ isRefreshing: false, cacheStatus: CacheStatus.UP_TO_DATE });
    expect(renderedText()).toEqual(['Fresh']);

    fetchMock.mockRejectedValueOnce(new Error('Offline'));
    await act(async () => { await states.at(-1)?.refresh(); });
    expect(states.at(-1)).toMatchObject({ error: new Error('Offline'), cacheStatus: CacheStatus.ERROR });
    expect(renderedText()).toEqual(['Fresh']);

    fetchMock.mockResolvedValueOnce(document('Recovered'));
    await act(async () => { await states.at(-1)?.refresh(); });
    expect(states.at(-1)).toMatchObject({ error: null, cacheStatus: CacheStatus.UP_TO_DATE });
    expect(renderedText()).toEqual(['Recovered']);
});

test('keeps the current host view when a request from the previous configuration finishes', async () => {
    await ViewContentCache.getInstance().clear();
    const config = {
        apiKey: 'fixture-key', basePath: 'https://example.test/content/', automaticallyLoadDesignTokens: false,
    };
    ViewContent.configure({ ...config, contentEnvironment: 'qa' });
    const document = (text: string) => ({ ok: true, json: async () => ({ type: 'text', text }) });
    let completeOldRequest!: (value: unknown) => void;
    globalThis.fetch = jest.fn()
        .mockReturnValueOnce(new Promise(resolve => { completeOldRequest = resolve; }))
        .mockResolvedValueOnce(document('Production'));
    function Host() {
        const { viewContent, isLoading } = useViewContent('same-document');
        return isLoading ? <Text>Loading</Text> : <AppstentView viewContent={viewContent} />;
    }

    await act(async () => { renderer = create(<Host />); });
    expect(renderedText()).toEqual(['Loading']);
    await act(async () => { ViewContent.configure({ ...config, contentEnvironment: 'prod' }); });
    expect(renderedText()).toEqual(['Production']);
    await act(async () => { completeOldRequest(document('QA')); });
    expect(renderedText()).toEqual(['Production']);
});

test('keeps legacy inline includes renderable and leaves a missing resolved source unset', () => {
    render({
        ...includedOverrides,
        includedContent: { type: 'text', text: 'Inline base' },
    });
    expect(renderedText()).toEqual(['Wrapper override']);
    const result = renderer.root.findAllByType(AppstentView).at(-1)?.props.viewContent as ViewContent;
    expect(result.get('source')).toBeUndefined();
});

const designTokenBasePath = 'https://example.test/content/';
const designTokenUrl = designTokenBasePath + '__appstent/design-tokens';
const designTokenConfig = { apiKey: 'token-test', basePath: designTokenBasePath, contentEnvironment: ' QA ' };
const tokenizedLabel = { type: 'text', text: 'Tokenized label', foregroundColor: '{theme.text}' };
const themeTokens = (color: string) => ({ theme: { text: { $type: 'color', $value: color } } });
const tokenResponse = (color: string) => new Response(JSON.stringify({
    designTokens: { active: true }, tokens: themeTokens(color),
}));
const labelColors = () => renderer.root.findAllByType(Text).map(label => StyleSheet.flatten(label.props.style)?.color);

test('shares environment tokens across document roots, remote includes and overlays', async () => {
    await ViewContentCache.getInstance().clear();
    ViewContent.configure(designTokenConfig);
    const documents: Record<string, ViewDescriptor> = {
        parent: { type: 'vStack', views: [{ type: 'included', source: 'child' }], overlayView: tokenizedLabel },
        child: tokenizedLabel,
        sibling: tokenizedLabel,
    };
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation(async url => url === designTokenUrl
        ? tokenResponse('#234567')
        : new Response(JSON.stringify(documents[String(url).slice(designTokenBasePath.length)])));
    const parent = new ViewContent('parent');
    const sibling = new ViewContent('sibling');
    ViewContent.configure({ apiKey: 'other-key', basePath: 'https://other.test/content/' });

    await act(async () => {
        renderer = create(<>
            <AppstentView viewContent={parent} />
            <AppstentView viewContent={sibling} />
        </>);
        await Promise.all([parent.refresh(), sibling.refresh()]);
    });

    const tokenCalls = fetchMock.mock.calls.filter(([url]) => url === designTokenUrl);
    expect(tokenCalls).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledWith(designTokenUrl, expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ 'x-api-key': 'token-test', 'content-environment': 'qa' }),
    }));
    expect(labelColors()).toEqual(['#234567', '#234567', '#234567']);
});

test('drops old environment tokens when an inline root changes configuration', async () => {
    ViewContent.configure(designTokenConfig);
    let resolveQA!: (value: Response) => void;
    const waitingForQA = new Promise<Response>(resolve => { resolveQA = resolve; });
    jest.spyOn(globalThis, 'fetch').mockImplementation((_url, options) =>
        new Headers(options?.headers).get('content-environment') === 'qa'
            ? waitingForQA
            : Promise.resolve(tokenResponse('#456789')),
    );

    await act(async () => { renderer = create(<AppstentView viewContent={tokenizedLabel} />); });
    expect(renderedText()).toEqual(['Tokenized label']);
    await act(async () => { ViewContent.configure({ ...designTokenConfig, contentEnvironment: 'prod' }); });
    expect(labelColors()).toEqual(['#456789']);
    await act(async () => { resolveQA(tokenResponse('#123456')); });
    expect(labelColors()).toEqual(['#456789']);
});

test('uses explicit tokens without fetching and supports opting out of automatic requests', async () => {
    ViewContent.configure(designTokenConfig);
    const fetchMock = jest.fn().mockResolvedValue(tokenResponse('#456789'));
    globalThis.fetch = fetchMock;
    const content = { type: 'vStack', views: [tokenizedLabel] };
    await act(async () => {
        renderer = create(<AppstentView viewContent={content} designTokens={themeTokens('#123456')} />);
    });
    expect(labelColors()).toEqual(['#123456']);
    expect(fetchMock).not.toHaveBeenCalled();

    await act(async () => {
        ViewContent.configure({ ...designTokenConfig, automaticallyLoadDesignTokens: false });
        renderer.update(<AppstentView viewContent={content} />);
    });
    expect(renderedText()).toEqual(['Tokenized label']);
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(ViewContent.fetchActiveDesignTokens()).resolves.toEqual({
        contentEnvironment: 'qa', designTokens: { active: true }, tokens: themeTokens('#456789'),
    });
});

test('renders without active tokens and preserves the HTTP error for explicit fetches', async () => {
    ViewContent.configure(designTokenConfig);
    const fetchMock = jest.fn().mockResolvedValue({
        ok: false, status: 404, text: async () => '{"message":"No active design tokens configured"}',
    });
    globalThis.fetch = fetchMock;

    await act(async () => { renderer = create(<AppstentView viewContent={tokenizedLabel} />); });
    expect(renderedText()).toEqual(['Tokenized label']);
    await act(async () => { renderer.unmount(); });
    await act(async () => { renderer = create(<AppstentView viewContent={tokenizedLabel} />); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await expect(ViewContent.fetchActiveDesignTokens()).rejects.toMatchObject({
        name: 'ViewContentRequestError', status: 404, contentEnvironment: 'qa', url: designTokenUrl,
    });
});
