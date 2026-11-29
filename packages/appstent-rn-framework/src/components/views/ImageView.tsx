import React, { useContext, useState } from 'react';
import {
    Image, Platform, StyleSheet, UIManager, View, type ImageProps, type ImageSourcePropType, type ImageStyle,
} from 'react-native';
import { MaterialIcons, type MaterialIconsIconName } from '@react-native-vector-icons/material-icons';
import glyphs from '@react-native-vector-icons/material-icons/glyphmaps/MaterialIcons.json';
import { SFSymbol } from 'react-native-sfsymbols';
import { ViewContent } from '../../ViewContent';
import { ContentDataContext } from '../../providers/ContentDataContext';
import { ContentFormatUtil } from '../../utils/ContentFormatUtil';

interface ImageViewProps {
    viewContent: ViewContent;
}

const systemImageAliases = new Map<string, MaterialIconsIconName>([
    ['arrow.left', 'arrow-back'],
    ['arrow.right', 'arrow-forward'],
    ['checkmark', 'check'],
    ['checkmark.circle.fill', 'check-circle'],
    ['chevron.left', 'chevron-left'],
    ['chevron.right', 'chevron-right'],
    ['gear', 'settings'],
    ['gearshape', 'settings'],
    ['globe', 'public'],
    ['heart', 'favorite'],
    ['house', 'home'],
    ['info.circle', 'info'],
    ['magnifyingglass', 'search'],
    ['play', 'play-arrow'],
    ['plus', 'add'],
    ['plus.circle', 'add-circle-outline'],
    ['qrcode', 'qr-code'],
    ['qrcode.viewfinder', 'qr-code-scanner'],
]);

export const ImageView: React.FC<ImageViewProps> = ({ viewContent }) => {
    const { dataProvider, resolveImageSource } = useContext(ContentDataContext);
    const name = viewContent.get<string>('source', 'url');
    const sourceType = viewContent.get<string>('sourceType');
    if (!name) return null;

    const source = sourceType === 'dynamic' || sourceType === 'dynamic_system'
        ? dataProvider?.stringForFieldName(name)
        : name;
    if (!source) return null;

    const width = ContentFormatUtil.literalNumber(viewContent.get('width'));
    const height = ContentFormatUtil.literalNumber(viewContent.get('height'));
    const tintColor = ContentFormatUtil.colorFromString(viewContent.get('foregroundColor'));
    const scalingMode = viewContent.get<string>('scalingMode', 'contentMode');
    const resizeMode: ImageProps['resizeMode'] = scalingMode === 'scaledToFill' || scalingMode === 'aspectFill'
        ? 'cover'
        : scalingMode === 'scaleToFill' ? 'stretch' : 'contain';

    const system = sourceType === 'system' || sourceType === 'dynamic_system';
    const remote = sourceType === 'remote' ||
        ((sourceType === undefined || sourceType === 'dynamic') && /^https?:\/\//i.test(source));
    const resolved = remote ? undefined : resolveImageSource?.(source, system ? 'system' : 'local');

    if (system && resolved === undefined) {
        if (Platform.OS === 'ios' && UIManager.hasViewManagerConfig('RNSfsymbols')) {
            return (
                <View style={[styles.symbol, imageFrame(width, height, 1)]}>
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
            height={height}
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
        resizeMode={resizeMode}
        tintColor={tintColor}
    />;
};

function imageFrame(
    width: number | undefined, height: number | undefined, aspectRatio: number,
): Pick<ImageStyle, 'width' | 'height' | 'aspectRatio'> {
    return {
        width: width ?? (height === undefined ? '100%' : undefined),
        height,
        aspectRatio: width === undefined || height === undefined ? aspectRatio : undefined,
    };
}

function SizedImage({
    source, width, height, resizeMode, tintColor,
}: {
    source: ImageSourcePropType;
    width?: number;
    height?: number;
    resizeMode: ImageProps['resizeMode'];
    tintColor?: string;
}) {
    const asset = Image.resolveAssetSource(source);
    const [aspectRatio, setAspectRatio] = useState(
        asset?.width && asset.height ? asset.width / asset.height : 1,
    );
    return (
        <Image
            source={source}
            resizeMode={resizeMode}
            tintColor={tintColor}
            style={[styles.image, imageFrame(width, height, aspectRatio)]}
            onLoad={({ nativeEvent }) => {
                const size = nativeEvent.source;
                if (size.width > 0 && size.height > 0) setAspectRatio(size.width / size.height);
            }}
        />
    );
}

function SystemImage({
    icon, width, height, fill, color,
}: {
    icon: MaterialIconsIconName;
    width?: number;
    height?: number;
    fill: boolean;
    color?: string;
}) {
    const [layout, setLayout] = useState<{ width: number; height: number }>();
    const frameWidth = width ?? layout?.width ?? height ?? 0;
    const frameHeight = height ?? layout?.height ?? width ?? 0;
    const size = fill ? Math.max(frameWidth, frameHeight) : Math.min(frameWidth, frameHeight);
    return (
        <View
            style={[styles.symbol, imageFrame(width, height, 1)]}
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
    symbol: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    nativeSymbol: StyleSheet.absoluteFillObject,
    glyph: { includeFontPadding: false, flexShrink: 0, textAlign: 'center' },
});
