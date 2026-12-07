import React from 'react';
import { Image, I18nManager, Linking, Platform, StyleSheet, Text, UIManager, View } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import Video from 'react-native-video';
import { WebView } from 'react-native-webview';
import LinearGradient from 'react-native-linear-gradient';
import { MaterialIcons } from '@react-native-vector-icons/material-icons';
import { Circle } from 'react-native-svg';
import { SFSymbol } from 'react-native-sfsymbols';
import { AppstentView, ContentFormatUtil, type ViewDescriptor } from '../src';
// Unmodified fixtures from AppstentAuthor/Audits/fixtures.
import mediaFlags from './fixtures/media-flags.json';
import textAlignment from './fixtures/text-alignment.json';
import imageUnframedFit from './fixtures/image-unframed-fit.json';
import imageBoundedFitFill from './fixtures/image-bounded-fit-fill.json';

jest.mock('@react-native-async-storage/async-storage', () =>
    require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('react-native-linear-gradient', () => 'LinearGradient');
jest.mock('react-native-video', () => 'Video');
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
jest.mock('@react-navigation/native', () => ({ useNavigation: jest.fn() }));
jest.mock('@react-navigation/native-stack', () => ({ createNativeStackNavigator: jest.fn() }));
jest.mock('@react-navigation/bottom-tabs', () => ({ createBottomTabNavigator: jest.fn() }));

let renderer: ReactTestRenderer | undefined;

function render(viewContent: ViewDescriptor, props: Partial<React.ComponentProps<typeof AppstentView>> = {}) {
    let tree!: ReactTestRenderer;
    const element = <AppstentView viewContent={viewContent} {...props} />;
    act(() => {
        if (renderer) renderer.update(element);
        else renderer = create(element);
        tree = renderer;
    });
    return tree.root;
}

afterEach(() => {
    act(() => renderer?.unmount());
    renderer = undefined;
    jest.restoreAllMocks();
});

test('renders the shared video fixture with canonical flags, preserving false values over aliases', () => {
    const root = render({
        ...mediaFlags,
        url: 'https://example.com/legacy.mp4',
        autoPlay: true,
        muted: false,
        loop: false,
        controls: true,
    });
    const video = root.findByType(Video);
    expect(video.props).toMatchObject({
        source: { uri: mediaFlags.source },
        paused: true,
        muted: true,
        repeat: true,
        controls: false,
        resizeMode: 'contain',
    });
    expect(root.findAllByType(View).map(view => StyleSheet.flatten(view.props.style)))
        .toContainEqual(expect.objectContaining({ width: 320, height: 180 }));
});

test('renders legacy video aliases and schema defaults, and resolves platform-local resources', () => {
    let root = render({ type: 'video', url: 'https://example.com/legacy.mp4', autoPlay: true, muted: true, loop: true, controls: true });
    expect(root.findByType(Video).props).toMatchObject({
        source: { uri: 'https://example.com/legacy.mp4' }, paused: false, muted: true, repeat: true, controls: true,
    });
    expect(render({ type: 'video', url: 'https://example.com/legacy.mp4' }).findByType(Video).props.controls)
        .toBe(true);

    const local = { type: 'video', sourceType: 'local', source: 'demo.mp4', scalingMode: 'scaledToFill' };
    jest.replaceProperty(Platform, 'OS', 'ios');
    root = render(local);
    expect(root.findByType(Video).props).toMatchObject({
        source: { uri: 'demo', type: 'mp4' }, controls: false, resizeMode: 'cover',
    });

    jest.replaceProperty(Platform, 'OS', 'android');
    expect(render(local).findByType(Video).props.source).toEqual({ uri: 'demo' });
});

test('renders remote and embedded web sources and honors the active platform alias', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const root = render({
        type: 'webView',
        source: 'https://example.com/base',
        'android:url': 'https://example.com/android',
        'ios:source': 'https://example.com/ios',
    });
    expect(root.findByType(WebView).props.source).toEqual({ uri: 'https://example.com/android' });
    expect(StyleSheet.flatten(root.findByType(WebView).props.containerStyle)).toMatchObject({ alignSelf: 'stretch' });
    expect(render({
        type: 'webView',
        sourceType: 'embedded',
        source: '<p>Embedded</p>',
        url: 'https://example.com/legacy',
    }).findByType(WebView).props.source).toEqual({ html: '<p>Embedded</p>' });
});

test('sizes the shared unframed system image from its available width', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const root = render(imageUnframedFit);
    const symbol = root.findAllByType(View).find(node => node.props.onLayout);
    expect(StyleSheet.flatten(symbol?.props.style)).toMatchObject({ width: '100%', aspectRatio: 1 });
    act(() => symbol?.props.onLayout({ nativeEvent: { layout: { width: 216, height: 216 } } }));
    expect(root.findByType(MaterialIcons).props).toMatchObject({ name: 'photo', size: 216 });
});

