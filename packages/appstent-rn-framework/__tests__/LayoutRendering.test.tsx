import React from 'react';
import { FlatList, Image, Platform, ScrollView, SectionList, StyleSheet, Text, View } from 'react-native';
import { act, create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import { AppstentView, type ViewDescriptor } from '../src';
// Unmodified fixtures from AppstentAuthor/Audits/fixtures.
import arrangedStacks from './fixtures/arranged-stacks-finite-bounds.json';
import horizontalGrid from './fixtures/bounded-horizontal-grid.json';
import verticalGrid from './fixtures/bounded-vertical-grid.json';
import fill from './fixtures/fill-modifier-sizing.json';
import frameBackground from './fixtures/frame-background-order.json';
import gridBounds from './fixtures/grid-item-bounds.json';
import intrinsicStacks from './fixtures/intrinsic-stacks.json';
import listStyles from './fixtures/list-styles.json';
import listViewport from './fixtures/list-viewport-sizing.json';
import relativeSize from './fixtures/relative-sizing.json';
import stackSpacing from './fixtures/stack-spacing.json';
import layeredStack from './fixtures/z-stack-child-sizing.json';

jest.mock('@react-native-async-storage/async-storage', () =>
    require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-video', () => 'Video');
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
jest.mock('@react-navigation/native', () => ({ useNavigation: jest.fn() }));
jest.mock('@react-navigation/native-stack', () => ({ createNativeStackNavigator: jest.fn() }));
jest.mock('@react-navigation/bottom-tabs', () => ({ createBottomTabNavigator: jest.fn() }));

let renderer: ReactTestRenderer;

function render(viewContent: ViewDescriptor, designTokens?: React.ComponentProps<typeof AppstentView>['designTokens']) {
    act(() => { renderer = create(<AppstentView viewContent={viewContent} designTokens={designTokens} />); });
    return renderer.root;
}

const styleOf = (view: ReactTestInstance) => StyleSheet.flatten(view.props.style) ?? {};
const stylesOf = (root: ReactTestInstance) => root.findAllByType(View).map(styleOf);

afterEach(() => { act(() => renderer?.unmount()); });

test('uses native gaps and preserves intrinsic stack axes', () => {
    expect(stylesOf(render(stackSpacing))).toContainEqual(expect.objectContaining({ gap: 16, alignItems: 'flex-start' }));
});

test('leaves unarranged nested stacks content-sized', () => {
    const styles = stylesOf(render(intrinsicStacks));
    expect(styles).toContainEqual(expect.objectContaining({ flexDirection: 'row', gap: 8 }));
    expect(styles).toContainEqual(expect.objectContaining({ flexDirection: 'column', gap: 6 }));
    expect(styles.every(style => style.width == null && style.height == null && style.flexGrow == null)).toBe(true);
});

test('passes explicit frame bounds through to arranged stacks', () => {
    const styles = stylesOf(render(arrangedStacks));
    expect(styles).toEqual(expect.arrayContaining([
        expect.objectContaining({ width: 300 }),
        expect.objectContaining({ height: 160 }),
        expect.objectContaining({ flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch' }),
        expect.objectContaining({ flexDirection: 'column', justifyContent: 'space-between', flexGrow: 1 }),
    ]));
});

test.each([
    [relativeSize, { width: '50%', height: '25%', backgroundColor: '#FCF3CF' }],
    [frameBackground, { width: 280, height: 72, backgroundColor: '#DCE7FF', borderRadius: 10 }],
    [fill, { width: '100%', height: '100%', backgroundColor: '#D6EAF8' }],
] as const)('applies sizing to the same bounds as the background for fixture %#', (fixture, expected) => {
    expect(stylesOf(render(fixture))).toContainEqual(expect.objectContaining(expected));
});

test('places the independent Z-stack layers at the trailing and bottom edges of their measured union', () => {
    const root = render(layeredStack);
    const layers = root.findAllByType(View).filter(view => view.props.onLayout);
    const measure = (view: ReactTestInstance, width: number, height: number) => view.props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width, height } },
    });
    act(() => {
        measure(layers[0], 240, 120);
        measure(layers[1], 50, 32);
    });
    expect(stylesOf(root)).toContainEqual(expect.objectContaining({ width: 240, height: 120 }));
    expect(layers.map(styleOf)).toEqual([
        expect.objectContaining({ position: 'absolute', start: 0, top: 0 }),
        expect.objectContaining({ position: 'absolute', start: 190, top: 88 }),
    ]);
    expect(root.findAllByType(Text).map(text => text.props.children)).toEqual(['Background', 'Badge']);
});

test('proposes the available viewport to a scrolling Z-stack layer', () => {
    const root = render({
        type: 'zStack', backgroundColor: '#F7F9FC', views: [
            { type: 'gradientView' },
            { type: 'vStack', scrollable: true, views: [{ type: 'text', text: 'Sign in' }] },
        ],
    });
    expect(stylesOf(root)).toContainEqual(expect.objectContaining({
        backgroundColor: '#F7F9FC', width: '100%', height: '100%',
    }));
    expect(stylesOf(root)).toContainEqual(expect.objectContaining({
        position: 'absolute', start: 0, end: 0, top: 0, bottom: 0,
    }));
});

