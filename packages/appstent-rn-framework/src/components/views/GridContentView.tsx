import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { ViewContent } from '../../ViewContent';
import { descriptorKey } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import { AppstentView } from '../AppstentView';

interface GridContentViewProps {
    viewContent: ViewContent;
}

export const GridContentView: React.FC<GridContentViewProps> = ({ viewContent }) => {
    const views = viewContent.getArray<ViewDescriptor>('views');
    const gridType = viewContent.get<string>('gridType') || 'vertical';
    const numRows = viewContent.get<number>('numRows');
    const numColumns = viewContent.get<number>('numColumns');
    const rowSpacing = viewContent.get<number>('rowSpacing');
    const colSpacing = viewContent.get<number>('colSpacing');
    const columns = viewContent.getArray<any>('columns');
    const rows = viewContent.getArray<any>('rows');
    const isVertical = gridType === 'vertical';
    const trackCount = isVertical ? numColumns : numRows;
    const gap = rowSpacing || colSpacing || 0;

    if (views.length === 0) {
        return null;
    }

    const renderGrid = () => {
        if (trackCount && Number.isInteger(trackCount) && trackCount > 0) {
            const cellsPerGroup = Math.min(trackCount, views.length);
            const groups = Array.from({ length: Math.ceil(views.length / cellsPerGroup) }, (_, index) => {
                const offset = index * cellsPerGroup;
                return views.slice(offset, offset + cellsPerGroup);
            });

            return (
                <View style={{ flexDirection: isVertical ? 'column' : 'row', gap }}>
                    {groups.map((group, groupIndex) => (
                        <View key={groupIndex} style={{ flexDirection: isVertical ? 'row' : 'column', gap }}>
                            {Array.from({ length: cellsPerGroup }, (_, index) => (
                                <View key={descriptorKey(group[index], index)} style={styles.gridItem}>
                                    <AppstentView viewContent={group[index]} />
                                </View>
                            ))}
                        </View>
                    ))}
                </View>
            );
        }

        if (isVertical) {
            if (columns.length > 0) {
                return (
                    <View style={[styles.verticalGrid, { gap }]}>
                        {views.map((view, index) => {
                            const columnConfig = columns[index % columns.length];
                            return (
                                <View key={descriptorKey(view, index)} style={[
                                    styles.gridItem,
                                    getColumnStyle(columnConfig)
                                ]}>
                                    <AppstentView viewContent={view} />
                                </View>
                            );
                        })}
                    </View>
                );
            }
        } else {
            if (rows.length > 0) {
                return (
                    <View style={[styles.horizontalGrid, { gap }]}>
                        {views.map((view, index) => {
                            const rowConfig = rows[index % rows.length];
                            return (
                                <View key={descriptorKey(view, index)} style={[
                                    styles.gridItem,
                                    getRowStyle(rowConfig)
                                ]}>
                                    <AppstentView viewContent={view} />
                                </View>
                            );
                        })}
                    </View>
                );
            }
        }
        return views.map((view, index) => (
            <AppstentView key={descriptorKey(view, index)} viewContent={view} />
        ));
    };

    const getColumnStyle = (config: any) => {
        const itemType = config.itemType;
        const width = config.width;
        const minWidth = config.minWidth;
        const maxWidth = config.maxWidth;

        switch (itemType) {
            case 'fixed':
                return { width };
            case 'flexible':
                return { 
                    flex: 1,
                    minWidth,
                    maxWidth
                };
            default:
                return {
                    flex: 1,
                    minWidth,
                    maxWidth
                };
        }
    };

    const getRowStyle = (config: any) => {
        const itemType = config.itemType;
        const height = config.height;
        const minHeight = config.minHeight;
        const maxHeight = config.maxHeight;

        switch (itemType) {
            case 'fixed':
                return { height };
            case 'flexible':
                return {
                    flex: 1,
                    minHeight,
                    maxHeight
                };
            default:
                return {
                    flex: 1,
                    minHeight,
                    maxHeight
                };
        }
    };

    return (
        <ScrollView 
            horizontal={!isVertical}
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
        >
            {renderGrid()}
        </ScrollView>
    );
};

const styles = StyleSheet.create({
    verticalGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
    },
    horizontalGrid: {
        flexDirection: 'column',
        flexWrap: 'wrap',
    },
    gridItem: {
        flex: 1,
    },
});
