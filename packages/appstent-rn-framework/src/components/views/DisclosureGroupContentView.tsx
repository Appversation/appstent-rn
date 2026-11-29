import React, { useState } from 'react';
import { View, TouchableOpacity, StyleSheet, Animated } from 'react-native';
import { ViewContent } from '../../ViewContent';
import { descriptorKey } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import { AppstentView } from '../AppstentView';
import { useControlLabel } from '../../providers/CustomContentViewProvider';
import { contentAccessibility, useContentInteraction } from '../../providers/ContentInteractionContext';

interface DisclosureGroupContentViewProps {
    viewContent: ViewContent;
}

export const DisclosureGroupContentView: React.FC<DisclosureGroupContentViewProps> = ({ viewContent }) => {
    const interaction = useContentInteraction(viewContent);
    const [expanded, setExpanded] = useState(viewContent.get<boolean>('isExpanded') || false);
    const [animation] = useState(new Animated.Value(expanded ? 1 : 0));
    const labelViews = viewContent.getArray<ViewDescriptor>('label');
    const contentViews = viewContent.getArray<ViewDescriptor>('content');

    const controlLabel = useControlLabel(labelViews, interaction);

    const toggleExpanded = () => {
        if (!interaction.enabled) return;
        controlLabel.activate();
        interaction.activate?.();
        Animated.timing(animation, {
            toValue: expanded ? 0 : 1,
            duration: 300,
            useNativeDriver: false,
        }).start();
        setExpanded(!expanded);
    };

    const contentHeight = animation.interpolate({
        inputRange: [0, 1],
        outputRange: [0, 1000], // Adjust based on content size
    });

    const accessibility = contentAccessibility(viewContent, interaction.enabled, 'button');
    return (
        <View>
            <TouchableOpacity {...accessibility} disabled={!interaction.enabled}
                accessibilityLabel={accessibility.accessibilityLabel ?? controlLabel.label}
                testID={accessibility.testID ?? controlLabel.identifier}
                accessibilityState={{ ...accessibility.accessibilityState, expanded }}
                onPress={toggleExpanded} style={styles.labelContainer}>
                <View pointerEvents="none" importantForAccessibility="no-hide-descendants"
                    accessibilityElementsHidden style={styles.labelContent}>
                    {labelViews.map((view, index) => (
                        <AppstentView key={descriptorKey(view, index)} viewContent={view} />
                    ))}
                </View>
            </TouchableOpacity>
            <Animated.View pointerEvents={expanded ? undefined : 'none'}
                accessibilityElementsHidden={!expanded} importantForAccessibility={expanded ? undefined : 'no-hide-descendants'}
                style={[styles.contentContainer, { maxHeight: contentHeight }]}>
                {contentViews.map((view, index) => (
                    <AppstentView key={descriptorKey(view, index)} viewContent={view} />
                ))}
            </Animated.View>
        </View>
    );
};

const styles = StyleSheet.create({
    labelContainer: { padding: 10 },
    labelContent: { flexDirection: 'row', alignItems: 'center' },
    contentContainer: {
        overflow: 'hidden',
    },
});
