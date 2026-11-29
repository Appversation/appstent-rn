import React from 'react';
import { View, StyleSheet } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ViewContent } from '../../ViewContent';
import { descriptorKey, readDescriptorProperty } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import { AppstentView } from '../AppstentView';
import { ContentNavigator } from '../ContentNavigator';

interface NavigationContentViewProps {
    viewContent: ViewContent;
}

const Stack = createNativeStackNavigator();

export const NavigationContentView: React.FC<NavigationContentViewProps> = props => (
    <ContentNavigator><NavigationRoutes {...props} /></ContentNavigator>
);

const NavigationRoutes: React.FC<NavigationContentViewProps> = ({ viewContent }) => {
    const views = viewContent.getArray<ViewDescriptor>('views');
    const isBarHidden = viewContent.get<boolean>('isBarHidden') || false;
    const barTitle = viewContent.get<string>('barTitle') || '';
    const ignoreSafeAreas = viewContent.get<boolean>('ignoreSafeAreas') || false;
    const toolbarViews = viewContent.getArray<ViewDescriptor>('toolbarViews');

    if (views.length === 0) {
        return null;
    }

    return (
        <Stack.Navigator
            screenOptions={{
                headerShown: !isBarHidden,
                headerTitle: barTitle,
                headerRight: () => (
                    <View style={styles.toolbar}>
                        {toolbarViews.map((view, index) => (
                            <AppstentView key={descriptorKey(view, index)} viewContent={view} />
                        ))}
                    </View>
                ),
            }}
        >
            {views.map((view, index) => (
                <Stack.Screen
                    key={descriptorKey(view, index)}
                    name={(view && readDescriptorProperty<string>(view, 'title')) || view?.nodeId || `Screen${index}`}
                >
                    {() => (
                        <View style={[
                            styles.container,
                            ignoreSafeAreas && styles.ignoreSafeAreas
                        ]}>
                            <AppstentView viewContent={view} />
                        </View>
                    )}
                </Stack.Screen>
            ))}
        </Stack.Navigator>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    ignoreSafeAreas: {
        paddingTop: 0,
        paddingBottom: 0,
    },
    toolbar: {
        flexDirection: 'row',
        alignItems: 'center',
    },
});