test('preserves nested content size along the scroll direction', () => {
    const root = render({
        type: 'vStack', scrollable: true, views: [{
            type: 'vStack', backgroundColor: '#F7F9FC', views: [
                { type: 'text', text: 'Welcome to Appstent', backgroundColor: '#EEEEEE', font: 'title' },
            ],
        }],
    });
    expect(stylesOf(root)).toEqual(expect.arrayContaining([
        expect.objectContaining({ backgroundColor: '#F7F9FC', flexShrink: 0 }),
        expect.objectContaining({ backgroundColor: '#EEEEEE', flexShrink: 0 }),
    ]));
});

test('sizes carousel images from the finite height when nested cards have no width', () => {
    const remoteImage = {
        type: 'image', sourceType: 'remote', source: 'https://example.com/card.png', clipShape: 'circle',
    };
    const root = render({
        type: 'hStack', scrollable: true, height: 150, padding: 4, views: [
            {
                type: 'vStack', alignment: 'center', padding: 6, views: [
                    remoteImage, { type: 'text', text: 'Sample Item', fontSize: 12 },
                ],
            },
            { ...remoteImage, width: 80 },
            { ...remoteImage, height: 48 },
        ],
    });
    const [intrinsicImage, fixedWidthImage, fixedHeightImage] = root.findAllByType(Image);
    const imageBox = root.findAllByType(View).find(view => view.props.onLayout);
    expect(imageBox).toBeDefined();
    expect(styleOf(imageBox!)).toMatchObject({
        width: undefined, height: 130, aspectRatio: 1, maxHeight: '100%', flexShrink: 1,
    });
    expect(styleOf(intrinsicImage)).toMatchObject({
        position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
    });
    act(() => intrinsicImage.props.onLoad({ nativeEvent: { source: { width: 300, height: 200 } } }));
    expect(styleOf(imageBox!)).toMatchObject({ width: undefined, height: 130, aspectRatio: 1.5 });
    act(() => imageBox!.props.onLayout({ nativeEvent: { layout: { width: 195, height: 112 } } }));
    expect(styleOf(imageBox!)).toMatchObject({ width: 168, height: 130 });
    expect(styleOf(intrinsicImage)).toMatchObject({ width: '100%', height: '100%' });
    act(() => imageBox!.props.onLayout({ nativeEvent: { layout: { width: 168, height: 130 } } }));
    expect(styleOf(imageBox!)).toMatchObject({ width: undefined, height: 130, aspectRatio: 1.5 });
    expect(styleOf(fixedWidthImage)).toMatchObject({ width: 80, height: undefined });
    expect(styleOf(fixedHeightImage)).toMatchObject({ width: undefined, height: 48 });
});

test.each(['android', 'ios'] as const)('keeps shadowed cards intrinsic inside a scroll on %s', platform => {
    const originalPlatform = Platform.OS;
    try {
        Platform.OS = platform;
        const root = render({
            type: 'vStack', scrollable: true, views: [{
                type: 'vStack', backgroundColor: '#FFFFFF', cornerRadius: 16, padding: 16,
                shadow: { radius: 8 }, views: [{ type: 'text', text: 'How to use this demo account' }],
            }, {
                type: 'vStack', backgroundColor: '#EEEEEE', height: 160,
                shadow: { radius: 8 }, views: [{ type: 'text', text: 'Fixed card' }],
            }],
        });
        const cardStyles = stylesOf(root);
        expect(cardStyles.find(style => style.backgroundColor === '#FFFFFF')).toEqual(
            expect.objectContaining({ padding: 16, borderRadius: 16, flexShrink: 1 }));
        expect(cardStyles.find(style => style.backgroundColor === '#FFFFFF')?.flexGrow).toBeUndefined();
        expect(cardStyles.find(style => style.backgroundColor === '#EEEEEE')?.flexGrow).toBe(1);
    } finally {
        Platform.OS = originalPlatform;
    }
});

test.each([
    [verticalGrid, false, 'width', 154, 320, 240],
    [horizontalGrid, true, 'height', 84, 320, 180],
] as const)('allocates equal tracks inside the bounded grid viewport %#', (fixture, horizontal, axis, size, width, height) => {
    const root = render(fixture);
    expect(root.findByType(ScrollView).props.horizontal).toBe(horizontal);
    expect(stylesOf(root)).toContainEqual(expect.objectContaining({ width, height }));
    expect(stylesOf(root).filter(style => style[axis] === size)).toHaveLength(4);
});

test('allocates fixed, flexible and adaptive tracks independently', () => {
    const root = render(gridBounds);
    const tracks = () => stylesOf(root).filter(style => style.alignItems === 'center')
        .map(style => style.width).filter(width => typeof width === 'number' && width < 300);
    expect(tracks()).toEqual([72, 116, 96]);
    act(() => root.findByType(ScrollView).props.onLayout({ nativeEvent: { layout: { width: 360, height: 240 } } }));
    expect(tracks()).toEqual([72, 120, 72]);
});