test('renders the Showcase control icons with Material equivalents on Android', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const root = render({
        type: 'hStack',
        views: ['slider.horizontal.3', 'play.rectangle.fill', 'rectangle.grid.2x2.fill'].map(source => ({
            type: 'image', sourceType: 'system', source, width: 24, height: 24,
        })),
    });
    expect(root.findAllByType(MaterialIcons).map(icon => icon.props.name)).toEqual(['tune', 'smart-display', 'grid-view']);
});

test('preserves the shared fit and fill image frames and crops a non-square fill', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const root = render(imageBoundedFitFill);
    const frames = root.findAllByType(View).map(node => StyleSheet.flatten(node.props.style));
    expect(frames).toEqual(expect.arrayContaining([
        expect.objectContaining({ width: 140, height: 140, backgroundColor: '#E8EEF9' }),
        expect.objectContaining({ width: 140, height: 140, backgroundColor: '#FADBD8' }),
    ]));
    expect(root.findAllByType(MaterialIcons).map(icon => icon.props.size)).toEqual([140, 140]);

    const wide = {
        ...imageBoundedFitFill,
        views: imageBoundedFitFill.views.map(view => ({ ...view, width: 160, height: 100 })),
    };
    expect(render(wide).findAllByType(MaterialIcons).map(icon => icon.props.size)).toEqual([100, 160]);
});

test('selects native SF Symbols and their scale mode when the iOS renderer is linked', () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const hasManager = jest.spyOn(UIManager, 'hasViewManagerConfig').mockReturnValue(true);
    const root = render({
        ...imageUnframedFit,
        'ios:source': 'photo.on.rectangle.angled',
        'android:source': 'photo-library',
        scalingMode: 'scaledToFill',
    });
    expect(hasManager).toHaveBeenCalledWith('RNSfsymbols');
    expect(root.findByType(SFSymbol).props).toMatchObject({
        name: 'photo.on.rectangle.angled',
        resizeMode: 'cover',
    });
});

test('uses host assets for local and system images and preserves a remote image aspect ratio', () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const resolveAssetSource = Image.resolveAssetSource;
    jest.spyOn(Image, 'resolveAssetSource').mockImplementation(source => typeof source === 'number'
        ? { uri: 'bundled-banner', width: 300, height: 100, scale: 1 }
        : resolveAssetSource(source));
    const resolveImageSource = jest.fn().mockImplementation(
        (source, kind) => kind === 'local' && source === 'banner' ? 7 : undefined,
    );
    const root = render({
        type: 'vStack',
        views: [
            { type: 'image', sourceType: 'dynamic', source: 'hero', contentMode: 'aspectFill' },
            { type: 'image', sourceType: 'remote', source: 'https://example.com/image.png',
                scalingMode: 'scaledToFit', contentMode: 'aspectFill' },
            { type: 'image', sourceType: 'dynamic_system', source: 'icon', width: 24 },
        ],
    }, {
        resolveImageSource,
        customDataProvider: { stringForFieldName: field => field === 'hero' ? 'banner' : 'photo' },
    });
    expect(resolveImageSource).toHaveBeenCalledWith('banner', 'local');
    expect(resolveImageSource).toHaveBeenCalledWith('photo', 'system');
    expect(root.findByType(MaterialIcons).props.name).toBe('photo');

    const [local, remote] = root.findAllByType(Image);
    expect(local.props).toMatchObject({ source: 7, resizeMode: 'cover' });
    expect(StyleSheet.flatten(local.props.style)).toMatchObject({ width: '100%', aspectRatio: 3 });
    expect(remote.props.resizeMode).toBe('contain');
    act(() => remote.props.onLoad({ nativeEvent: { source: { width: 640, height: 360 } } }));
    expect(StyleSheet.flatten(remote.props.style).aspectRatio).toBeCloseTo(16 / 9);
});

test('applies the shared text alignment frame and follows logical alignment in RTL', () => {
    const root = render(textAlignment);
    expect(StyleSheet.flatten(root.findByType(Text).props.style).textAlign).toBe('center');
    expect(root.findAllByType(View).map(view => StyleSheet.flatten(view.props.style)))
        .toContainEqual(expect.objectContaining({ width: 280, height: 56, backgroundColor: '#E8EEF9' }));

    jest.replaceProperty(I18nManager, 'isRTL', true);
    const trailing = render({ ...textAlignment, textAlignment: 'trailing', textAlign: 'right' }).findByType(Text);
    expect(StyleSheet.flatten(trailing.props.style).textAlign).toBe('left');
});

