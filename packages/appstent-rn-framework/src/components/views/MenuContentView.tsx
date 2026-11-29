import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Pressable, StyleSheet, Modal } from 'react-native';
import { ViewContent } from '../../ViewContent';
import { descriptorKey, isDescriptor, readDescriptorProperty } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import { ContentInteractionContext, contentAccessibility, useContentInteraction }
    from '../../providers/ContentInteractionContext';
import { AppstentView } from '../AppstentView';

interface MenuContentViewProps {
    viewContent: ViewContent;
}

export const MenuContentView: React.FC<MenuContentViewProps> = ({ viewContent }) => {
    const interaction = useContentInteraction(viewContent);
    const [isVisible, setIsVisible] = useState(false);
    const views = viewContent.getArray<ViewDescriptor>('views').filter(isDescriptor);
    const title = viewContent.get<string>('title') || '';
    const menuInteraction = {
        ...interaction,
        activate: () => setIsVisible(false),
    };
    if (views.length === 0) {
        return null;
    }

    return (
        <View>
            <TouchableOpacity
                {...contentAccessibility(viewContent, interaction.enabled, 'button')}
                disabled={!interaction.enabled}
                onPress={() => {
                    if (!interaction.enabled) return;
                    interaction.activate?.();
                    setIsVisible(true);
                }}
                style={styles.button}
            >
                <Text style={styles.title}>{title}</Text>
            </TouchableOpacity>
            <Modal
                visible={interaction.enabled && isVisible}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setIsVisible(false)}
            >
                <View style={styles.modalOverlay}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={() => setIsVisible(false)}
                        accessibilityRole="button" accessibilityLabel="Dismiss menu" />
                    <View style={styles.menuContainer}>
                        <ContentInteractionContext.Provider value={menuInteraction}>
                            {views.map((view, index) => (
                                <Pressable key={descriptorKey(view, index)} style={styles.menuItem}
                                    accessible={false} focusable={false}
                                    disabled={readDescriptorProperty(view, 'isEnabled') === false}
                                    onPress={readDescriptorProperty(view, 'tapHandlerName')
                                        ? undefined : () => setIsVisible(false)}>
                                    <AppstentView viewContent={view} />
                                </Pressable>
                            ))}
                        </ContentInteractionContext.Provider>
                    </View>
                </View>
            </Modal>
        </View>
    );
};

const styles = StyleSheet.create({
    button: {
        padding: 10,
    },
    title: {
        fontSize: 16,
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    menuContainer: {
        backgroundColor: 'white',
        borderRadius: 8,
        padding: 10,
        minWidth: 200,
    },
    menuItem: {
        padding: 10,
        borderBottomWidth: 1,
        borderBottomColor: '#f0f0f0',
    },
});
