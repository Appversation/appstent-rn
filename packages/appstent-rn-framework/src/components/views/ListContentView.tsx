import React from 'react';
import { View, Text, StyleSheet, FlatList, SectionList, Platform, useColorScheme } from 'react-native';
import { ViewContent } from '../../ViewContent';
import { descriptorKey, isDescriptor, readDescriptorProperty } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import { AppstentView } from '../AppstentView';
import { ContentLayoutContext } from '../ContentLayout';

export function ListContentView({ viewContent }: { viewContent: ViewContent }) {
    const dark = useColorScheme() === 'dark';
    const sections = viewContent.getArray<ViewDescriptor>('sections').filter(isDescriptor);
    const views = viewContent.getArray<ViewDescriptor>('views');
    const listStyle = (viewContent.get<string>('listStyle') ?? 'plain').replace(/ListStyle$/, '');
    const grouped = listStyle === 'grouped' || listStyle === 'insetGrouped';
    const inset = listStyle === 'inset' || listStyle === 'insetGrouped';
    const sidebar = listStyle === 'sidebar';
    const backgroundColor = grouped ? (dark ? '#1c1c1e' : '#f2f2f7')
        : sidebar ? (dark ? '#252529' : '#f6f6fa') : undefined;
    const separatorColor = dark ? '#38383a' : '#d1d1d6';

    const sharedProps = {
        nestedScrollEnabled: true,
        keyExtractor: descriptorKey,
        renderItem: ({ item }: { item: ViewDescriptor }) => (
            <View style={[styles.row, sidebar && styles.sidebarRow]}>
                <AppstentView viewContent={item} />
            </View>
        ),
        ItemSeparatorComponent: () => <View style={[styles.separator, { backgroundColor: separatorColor }]} />,
        style: [styles.viewport, inset && styles.inset, { backgroundColor }],
    };

    return (
        <ContentLayoutContext.Provider value={{ unboundedHeight: true }}>
            {sections.length > 0 ? (
                <SectionList
                    {...sharedProps}
                    sections={sections.map((section, index) => {
                        const children = readDescriptorProperty<ViewDescriptor[]>(section, 'views');
                        return {
                            key: descriptorKey(section, index),
                            title: readDescriptorProperty<string>(section, 'title'),
                            data: Array.isArray(children) ? children : [],
                        };
                    })}
                    stickySectionHeadersEnabled={listStyle === 'plain' && Platform.OS === 'ios'}
                    renderSectionHeader={({ section: { title } }) => title ? (
                        <View style={[styles.sectionHeader, grouped && styles.groupedHeader, { backgroundColor }]}>
                            <Text style={[styles.sectionTitle, { color: dark ? '#fff' : '#1c1c1e' }]}>{title}</Text>
                        </View>
                    ) : null}
                />
            ) : <FlatList {...sharedProps} data={views} />}
        </ContentLayoutContext.Provider>
    );
}

const styles = StyleSheet.create({
    viewport: { alignSelf: 'stretch', flexGrow: 1, flexShrink: 1 },
    inset: { marginHorizontal: 12, borderRadius: 10, overflow: 'hidden' },
    row: { paddingHorizontal: 12, paddingVertical: 8, alignItems: 'flex-start' },
    sidebarRow: { paddingVertical: 6 },
    separator: { height: StyleSheet.hairlineWidth, marginStart: 12 },
    sectionHeader: { paddingHorizontal: 12, paddingVertical: 8 },
    groupedHeader: { paddingTop: 16 },
    sectionTitle: { fontSize: 16, fontWeight: '600' },
});
