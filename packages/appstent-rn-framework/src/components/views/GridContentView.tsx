import React, { useContext, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { ViewContent } from '../../ViewContent';
import { descriptorKey, isDescriptor, readDescriptorProperty } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import { useContentStyle } from '../../providers/ContentStyleContext';
import { AppstentView } from '../AppstentView';
import { ContentFrameContext, ContentLayoutContext } from '../ContentLayout';

interface Track {
    type: 'fixed' | 'flexible' | 'adaptive';
    size?: number;
    min?: number;
    max?: number;
}

function allocateTracks(tracks: Track[], extent: number, gap: number): number[] {
    let remaining = Math.max(0, extent - gap * (tracks.length - 1));
    let flexible = 0;
    for (const track of tracks) {
        if (track.type === 'fixed') remaining -= track.size ?? 0;
        else flexible++;
    }

    return tracks.flatMap(track => {
        if (track.type === 'fixed') return [track.size ?? 0];
        const proposal = Math.max(0, remaining / flexible--);
        const min = track.min ?? 0;
        const max = track.max ?? Infinity;
        const share = Math.max(min, track.type === 'adaptive' ? proposal : Math.min(max, proposal));
        remaining -= share;
        if (track.type === 'flexible') return [share];

        const count = Math.max(1, Math.min(1000, Math.floor((share + gap) / (Math.max(1, min) + gap))));
        return Array<number>(count).fill(Math.min(max, (share - gap * (count - 1)) / count));
    });
}

export function GridContentView({ viewContent }: { viewContent: ViewContent }) {
    const style = useContentStyle();
    const frame = useContext(ContentFrameContext) ?? {};
    const views = viewContent.getArray<ViewDescriptor>('views');
    const horizontal = viewContent.get('gridType') === 'horizontal';
    const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>();
    if (views.length === 0) return null;

    const count = style.number(viewContent.get(horizontal ? 'numRows' : 'numColumns'));
    const config = viewContent.getArray<ViewDescriptor>(horizontal ? 'rows' : 'columns').filter(isDescriptor);
    const rowSpacing = Math.max(0, style.number(viewContent.get('rowSpacing')) ?? 8);
    const colSpacing = Math.max(0, style.number(viewContent.get('colSpacing')) ?? 8);
    const crossGap = horizontal ? rowSpacing : colSpacing;
    const mainGap = horizontal ? colSpacing : rowSpacing;

    let tracks: Track[];
    if (count !== undefined) {
        tracks = Array<Track>(Math.max(1, Math.min(1000, Math.floor(count)))).fill({ type: 'flexible' });
    } else if (config.length > 0) {
        tracks = config.map(track => {
            // Width is the contract's track extent on both axes. Older RN
            // descriptors also used height keys for horizontal grid rows.
            const number = (key: string, legacy: string) => style.number(readDescriptorProperty(track, key,
                horizontal ? legacy : undefined));
            const type = readDescriptorProperty(track, 'itemType');
            const min = Math.max(0, number('minWidth', 'minHeight') ?? 0);
            return {
                type: type === 'fixed' || type === 'flexible' ? type : 'adaptive',
                size: Math.max(0, number('width', 'height') ?? 0),
                min,
                max: Math.max(min, number('maxWidth', 'maxHeight') ?? Infinity),
            };
        });
    } else {
        const min = Math.max(0, style.number(viewContent.get('minCellWidth')) ?? 0);
        tracks = [{ type: min > 0 ? 'adaptive' : 'flexible', min }];
    }

    const crossAxis = horizontal ? 'height' : 'width';
    const framedExtent = frame[crossAxis];
    const extent = viewportSize?.[crossAxis] ?? (typeof framedExtent === 'number' ? framedExtent : undefined);
    const sizes = extent === undefined ? tracks.map(track => track.type === 'fixed' ? track.size : undefined) : allocateTracks(tracks, extent, crossGap);
    const lines = Array.from({ length: Math.ceil(views.length / sizes.length) }, (_, index) => {
        const offset = index * sizes.length;
        return views.slice(offset, offset + sizes.length);
    });

    return (
        <ScrollView
            horizontal={horizontal}
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
            style={{ alignSelf: 'stretch', flexGrow: 1, flexShrink: 1 }}
            onLayout={({ nativeEvent }) => {
                const { width, height } = nativeEvent.layout;
                setViewportSize(current => current?.width === width && current.height === height ? current : { width, height });
            }}
        >
            <ContentLayoutContext.Provider value={{ unboundedWidth: horizontal, unboundedHeight: !horizontal }}>
                <View style={{ flexDirection: horizontal ? 'row' : 'column', gap: mainGap }}>
                    {lines.map((line, index) => (
                        <View key={index} style={{ flexDirection: horizontal ? 'column' : 'row',
                            gap: crossGap, alignItems: 'stretch' }}>
                            {line.map((view, track) => (
                                <View key={descriptorKey(view, track)} style={{
                                    [crossAxis]: sizes[track],
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                }}>
                                    <AppstentView viewContent={view} />
                                </View>
                            ))}
                        </View>
                    ))}
                </View>
            </ContentLayoutContext.Provider>
        </ScrollView>
    );
}
