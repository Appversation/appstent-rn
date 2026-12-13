import React, { useContext, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ViewContent } from '../../ViewContent';
import { ContentScopeContext, DocumentProfileContext, useScopedViewContent } from '../../useViewContent';
import { descriptorKey, isDescriptor } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import { ContentInteractionContext, contentInteraction } from '../../providers/ContentInteractionContext';
import { AppstentView } from '../AppstentView';
import { DocumentLoadStatus } from '../DocumentLoadStatus';
import { CustomContent } from '../../providers/CustomContentViewProvider';
import { ContentNavigator, ContentRouteContext, contentDestinationScreen, type ContentDestination }
    from '../ContentNavigator';

interface NavigationContentViewProps {
    viewContent: ViewContent;
}

type ContentStackParams = {
    AppstentRoot: undefined;
    [contentDestinationScreen]: ContentDestination;
};
const Stack = createNativeStackNavigator<ContentStackParams>();

export const NavigationContentView: React.FC<NavigationContentViewProps> = ({ viewContent }) => {
    const views = viewContent.getArray<ViewDescriptor>('views').filter(isDescriptor);
    const barTitle = viewContent.get<string>('barTitle') ?? '';
    const toolbarViews = viewContent.getArray<ViewDescriptor>('toolbarViews');
    const showsHeader = viewContent.get('isBarHidden') !== true;

    const routes = new Map<string, ViewDescriptor>();
    views.slice(1).forEach(view => {
        const id = viewContent.getFromDescriptor<string>(view, 'navLinkDestination');
        const title = viewContent.getFromDescriptor<string>(view, 'title');
        for (const name of [id, title, view.nodeId]) {
            if (name && !routes.has(name)) routes.set(name, view);
        }
    });
    const inlineDestinations = new Set(views.map(view => {
        const type = viewContent.getFromDescriptor<string>(view, 'type');
        return type === 'navigationLink' && viewContent.getFromDescriptor(view, 'routeType') !== 'custom'
            ? routes.get(viewContent.getFromDescriptor<string>(view, 'route') ?? '') : undefined;
    }));
    const root = views.filter((view, index) => index === 0 ||
        (!inlineDestinations.has(view) && !viewContent.getFromDescriptor(view, 'navLinkDestination')));

    if (views.length === 0) return null;

    return (
        <ContentNavigator>
            <ContentRouteContext.Provider value>
                <Stack.Navigator screenOptions={{ headerShown: showsHeader }}>
                    <Stack.Screen name="AppstentRoot" options={{
                        headerShown: showsHeader && viewContent.descriptor.__appstentPreviewHideRootNavigationBar !== true,
                        title: barTitle,
                        headerRight: () => (
                            <View style={styles.toolbar}>
                                {toolbarViews.map((view, index) => (
                                    <AppstentView key={descriptorKey(view, index)} viewContent={view} />
                                ))}
                            </View>
                        ),
                    }}>
                        {() => (
                            <View style={styles.container}>
                                {root.map((view, index) => (
                                    <AppstentView key={descriptorKey(view, index)} viewContent={view} />
                                ))}
                            </View>
                        )}
                    </Stack.Screen>
                    <Stack.Screen name={contentDestinationScreen} options={({ route }) => ({
                        title: route.params.title === undefined ? barTitle
                            : viewContent.localization?.lookup(route.params.title).value ?? route.params.title,
                    })}>
                        {({ route }) => (
                            <Destination destination={route.params}
                                inline={route.params.route ? routes.get(route.params.route) : undefined} />
                        )}
                    </Stack.Screen>
                </Stack.Navigator>
            </ContentRouteContext.Provider>
        </ContentNavigator>
    );
};

function Destination({ destination, inline }: { destination: ContentDestination; inline?: ViewDescriptor }) {
    const { viewContent, scope, isLoading, refresh } = useScopedViewContent(
        inline ? null : destination.route, useContext(ContentScopeContext), 'route', destination.origin,
    );
    const parent = useContext(ContentInteractionContext);
    const profile = useContext(DocumentProfileContext);
    const custom = useMemo(() => destination.custom ? ViewContent.fromDescriptor(destination.custom, profile) : null,
        [destination.custom, profile]);
    return (
        <View style={styles.container}>
            {custom ? (
                <ContentInteractionContext.Provider value={contentInteraction(custom, parent)}>
                    <CustomContent viewContent={custom} />
                </ContentInteractionContext.Provider>
            ) : inline || viewContent ? (
                <ContentScopeContext.Provider value={scope}>
                    <AppstentView viewContent={inline ?? viewContent} />
                </ContentScopeContext.Provider>
            ) : destination.route ? (
                <DocumentLoadStatus loading={isLoading} retry={refresh} />
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    toolbar: { flexDirection: 'row', alignItems: 'center' },
});
