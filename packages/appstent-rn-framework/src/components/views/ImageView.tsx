import React, { useContext, useState } from 'react';
import {
    Image, Platform, StyleSheet, UIManager, View, type ImageProps, type ImageSourcePropType, type ImageStyle, type DimensionValue,
} from 'react-native';
import { MaterialIcons, type MaterialIconsIconName } from '@react-native-vector-icons/material-icons';
import glyphs from '@react-native-vector-icons/material-icons/glyphmaps/MaterialIcons.json';
import { SFSymbol } from 'react-native-sfsymbols';
import { ViewContent } from '../../ViewContent';
import { ContentDataContext } from '../../providers/ContentDataContext';
import { ContentAppearanceContext, useContentStyle } from '../../providers/ContentStyleContext';
import { ContentFrameContext, ContentLayoutContext } from '../ContentLayout';

interface ImageViewProps {
    viewContent: ViewContent;
}

const systemImageAliases = new Map<string, MaterialIconsIconName>([
    ['airplane', 'flight'],
    ['airplayaudio', 'airplay'],
    ['arrow.clockwise.circle', 'refresh'],
    ['arrow.left', 'arrow-back'],
    ['arrow.right', 'arrow-forward'],
    ['arrow.right.circle', 'arrow-circle-right'],
    ['arrow.triangle.2.circlepath.circle', 'sync'],
    ['arrow.triangle.branch', 'call-split'],
    ['arrow.up.arrow.down', 'swap-vert'],
    ['arrow.up.right', 'north-east'],
    ['bag', 'shopping-bag'],
    ['bell', 'notifications'],
    ['bell.badge', 'notifications-active'],
    ['book.closed', 'book'],
    ['building.2', 'business'],
    ['car', 'directions-car'],
    ['chart.bar', 'bar-chart'],
    ['checkmark', 'check'],
    ['checkmark.circle.fill', 'check-circle'],
    ['checkmark.seal', 'verified'],
    ['checkmark.shield', 'verified-user'],
    ['checkmark.square', 'check-box'],
    ['chevron.down', 'expand-more'],
    ['chevron.left', 'chevron-left'],
    ['chevron.left.forwardslash.chevron.right', 'code'],
    ['chevron.right', 'chevron-right'],
    ['circle.grid.2x2', 'apps'],
    ['clock', 'watch-later'],
    ['cube.box', 'inventory-2'],
    ['curlybraces.square', 'code'],
    ['doc.text', 'description'],
    ['doc.text.magnifyingglass', 'find-in-page'],
    ['ellipsis', 'more-horiz'],
    ['ellipsis.circle', 'more-horiz'],
    ['envelope', 'email'],
    ['exclamationmark.bubble', 'feedback'],
    ['exclamationmark.triangle', 'warning'],
    ['figure.mind.and.body', 'self-improvement'],
    ['figure.run', 'directions-run'],
    ['figure.strengthtraining.traditional', 'fitness-center'],
    ['figure.walk', 'directions-walk'],
    ['figure.walk.motion', 'directions-walk'],
    ['flame', 'local-fire-department'],
    ['fork.knife', 'restaurant'],
    ['fork.knife.circle', 'restaurant'],
    ['gear', 'settings'],
    ['gearshape', 'settings'],
    ['gift', 'card-giftcard'],
    ['globe', 'public'],
    ['hand.draw', 'gesture'],
    ['hanger', 'checkroom'],
    ['heart', 'favorite'],
    ['house', 'home'],
    ['info.circle', 'info'],
    ['leaf', 'eco'],
    ['link.circle', 'link'],
    ['list.bullet.rectangle', 'view-list'],
    ['magnifyingglass', 'search'],
    ['mappin.and.ellipse', 'location-on'],
    ['mappin.circle', 'location-on'],
    ['number', 'tag'],
    ['paintbrush.pointed', 'brush'],
    ['pawprint', 'pets'],
    ['person.2', 'group'],
    ['person.crop.circle', 'account-circle'],
    ['person.crop.circle.badge.checkmark', 'how-to-reg'],
    ['person.crop.circle.badge.plus', 'person-add-alt-1'],
    ['person.crop.square', 'account-box'],
    ['photo.on.rectangle.angled', 'photo-library'],
    ['play', 'play-arrow'],
    ['play.circle', 'play-circle'],
    ['play.rectangle', 'smart-display'],
    ['plus', 'add'],
    ['plus.circle', 'add-circle-outline'],
    ['qrcode', 'qr-code'],
    ['qrcode.viewfinder', 'qr-code-scanner'],
    ['questionmark.bubble', 'contact-support'],
    ['quote.bubble', 'format-quote'],
    ['rectangle.3.group', 'view-column'],
    ['rectangle.3.group.bubble.left', 'forum'],
    ['rectangle.grid.2x2', 'grid-view'],
    ['rectangle.stack', 'layers'],
    ['safari', 'explore'],
    ['shippingbox', 'inventory-2'],
    ['slider.horizontal.3', 'tune'],
    ['sparkles', 'auto-awesome'],
    ['speaker.slash', 'volume-off'],
    ['square.grid.2x2', 'grid-view'],
    ['square.stack.3d.up', 'layers'],
    ['square.text.square', 'article'],
    ['star.circle', 'stars'],
    ['suitcase', 'luggage'],
    ['sun.max', 'light-mode'],
    ['takeoutbag.and.cup.and.straw', 'takeout-dining'],
    ['textformat', 'text-fields'],
    ['textformat.size', 'format-size'],
    ['tray.full', 'inbox'],
    ['tshirt', 'checkroom'],
    ['wand.and.stars', 'auto-fix-high'],
    ['water.waves', 'waves'],
    ['wrench.and.screwdriver', 'handyman'],
]);

