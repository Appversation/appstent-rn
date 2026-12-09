import React, { useContext, useState } from 'react';
import { ScrollView, StyleSheet, View, type LayoutRectangle, type ViewStyle } from 'react-native';
import { ViewContent } from '../../ViewContent';
import { descriptorKey } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import type { CustomContentDataProvider } from '../../providers/CustomContentDataProvider';
import { useContentStyle } from '../../providers/ContentStyleContext';
import { AppstentView } from '../AppstentView';
import { alignmentPoint, arrangements, ContentFrameContext, ContentLayoutContext } from '../ContentLayout';

export enum StackDirection {
    X = 'x',
    Y = 'y',
    Z = 'z'
}

interface StackContentViewProps {
    viewContent: ViewContent;
    direction: StackDirection;
    dataProvider?: CustomContentDataProvider;
}

export function StackContentView({ viewContent, direction, dataProvider }: StackContentViewProps) {
    const frame = useContext(ContentFrameContext) ?? {};
    const parent = useContext(ContentLayoutContext);
    const style = useContentStyle();
    const views = viewContent.getArray<ViewDescriptor>('views');
    const alignment = alignmentPoint(viewContent.get<string>('alignment') ??
        (direction === StackDirection.Y ? 'leading' : 'center'));
    const scrollable = viewContent.get<boolean>('scrollable') === true;
    const spacing = Math.max(0, style.number(viewContent.get('spacing')) ?? 0);
    const arrangement = arrangements.get(viewContent.get<string>('arrangement') ?? '');
    const horizontal = direction === StackDirection.X;
    const gravity = ['flex-start', 'center', 'flex-end'] as const;

    if (views.length === 0) return null;
    if (direction === StackDirection.Z) {
        return <LayeredStack views={views} alignment={alignment} dataProvider={dataProvider} />;
    }

    const stackStyle: ViewStyle = {
        flexDirection: horizontal ? 'row' : 'column',
        alignItems: gravity[(horizontal ? alignment.y : alignment.x) * 2],
        justifyContent: arrangement,
        gap: spacing,
    };
    const children = (
        <ContentLayoutContext.Provider value={{
            mainAxis: horizontal ? 'width' : 'height',
            unboundedWidth: (frame.width == null && parent.unboundedWidth) || (scrollable && horizontal),
            unboundedHeight: (frame.height == null && parent.unboundedHeight) || (scrollable && !horizontal),
            horizontalScrollHeight: scrollable && horizontal && typeof frame.height === 'number'
                ? frame.height : parent.horizontalScrollHeight,
        }}>
            {views.map((view, index) => (
                <AppstentView key={descriptorKey(view, index)} viewContent={view} customDataProvider={dataProvider} />
            ))}
        </ContentLayoutContext.Provider>
    );

    return scrollable ? (
        <ScrollView
            horizontal={horizontal}
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
            style={styles.viewport}
            contentContainerStyle={stackStyle}
        >
            {children}
        </ScrollView>
    ) : (
        <View style={[stackStyle, {
            alignSelf: frame.width != null ? 'stretch' : undefined,
            flexGrow: frame.height != null ? 1 : undefined,
            flexShrink: 1,
        }]}>
            {children}
        </View>
    );
}

function LayeredStack({ views, alignment, dataProvider }: {
    views: ViewDescriptor[];
    alignment: { x: number; y: number };
    dataProvider?: CustomContentDataProvider;
}) {
    const frame = useContext(ContentFrameContext) ?? {};
    const parent = useContext(ContentLayoutContext);
    const keys = views.map(descriptorKey);
    const [sizes, setSizes] = useState<Record<string, Pick<LayoutRectangle, 'width' | 'height'>>>({});
    const width = keys.reduce((max, key) => Math.max(max, sizes[key]?.width ?? 0), 0);
    const height = keys.reduce((max, key) => Math.max(max, sizes[key]?.height ?? 0), 0);
    const boundedWidth = frame.width != null;
    const boundedHeight = frame.height != null;
    const gravity = ['flex-start', 'center', 'flex-end'] as const;
    // In-flow sizing comes from the largest measured child on each intrinsic axis.
    // Absolute layers keep each child's own size and preserve descriptor paint order.
    return (
        <View style={{
            alignSelf: boundedWidth ? 'stretch' : undefined,
            width: boundedWidth ? undefined : width,
            flexGrow: boundedHeight ? 1 : undefined,
            height: boundedHeight ? undefined : height,
        }}>
            <ContentLayoutContext.Provider value={{
                unboundedWidth: !boundedWidth && parent.unboundedWidth,
                unboundedHeight: !boundedHeight && parent.unboundedHeight,
            }}>
                {views.map((view, index) => {
                    const key = keys[index];
                    const size = sizes[key];
                    return (
                        <View
                            key={key}
                            pointerEvents="box-none"
                            style={{
                                position: 'absolute',
                                start: boundedWidth ? 0 : (width - (size?.width ?? 0)) * alignment.x,
                                end: boundedWidth ? 0 : undefined,
                                top: boundedHeight ? 0 : (height - (size?.height ?? 0)) * alignment.y,
                                bottom: boundedHeight ? 0 : undefined,
                                alignItems: gravity[alignment.x * 2],
                                justifyContent: gravity[alignment.y * 2],
                            }}
                            onLayout={boundedWidth && boundedHeight ? undefined : ({ nativeEvent }) => {
                                const { width: measuredWidth, height: measuredHeight } = nativeEvent.layout;
                                setSizes(previous => previous[key]?.width === measuredWidth &&
                                    previous[key]?.height === measuredHeight ? previous : {
                                        ...previous, [key]: { width: measuredWidth, height: measuredHeight },
                                    });
                            }}
                        >
                            <AppstentView viewContent={view} customDataProvider={dataProvider} />
                        </View>
                    );
                })}
            </ContentLayoutContext.Provider>
        </View>
    );
}

const styles = StyleSheet.create({
    viewport: { alignSelf: 'stretch', flexGrow: 1, flexShrink: 1 },
});