test('keeps the list viewport separate from its section and rows', () => {
    const root = render(listViewport);
    expect(stylesOf(root)).toContainEqual(expect.objectContaining({ width: 320, height: 240 }));
    expect(root.findByType(SectionList).props.sections).toEqual([
        { key: 'primary-section', title: 'Section', data: listViewport.sections[0].views },
    ]);
});

test('supports each semantic list presentation including legacy names on empty lists', () => {
    const lists = render(listStyles).findAllByType(FlatList).map(styleOf);
    expect(lists).toHaveLength(5);
    expect(lists[1].backgroundColor).toBeDefined();
    expect(lists[1].backgroundColor).not.toBe(lists[3].backgroundColor);
    expect(lists[2].marginHorizontal).toBe(12);
    expect(lists[4]).toMatchObject({ marginHorizontal: 12, backgroundColor: lists[3].backgroundColor });
});

test('applies modifiers and inherits token aliases through includes and overlays', () => {
    const root = render({
        type: 'included',
        includedContent: {
            type: 'text', text: 'Base', width: '{space.frame}', height: 72, padding: '{space.inset}',
            backgroundColor: '{color.alias}', foregroundColor: '{color.missing}',
            cornerRadius: 10, borderColor: '{color.alias}', borderWidth: 2, alignment: 'bottomTrailing',
            overlayView: { type: 'text', text: 'Overlay', fontSize: '{space.inset}', foregroundColor: '{color.alias}' },
            overlay_view: { type: 'text', text: 'Legacy overlay' },
        },
    }, {
        space: { frame: { $value: '280dp' }, inset: { $value: 12 } },
        color: { alias: { $value: '{color.surface}' }, surface: { $value: '#DCE7FF' } },
    });
    const [base, overlay] = root.findAllByType(Text);
    expect(base.props.style.color).toBeUndefined();
    expect(overlay.props.children).toBe('Overlay');
    expect(overlay.props.style).toMatchObject({ fontSize: 12, color: '#DCE7FF' });
    expect(stylesOf(root)).toEqual(expect.arrayContaining([
        expect.objectContaining({ width: 280, height: 72 }),
        expect.objectContaining({ padding: 12, borderRadius: 10, backgroundColor: '#DCE7FF' }),
        expect.objectContaining({ position: 'absolute', borderWidth: 2 }),
        expect.objectContaining({ position: 'absolute', alignItems: 'flex-end', justifyContent: 'flex-end' }),
    ]));
});

test('ignores unresolved or cyclic references and disables relative sizing along the scroll axis', () => {
    const root = render({
        type: 'vStack', scrollable: true, height: 100, width: '{broken.a}', spacing: '{broken.b}', views: [
            { type: 'text', text: 'Row', height: 24, percentHeight: 0.5, fillMaxHeight: true },
        ],
    }, { broken: { a: { $value: '{broken.b}' }, b: { $value: '{broken.a}' } } });
    expect(root.findByType(ScrollView).props.contentContainerStyle).toMatchObject({ gap: 0 });
    expect(stylesOf(root)).toContainEqual(expect.objectContaining({ height: 24 }));
    expect(styleOf(root.findAllByType(View)[0]).width).toBe('100%');
});

test('clips a rectangular circle frame to its shorter axis while leaving border and overlay outside', () => {
    const root = render({
        type: 'text', text: 'Round', width: 160, height: 72, clipShape: 'circle', cornerRadius: 4,
        backgroundColor: '#123456', borderColor: '#000', overlayView: { type: 'text', text: 'Label' },
    });
    const frame = root.findAllByType(View).find(view => view.props.onLayout);
    act(() => frame?.props.onLayout({ nativeEvent: { layout: { width: 160, height: 72 } } }));
    expect(stylesOf(root)).toEqual(expect.arrayContaining([
        expect.objectContaining({ width: 72, height: 72, left: 44, top: 0, borderRadius: 36, overflow: 'hidden' }),
        expect.objectContaining({ width: 160, height: 72, left: -44, top: 0 }),
        expect.objectContaining({ borderColor: '#000', borderWidth: 1, position: 'absolute' }),
    ]));
});

test('lets an unframed spacer consume remaining finite stack space', () => {
    const root = render({ type: 'hStack', views: [
        { type: 'text', text: 'A' }, { type: 'spacer', minLength: 16 }, { type: 'text', text: 'B' },
    ] });
    expect(stylesOf(root)).toEqual(expect.arrayContaining([
        expect.objectContaining({ width: '100%' }),
        expect.objectContaining({ flexGrow: 1, minWidth: 16 }),
    ]));
});

test('passes the finite host bounds through a stack to fill children and unframed viewports', () => {
    const fixture = {
        type: 'vStack',
        views: [
            { type: 'text', text: 'Heading' },
            { type: 'text', text: 'Fill', fillModifier: 'fillMaxSize' },
            { type: 'list', views: [] },
        ],
    };
    const styles = stylesOf(render(fixture));
    expect(styles[0]).toMatchObject({ width: '100%', height: '100%' });
    expect(styles.filter(style => style.width === '100%' && style.flexGrow === 1)).toHaveLength(2);
});
