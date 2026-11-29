import React from 'react';
import { TouchableOpacity, Linking, StyleSheet, View } from 'react-native';
import { ViewContent } from '../../ViewContent';
import { descriptorKey } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import { AppstentView } from '../AppstentView';
import { useControlLabel } from '../../providers/CustomContentViewProvider';
import { contentAccessibility, useContentInteraction } from '../../providers/ContentInteractionContext';
import { TextView } from './TextView';

interface LinkViewProps {
    viewContent: ViewContent;
}

export const LinkView: React.FC<LinkViewProps> = ({ viewContent }) => {
    const interaction = useContentInteraction(viewContent);
    const url = viewContent.get<string>('url');
    const title = viewContent.get<string>('title');
    const content = viewContent.get<ViewDescriptor | ViewDescriptor[]>('content');

    const controlLabel = useControlLabel(Array.isArray(content) ? content : content ? [content] : [], interaction);

    const handlePress = async () => {
        if (!interaction.enabled) return;
        controlLabel.activate();
        interaction.activate?.();
        if (url) {
            try {
                await Linking.openURL(url);
            } catch (error) {
                console.warn('Could not open Appstent link', error);
            }
        }
    };

    if (!url && !content) {
        return null;
    }

    const accessibility = contentAccessibility(viewContent, interaction.enabled, 'link');
    return (
        <TouchableOpacity
            {...accessibility}
            accessibilityLabel={accessibility.accessibilityLabel ?? controlLabel.label}
            testID={accessibility.testID ?? controlLabel.identifier}
            disabled={!interaction.enabled} onPress={handlePress} style={styles.container}
        >
            <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {Array.isArray(content) ? content.map((child, index) => (
                    <AppstentView key={descriptorKey(child, index)} viewContent={child} />
                )) : content ? (
                    <AppstentView viewContent={content} />
                ) : (
                    <TextView viewContent={viewContent} fallbackText={title} defaultStyle={styles.text} />
                )}
            </View>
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