test('renders typography, nested inline Markdown and dynamic values across an inline include', () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const label = {
        type: 'text', text: 'fallback', previewText: 'preview', dynamicText: 'heading', isMarkdown: true,
        font: 'AppstentCustomFont', fontSize: 23, fontWeight: 'semibold', lineLimit: 2,
        foregroundColor: '#80123456', textEmphasis: ['underline'],
    };
    const root = render({ type: 'included', includedContent: label }, {
        customDataProvider: {
            stringForFieldName: () => '# **Bold *and italic***\n[Link](https://example.com) `code`',
        },
    });

    const [text, bold, italic, link, code] = root.findAllByType(Text);
    expect(text.props.numberOfLines).toBe(2);
    expect(text.props.style).toMatchObject({
        fontFamily: 'AppstentCustomFont', fontSize: 23, fontWeight: '600',
        textDecorationLine: 'underline', color: '#12345680',
    });
    expect(text.props.children).toEqual(expect.arrayContaining(['# ', '\n']));
    expect(bold.props.style.fontWeight).toBe('bold');
    expect(italic.props.style.fontStyle).toBe('italic');
    expect(code.props.children).toBe('code');
    expect(link.props.accessibilityRole).toBe('link');
    act(() => link.props.onPress());
    expect(openURL).toHaveBeenCalledWith('https://example.com');

    const headline = render({ ...label, font: 'headline', fontSize: undefined, fontWeight: undefined, isMarkdown: false })
        .findByType(Text);
    expect(headline.props.style).toMatchObject({ fontSize: 17, fontWeight: 'bold' });
    expect(headline.props.children).toBe('preview');
});

test('renders gradient endpoints, schema defaults, and single-color gradients', () => {
    const colors = ['#f00', '#00f'];
    const root = render({ type: 'gradientView', colors, startPoint: 'topLeading', endPoint: 'bottomTrailing' });
    expect(root.findByType(LinearGradient).props).toMatchObject({
        colors, start: { x: 0, y: 0 }, end: { x: 1, y: 1 },
    });
    expect(render({ type: 'gradientView', colors }).findByType(LinearGradient).props).toMatchObject({
        start: { x: 0, y: 0.5 }, end: { x: 1, y: 0.5 },
    });
    const solid = render({ type: 'gradientView', colors: ['#80123456'] });
    expect(solid.findAllByType(LinearGradient)).toHaveLength(0);
    expect(solid.findAllByType(View).some(view => StyleSheet.flatten(view.props.style)?.backgroundColor === '#12345680'))
        .toBe(true);
    expect(ContentFormatUtil.unitPointFromString('zero')).toEqual({ x: 0, y: 0 });
    expect(ContentFormatUtil.unitPointFromString('unknown')).toBeUndefined();
});

test('renders linear progress with dynamic values, labels, tint, and bounds', () => {
    const descriptor = {
        type: 'progressView', label: 'Upload', dynamicProgress: 'bytes', dynamicValueLabel: 'status',
        progress: 20, total: 200, currentValueLabel: 'Pending', progressTintColor: '#345678',
        labelColor: '#112233', valueLabelColor: '#445566',
    };
    const root = render({ type: 'vStack', views: [descriptor] }, {
        customDataProvider: { stringForFieldName: field => field === 'bytes' ? '120' : 'Uploading' },
    });
    expect(root.findAllByType(Text).map(node => [node.props.children, StyleSheet.flatten(node.props.style).color]))
        .toEqual([['Upload', '#112233'], ['Uploading', '#445566']]);
    const progressBar = root.findAllByType(View).find(node => node.props.accessibilityRole === 'progressbar');
    expect(progressBar?.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 60, text: 'Uploading' });
    expect(progressBar?.findAllByType(View).at(-1)?.props.style).toMatchObject({ width: '60%', backgroundColor: '#345678' });

    const capped = render({ ...descriptor, progress: 300, labelsHidden: true });
    expect(capped.findAllByType(Text)).toHaveLength(0);
    expect(capped.findAllByType(View).find(node => node.props.accessibilityRole === 'progressbar')
        ?.props.accessibilityValue.now).toBe(100);
});

test('renders circular progress proportional to the value and uses an empty track at zero', () => {
    const descriptor = {
        schemaVersion: '1.0.0', type: 'progressView', progressType: 'circular',
        label: 'Download', progress: 25, total: 50,
    };
    const circles = render(descriptor).findAllByType(Circle);
    expect(circles).toHaveLength(2);
    const arc = circles[1].props;
    expect(arc.strokeDashoffset).toBeCloseTo(arc.strokeDasharray[0] / 2);
    expect(render({ ...descriptor, progress: 0 }).findAllByType(Circle)).toHaveLength(1);
});

test.each(['linear', 'circular'])('keeps %s progress indeterminate while its total is zero', progressType => {
    const descriptor = { type: 'progressView', progressType, progress: 25, total: 0 };
    const bar = (root: ReturnType<typeof render>) => root.findAllByType(View)
        .find(node => node.props.accessibilityRole === 'progressbar');
    expect(bar(render(descriptor))?.props.accessibilityState.busy).toBe(true);
    expect(bar(render({ ...descriptor, total: 50 }))?.props).toMatchObject({
        accessibilityState: { busy: false },
        accessibilityValue: { now: 50 },
    });
});
