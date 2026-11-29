import React from 'react';
import { TouchableOpacity, Linking, StyleSheet } from 'react-native';
import { ViewContent } from '../../ViewContent';
import { descriptorKey } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import { AppstentView } from '../AppstentView';
import { TextView } from './TextView';

interface LinkViewProps {
    viewContent: ViewContent;
}

export const LinkView: React.FC<LinkViewProps> = ({ viewContent }) => {
    const url = viewContent.get<string>('url');
    const title = viewContent.get<string>('title');
    const content = viewContent.get<ViewDescriptor | ViewDescriptor[]>('content');

    const handlePress = async () => {
        if (url) {
            const supported = await Linking.canOpenURL(url);
            if (supported) {
                await Linking.openURL(url);
            }
        }
    };

    if (!url && !content) {
        return null;
    }

    return (
        <TouchableOpacity onPress={handlePress} style={styles.container}>
            {Array.isArray(content) ? content.map((child, index) => (
                <AppstentView key={descriptorKey(child, index)} viewContent={child} />
            )) : content ? (
                <AppstentView viewContent={content} />
            ) : (
                <TextView viewContent={viewContent} fallbackText={title} defaultStyle={styles.text} />
            )}
        </TouchableOpacity>
    );
};

const styles = StyleSheet.create({
    container: {
        padding: 10,
    },
    text: {
        color: '#007AFF',
        textDecorationLine: 'underline',
    },
});
