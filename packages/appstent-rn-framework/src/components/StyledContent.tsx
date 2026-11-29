import React, { useContext, useState } from 'react';
import { Platform, StyleSheet, View, type ViewProps, type ViewStyle } from 'react-native';
import type { ViewContent } from '../ViewContent';
import { isDescriptor } from '../ViewDescriptor';
import type { ViewDescriptor } from '../types/ViewContent';
import { ContentAppearanceContext, useContentStyle } from '../providers/ContentStyleContext';
import { alignmentStyles, ContentFrameContext, ContentLayoutContext, contentFrame } from './ContentLayout';

interface StyledContentProps {
    content: ViewContent;
    children: React.ReactNode;
    onTouchEnd?: ViewProps['onTouchEnd'];
    renderOverlay: (overlay: ViewDescriptor) => React.ReactNode;
}

export function StyledContent({ content, children, onTouchEnd, renderOverlay }: StyledContentProps) {
    const style = useContentStyle();
    const proposal = useContext(ContentLayoutContext);
    const inheritedAppearance = useContext(ContentAppearanceContext);
    const appearance = {
        foregroundColor: style.color(content.get('foregroundColor', 'color')) ?? inheritedAppearance.foregroundColor,
        font: style.string(content.get('font')) ?? inheritedAppearance.font,
        fontSize: style.number(content.get('fontSize')) ?? inheritedAppearance.fontSize,
        fontWeight: style.string(content.get('fontWeight')) ?? inheritedAppearance.fontWeight,
    };
    const [circleBounds, setCircleBounds] = useState<{ width: number; height: number }>();

    const frame = contentFrame(content, style, proposal);
    const alignment = alignmentStyles(content.get<string>('alignment'));
    const padding = Math.max(0, style.number(content.get('padding')) ?? 0);
    const radius = style.number(content.get('cornerRadius'));
    const circle = content.get('clipShape') === 'circle';
    const backgroundColor = style.color(content.get('backgroundColor'));
    const borderColor = style.color(content.get('borderColor'));
    const borderWidth = Math.max(0, style.number(content.get('borderWidth')) ?? 1);
    const offsetX = style.number(content.get('offsetX')) ?? 0;
    const offsetY = style.number(content.get('offsetY')) ?? 0;
    const overlay = content.get('overlayView');
    const blur = content.get<{ radius?: unknown }>('blur');
    const blurRadius = style.number(blur?.radius);
    const shadow = content.get<{ radius?: unknown; spread?: unknown; color?: unknown }>('shadow');
    const shadowRadius = Math.max(0, style.number(shadow?.radius) ?? 0);
    const spread = style.number(shadow?.spread) ?? 0;
    const shadowColor = style.color(shadow?.color) ?? '#000';

    const frameWidth = typeof frame.width === 'number' ? Math.max(0, frame.width - 2 * padding)
        : frame.width != null || (proposal.mainAxis === 'width' && frame.flexGrow) ? '100%' : undefined;
    const frameHeight = typeof frame.height === 'number' ? Math.max(0, frame.height - 2 * padding)
        : frame.height != null || (proposal.mainAxis === 'height' && frame.flexGrow) ? '100%' : undefined;
    const navigationContainer = content.type === 'navigationView' || content.type === 'tabbedView';
    const layout = (
        <ContentFrameContext.Provider value={{ width: frameWidth, height: frameHeight, parentAxis: proposal.mainAxis }}>
            <ContentLayoutContext.Provider value={{
                intrinsicRoot: true,
                unboundedWidth: frameWidth == null && proposal.unboundedWidth,
                unboundedHeight: frameHeight == null && proposal.unboundedHeight,
            }}>
                <ContentAppearanceContext.Provider value={appearance}>
                    {navigationContainer ? <View style={styles.navigator}>{children}</View> : children}
                </ContentAppearanceContext.Provider>
            </ContentLayoutContext.Provider>
        </ContentFrameContext.Provider>
    );
    const paint: ViewStyle = {
        backgroundColor,
        borderRadius: circle ? 9999 : radius === undefined ? undefined : Math.max(0, radius),
        overflow: radius !== undefined || circle ? 'hidden' : undefined,
    };
    const transform: ViewStyle['transform'] = offsetX || offsetY
        ? [{ translateX: offsetX }, { translateY: offsetY }] : undefined;
    const filter: ViewStyle['filter'] =
        Platform.OS === 'android' && Platform.Version >= 31 && blurRadius !== undefined && blurRadius > 0
            ? [{ blur: blurRadius }] : undefined;
    let shadowStyle: ViewStyle | undefined;
    if (shadow && (shadowRadius > 0 || spread !== 0)) {
        shadowStyle = Platform.OS === 'ios' && spread === 0 ? {
            shadowColor, shadowRadius, shadowOpacity: 1, shadowOffset: { width: 0, height: 0 },
        } : {
            boxShadow: [{ offsetX: 0, offsetY: 0, blurRadius: shadowRadius, spreadDistance: spread, color: shadowColor }],
        };
    }

    const boundedCircle = circle && frameWidth != null && frameHeight != null;
    const diameter = circleBounds && Math.min(circleBounds.width, circleBounds.height);
    if (!boundedCircle && !borderColor && !isDescriptor(overlay) && !filter && !shadowStyle) {
        return (
            <View style={[frame, alignment, { padding }, paint, { transform }]} onTouchEnd={onTouchEnd}>
                {layout}
            </View>
        );
    }

    const measuredCircle = boundedCircle && circleBounds && diameter !== undefined
        ? { width: circleBounds.width, height: circleBounds.height, diameter }
        : undefined;
    const circleClip: ViewStyle | undefined = measuredCircle && {
        position: 'absolute',
        width: measuredCircle.diameter,
        height: measuredCircle.diameter,
        left: (measuredCircle.width - measuredCircle.diameter) / 2,
        top: (measuredCircle.height - measuredCircle.diameter) / 2,
        // The inscribed circle lies inside the frame's rounded rectangle.
        // The frame radius must not flatten the circle into a rounded square.
        borderRadius: measuredCircle.diameter / 2,
        overflow: 'hidden',
        backgroundColor,
    };
    const clippedContent: ViewStyle | undefined = measuredCircle && {
        position: 'absolute',
        width: measuredCircle.width,
        height: measuredCircle.height,
        left: (measuredCircle.diameter - measuredCircle.width) / 2,
        top: (measuredCircle.diameter - measuredCircle.height) / 2,
    };
    const painted = (
        <>
            <View style={circleClip ?? styles.surface}>
                <View style={[styles.surface, alignment, { padding }, clippedContent ?? paint]}>
                    {layout}
                </View>
            </View>
            {!!borderColor && borderWidth > 0 &&
                <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderColor, borderWidth }]} />}
        </>
    );

    // The decoration shares the frame. The overlay stays outside the clip, transform and effects.
    return (
        <View
            style={frame}
            onTouchEnd={onTouchEnd}
            onLayout={boundedCircle ? ({ nativeEvent }) => {
                const { width, height } = nativeEvent.layout;
                setCircleBounds(current => current?.width === width && current.height === height
                    ? current : { width, height });
            } : undefined}
        >
            <View style={[styles.surface, { transform }, shadowStyle]}>
                {filter ? <View style={[styles.surface, { filter }]}>{painted}</View> : painted}
            </View>
            {isDescriptor(overlay) && (
                <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, alignment]}>
                    <ContentLayoutContext.Provider value={{}}>
                        {renderOverlay(overlay)}
                    </ContentLayoutContext.Provider>
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    surface: { flexGrow: 1, flexShrink: 1 },
    navigator: { alignSelf: 'stretch', flexGrow: 1, flexShrink: 1 },
});
