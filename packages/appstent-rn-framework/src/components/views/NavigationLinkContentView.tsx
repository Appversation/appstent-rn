import React, { useContext } from 'react';
import { TouchableOpacity, StyleSheet, View } from 'react-native';
import { StackActions } from '@react-navigation/native';
import type { ViewContent } from '../../ViewContent';
import { readDescriptorProperty } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import { contentAccessibility, useContentInteraction } from '../../providers/ContentInteractionContext';
import { previewPath } from '../ContentPreview';
import { AppstentView } from '../AppstentView';
import { useControlLabel } from '../../providers/CustomContentViewProvider';
import { contentDestinationScreen, ContentRouteContext, useContentNavigators } from '../ContentNavigator';

interface NavigationLinkContentViewProps {
    viewContent: ViewContent;
}

export const NavigationLinkContentView: React.FC<NavigationLinkContentViewProps> = ({ viewContent }) => {
    const navigators = useContentNavigators();
    const hasContentNavigator = useContext(ContentRouteContext);
    const interaction = useContentInteraction(viewContent);
    const triggerView = viewContent.get<ViewDescriptor>('triggerView');
    const custom = viewContent.get('routeType') === 'custom';
    const name = viewContent.get<string>('customViewName', 'customView');
    const route = viewContent.get<string>('route');
    const controlLabel = useControlLabel(triggerView ? [triggerView] : [], interaction);

    if (!triggerView) return null;

    const handlePress = () => {
        if (!interaction.enabled) return;
        controlLabel.activate();
        interaction.activate?.();
        const destination = custom ? name && 'CustomView' : route;
        if (!destination) return;

        if (hasContentNavigator) {
            const stack = navigators.find(navigator => {
                const state = navigator.getState();
                return state?.type === 'stack' && state.routeNames.includes(contentDestinationScreen);
            });
            stack?.dispatch(StackActions.push(contentDestinationScreen, {
                route: custom ? undefined : route,
                origin: previewPath(viewContent),
                custom: custom ? viewContent.descriptor : undefined,
                title: readDescriptorProperty<string>(viewContent.descriptor, 'barTitle', undefined, viewContent.documentProfile),
            }));
            return;
        }

        // Prefer routes inside the closest container, then let the host handle
        // the route through its normal React Navigation parent chain.
        const navigation = navigators.find(navigator => navigator.getState()?.routeNames.includes(destination))
            ?? navigators.at(-1);
        if (custom) {
            navigation?.navigate(destination, { viewContent: viewContent.get('customView') ?? viewContent.descriptor });
        } else {
            navigation?.navigate(destination);
        }
    };

    const accessibility = contentAccessibility(viewContent, interaction.enabled, 'link');
    return (
        <TouchableOpacity
            {...accessibility}
            accessibilityLabel={accessibility.accessibilityLabel ?? controlLabel.label}
            testID={accessibility.testID ?? controlLabel.identifier}
            disabled={!interaction.enabled} onPress={handlePress} style={styles.container}
        >
            <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <AppstentView viewContent={triggerView} />
            </View>
        </TouchableOpacity>
    );
};

const styles = StyleSheet.create({
    container: {
        flexShrink: 1,
    },
});
