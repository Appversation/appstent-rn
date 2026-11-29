import React, { useContext } from 'react';
import { TouchableOpacity, StyleSheet, View } from 'react-native';
import { NavigationContext, StackActions } from '@react-navigation/native';
import type { ViewContent } from '../../ViewContent';
import type { ViewDescriptor } from '../../types/ViewContent';
import { contentAccessibility, useContentInteraction } from '../../providers/ContentInteractionContext';
import { AppstentView } from '../AppstentView';
import { useControlLabel } from '../../providers/CustomContentViewProvider';
import { contentDestinationScreen, ContentRouteContext } from '../ContentNavigator';

interface NavigationLinkContentViewProps {
    viewContent: ViewContent;
}

export const NavigationLinkContentView: React.FC<NavigationLinkContentViewProps> = ({ viewContent }) => {
    const navigation = useContext(NavigationContext);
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
        if (!navigation || (custom ? !name : !route)) return;

        if (hasContentNavigator) {
            navigation.dispatch(StackActions.push(contentDestinationScreen, {
                route: custom ? undefined : route,
                custom: custom ? viewContent.descriptor : undefined,
                title: viewContent.get('barTitle'),
            }));
        } else if (custom) {
            navigation.navigate('CustomView', { viewContent: viewContent.get('customView') ?? viewContent.descriptor });
        } else if (route) {
            navigation.navigate(route);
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
