import React from 'react';
import { View, Text, StyleSheet, FlatList, SectionList } from 'react-native';
import { ViewContent } from '../../ViewContent';
import { descriptorKey, isDescriptor, readDescriptorProperty } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import { AppstentView } from '../AppstentView';

interface ListContentViewProps {
    viewContent: ViewContent;
}

export const ListContentView: React.FC<ListContentViewProps> = ({ viewContent }) => {
    const sections = viewContent.getArray<ViewDescriptor>('sections').filter(isDescriptor);
    const views = viewContent.getArray<ViewDescriptor>('views');
    const listStyle = viewContent.get<string>('listStyle') || 'default';

    if (sections.length > 0) {
        const sectionData = sections.map((section, index) => {
            const children = readDescriptorProperty<ViewDescriptor[]>(section, 'views');
            return {
                key: descriptorKey(section, index),
                title: readDescriptorProperty<string>(section, 'title'),
                data: Array.isArray(children) ? children : [],
            };
        });

        return (
            <SectionList
                sections={sectionData}
                keyExtractor={descriptorKey}
                renderItem={({ item }) => <AppstentView viewContent={item} />}
                renderSectionHeader={({ section: { title } }) => (
                    <View style={styles.sectionHeader}>
                        <Text style={styles.sectionTitle}>{title}</Text>
                    </View>
                )}
                style={getListStyle(listStyle)}
            />
        );
    } else if (views.length > 0) {
        return (
            <FlatList
                data={views}
                keyExtractor={descriptorKey}
                renderItem={({ item }) => <AppstentView viewContent={item} />}
                style={getListStyle(listStyle)}
            />
        );
    }

    return null;
};

const getListStyle = (style: string) => {
    switch (style) {
        case 'plain':
        case 'plainListStyle':
            return styles.plainList;
        case 'grouped':
        case 'groupedListStyle':
            return styles.groupedList;
        case 'inset':
        case 'insetListStyle':
            return styles.insetList;
        case 'insetGrouped':
        case 'insetGroupedListStyle':
            return styles.insetGroupedList;
        default:
            return styles.defaultList;
    }
};

const styles = StyleSheet.create({
    sectionHeader: {
        backgroundColor: '#f8f8f8',
        padding: 10,
    },
    sectionTitle: {
        fontSize: 16,
        fontWeight: 'bold',
    },
    plainList: {
        backgroundColor: 'transparent',
    },
    groupedList: {
        backgroundColor: '#f8f8f8',
    },
    insetList: {
        backgroundColor: 'transparent',
        margin: 10,
    },
    insetGroupedList: {
        backgroundColor: '#f8f8f8',
        margin: 10,
    },
    defaultList: {
        backgroundColor: 'transparent',
    },
});