export const ImageView: React.FC<ImageViewProps> = ({ viewContent }) => {
    const { dataProvider, resolveImageSource } = useContext(ContentDataContext);
    const style = useContentStyle();
    const appearance = useContext(ContentAppearanceContext);
    const frame = useContext(ContentFrameContext);
    const proposal = useContext(ContentLayoutContext);
    const { width, height } = frame ?? { width: style.number(viewContent.get('width')),
        height: style.number(viewContent.get('height')) };
    // A percentage width inside a horizontal scroll can resolve against the
    // scroll content rather than the viewport. Size these images from height.
    const intrinsic = proposal.unboundedWidth === true && width === undefined && height === undefined;
    const heightLimit = intrinsic ? proposal.horizontalScrollHeight : undefined;
    const name = viewContent.get<string>('source', 'url');
    const sourceType = viewContent.get<string>('sourceType');
    if (!name) return null;

    const source = sourceType === 'dynamic' || sourceType === 'dynamic_system'
        ? dataProvider?.stringForFieldName(name)
        : name;
    if (!source) return null;

    const tintColor = style.color(viewContent.get('foregroundColor')) ?? appearance.foregroundColor;
    const scalingMode = viewContent.get<string>('scalingMode', 'contentMode');
    const resizeMode: ImageProps['resizeMode'] = scalingMode === 'scaledToFill' || scalingMode === 'aspectFill'
        ? 'cover'
        : scalingMode === 'scaleToFill' ? 'stretch' : 'contain';

    const system = sourceType === 'system' || sourceType === 'dynamic_system';
    const remote = sourceType === 'remote' ||
        ((sourceType === undefined || sourceType === 'dynamic') && /^https?:\/\//i.test(source));
    const resolved = remote ? undefined : resolveImageSource?.(source, system ? 'system' : 'local');

    if (system && resolved === undefined) {
        const symbolHeight = intrinsic ? (heightLimit ?? intrinsicPlaceholderSize) : height;
        const sizeLimit = intrinsic ? styles.intrinsicImage : undefined;
        if (Platform.OS === 'ios' && UIManager.hasViewManagerConfig('RNSfsymbols')) {
            return (
                <View style={[styles.symbol, imageFrame(width, symbolHeight, 1), sizeLimit]}>
                    <SFSymbol name={source} color={tintColor} resizeMode={resizeMode} style={styles.nativeSymbol} />
                </View>
            );
        }
        const symbolName = source.trim().toLowerCase();
        const nameWithoutFill = symbolName.replace(/\.fill$/, '');
        const icon = systemImageAliases.get(symbolName) ?? systemImageAliases.get(nameWithoutFill)
            ?? nameWithoutFill.replace(/_/g, '-');
        if (!Object.prototype.hasOwnProperty.call(glyphs, icon)) return null;
        return <SystemImage
            icon={icon as MaterialIconsIconName}
            width={width}
            height={symbolHeight}
            intrinsic={intrinsic}
            fill={resizeMode === 'cover'}
            color={tintColor}
        />;
    }

    const imageSource = resolved ?? { uri: source };
    return <SizedImage
        key={JSON.stringify(imageSource)}
        source={imageSource}
        width={width}
        height={height}
        intrinsic={intrinsic}
        heightLimit={heightLimit}
        resizeMode={resizeMode}
        tintColor={tintColor}
    />;
};

function imageFrame(
    width: DimensionValue | undefined, height: DimensionValue | undefined, aspectRatio: number,
): Pick<ImageStyle, 'width' | 'height' | 'aspectRatio'> {
    return {
        width: width ?? (height === undefined ? '100%' : undefined),
        height,
        aspectRatio: width === undefined || height === undefined ? aspectRatio : undefined,
    };
}

const intrinsicPlaceholderSize = 24;

function SizedImage({
    source, width, height, intrinsic, heightLimit, resizeMode, tintColor,
}: {
    source: ImageSourcePropType;
    width?: DimensionValue;
    height?: DimensionValue;
    intrinsic: boolean;
    heightLimit?: number;
    resizeMode: ImageProps['resizeMode'];
    tintColor?: string;
}) {
    const asset = Image.resolveAssetSource(source);
    const [loadedSize, setLoadedSize] = useState<{ width: number; height: number }>();
    const [measuredHeight, setMeasuredHeight] = useState<number>();
    const size = loadedSize ?? asset;
    const aspectRatio = size?.width && size.height ? size.width / size.height : 1;
    const preferredHeight = asset?.height || loadedSize?.height || heightLimit || intrinsicPlaceholderSize;
    const imageHeight = intrinsic ? Math.min(preferredHeight, heightLimit ?? Infinity) : height;
    // Yoga can calculate the aspect width before reserving height for a caption.
    // Keep the preferred height so later layouts can still give the image more space.
    const imageWidth = intrinsic && measuredHeight !== undefined &&
        typeof imageHeight === 'number' && measuredHeight < imageHeight
        ? measuredHeight * aspectRatio : width;
    const frame = imageFrame(imageWidth, imageHeight, aspectRatio);
    const image = (
        <Image
            source={source}
            resizeMode={resizeMode}
            tintColor={tintColor}
            style={intrinsic ? styles.fillImage : [styles.image, frame]}
            onLoad={({ nativeEvent }) => {
                const size = nativeEvent.source;
                if (size?.width > 0 && size.height > 0) {
                    setLoadedSize(previous => previous?.width === size.width && previous.height === size.height
                        ? previous : { width: size.width, height: size.height });
                }
            }}
        />
    );
    if (!intrinsic) return image;

    // Let Yoga size the box in flow, then paint into its final bounds. The
    // native image otherwise retains the preferred height when the box shrinks.
    return (
        <View
            style={[styles.image, styles.intrinsicImage, styles.shrinkableImage, frame]}
            onLayout={({ nativeEvent }) => setMeasuredHeight(nativeEvent.layout.height)}
        >
            {image}
        </View>
    );
}

function SystemImage({
    icon, width, height, intrinsic, fill, color,
}: {
    icon: MaterialIconsIconName;
    width?: DimensionValue;
    height?: DimensionValue;
    intrinsic: boolean;
    fill: boolean;
    color?: string;
}) {
    const [layout, setLayout] = useState<{ width: number; height: number }>();
    const frameWidth = typeof width === 'number' ? width : layout?.width ?? (typeof height === 'number' ? height : 0);
    const frameHeight = intrinsic ? layout?.height ?? 0
        : typeof height === 'number' ? height : layout?.height ?? (typeof width === 'number' ? width : 0);
    const size = fill ? Math.max(frameWidth, frameHeight) : Math.min(frameWidth, frameHeight);
    return (
        <View
            style={[styles.symbol, imageFrame(width, height, 1), intrinsic && styles.intrinsicImage]}
            onLayout={({ nativeEvent }) => setLayout(nativeEvent.layout)}
        >
            {size > 0 && <MaterialIcons
                name={icon}
                color={color}
                size={size}
                allowFontScaling={false}
                style={[styles.glyph, { width: size, lineHeight: size }]}
            />}
        </View>
    );
}

const styles = StyleSheet.create({
    image: { alignSelf: 'center' },
    // Let the stack reserve room for siblings such as captions.
    intrinsicImage: { maxHeight: '100%' },
    shrinkableImage: { flexShrink: 1 },
    fillImage: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
    symbol: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    nativeSymbol: StyleSheet.absoluteFillObject,
    glyph: { includeFontPadding: false, flexShrink: 0, textAlign: 'center' },
});
