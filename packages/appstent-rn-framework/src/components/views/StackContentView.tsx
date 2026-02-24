import React from 'react';
import { View, ScrollView, StyleSheet } from 'react-native';
import { ViewContent } from '../../ViewContent';
import { AppstentView } from '../AppstentView';
import { CustomContentDataProvider } from '../../providers/CustomContentDataProvider';
import { ContentFormatUtil } from '../../utils/ContentFormatUtil';
import { Text } from 'react-native';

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

export const StackContentView: React.FC<StackContentViewProps> = ({
    viewContent,
    direction,
    dataProvider
}) => {
    const viewDescriptors = viewContent.get<Array<any>>('views') || [];
    const alignment = viewContent.get<string>('alignment') || '';
    const scrollable = viewContent.get<boolean>('scrollable') || false;

    if (viewDescriptors.length === 0) {
        console.log('StackContentView: No views to render');
        return null;
    }

    const renderViews = () => {
        return viewDescriptors.map((viewDescriptor, index) => (
            <AppstentView
                key={index}
                viewContent={ViewContent.fromDescriptor(viewDescriptor)}
                customDataProvider={dataProvider}
            />
        ));
    };

    switch (direction) {
        case StackDirection.X:
            const horizontalAlignment = ContentFormatUtil.horizontalAlignmentFromString(alignment);
            const horizontalStack = (
                <View style={[styles.horizontalStack, { alignItems: horizontalAlignment }]}>
                    {renderViews()}
                </View>
            );

            return scrollable ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    {horizontalStack}
                </ScrollView>
            ) : horizontalStack;

        case StackDirection.Y:
            const verticalAlignment = ContentFormatUtil.verticalAlignmentFromString(alignment);
            const verticalStack = (
                <View style={[styles.verticalStack, { alignItems: verticalAlignment }]}>
                    {renderViews()}
                </View>
            );

            return scrollable ? (
                <ScrollView showsVerticalScrollIndicator={false}>
                    {verticalStack}
                </ScrollView>
            ) : verticalStack;

        case StackDirection.Z:
            const zStackAlignment = ContentFormatUtil.alignmentFromString(alignment);
            return (
                <View style={[styles.zStack, { alignItems: zStackAlignment }]}>
                    {renderViews()}
                </View>
            );

        default:
            return null;
    }
};

const styles = StyleSheet.create({
    horizontalStack: {
        flexDirection: 'row',
        flex: 1
    },
    verticalStack: {
        flexDirection: 'column',
        flex: 1
    },
    zStack: {
        position: 'relative',
        flex: 1
    },
});