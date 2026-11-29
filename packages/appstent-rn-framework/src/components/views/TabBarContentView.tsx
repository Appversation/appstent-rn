import React, { useState, useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createMaterialTopTabNavigator } from '@react-navigation/material-top-tabs';
import { ViewContent } from '../../ViewContent';
import { descriptorKey, isDescriptor, readDescriptorProperty } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import { AppstentView } from '../AppstentView';
import { ContentNavigator } from '../ContentNavigator';

interface TabBarContentViewProps {
    viewContent: ViewContent;
}

const Tab = createBottomTabNavigator();
const MaterialTopTab = createMaterialTopTabNavigator();

export const TabBarContentView: React.FC<TabBarContentViewProps> = props => (
    <ContentNavigator><TabBarRoutes {...props} /></ContentNavigator>
);

const TabBarRoutes: React.FC<TabBarContentViewProps> = ({ viewContent }) => {
    const [, setSelectedTab] = useState(0);
    const tabs = viewContent.getArray<ViewDescriptor>('tabs').filter(isDescriptor).map((tab, index) => {
        const title = readDescriptorProperty<string>(tab, 'title') || `Tab ${index + 1}`;
        const content = readDescriptorProperty<ViewDescriptor>(tab, 'tabContent');
        const icon = readDescriptorProperty<ViewDescriptor>(tab, 'icon');
        return {
            key: descriptorKey(tab, index),
            name: tab.nodeId || title,
            title,
            content,
            renderIcon: icon ? () => <AppstentView viewContent={icon} /> : undefined,
        };
    });
    const tabStyle = viewContent.get<string>('tabStyle') || 'default';
    const effects = viewContent.get<string>('effects');
    const autorotate = viewContent.get<boolean>('autorotate') || false;
    const authoredAngle = viewContent.get<unknown>('rotationAngle');
    const rotationAngle = typeof authoredAngle === 'number' ? authoredAngle : -10;

    useEffect(() => {
        if (autorotate && tabStyle === 'pageStyle') {
            const timer = setInterval(() => {
                setSelectedTab(prev => (prev < tabs.length - 1 ? prev + 1 : 0));
            }, 3000);
            return () => clearInterval(timer);
        }
    }, [autorotate, tabStyle, tabs.length]);

    if (tabs.length === 0) {
        return null;
    }
    const initialTabId = viewContent.get<string>('initialTabId');
    const initialRouteName = tabs.find(tab => tab.key === initialTabId)?.name ?? tabs[0].name;

    if (tabStyle === 'pageStyle') {
        return (
            <MaterialTopTab.Navigator
                initialRouteName={initialRouteName}
                screenOptions={{
                    tabBarStyle: styles.tabBar,
                    tabBarIndicatorStyle: styles.indicator,
                    tabBarShowIcon: true,
                }}
            >
                {tabs.map(tab => (
                    <MaterialTopTab.Screen
                        key={tab.key}
                        name={tab.name}
                        options={{ title: tab.title, tabBarIcon: tab.renderIcon }}
                    >
                        {() => (
                            <View style={styles.tabContent}>
                                {effects === '3DRotate' ? (
                                    <View style={[
                                        styles.rotatedView,
                                        { transform: [{ rotateY: `${rotationAngle}deg` }] }
                                    ]}>
                                        <AppstentView viewContent={tab.content} />
                                    </View>
                                ) : (
                                    <AppstentView viewContent={tab.content} />
                                )}
                            </View>
                        )}
                    </MaterialTopTab.Screen>
                ))}
            </MaterialTopTab.Navigator>
        );
    }

    return (
        <Tab.Navigator
            initialRouteName={initialRouteName}
            screenOptions={{
                tabBarStyle: styles.tabBar,
                tabBarActiveTintColor: '#007AFF',
                tabBarInactiveTintColor: '#8E8E93',
            }}
        >
            {tabs.map(tab => (
                <Tab.Screen
                    key={tab.key}
                    name={tab.name}
                    options={{ title: tab.title, tabBarIcon: tab.renderIcon }}
                >
                    {() => (
                        <View style={styles.tabContent}>
                            <AppstentView viewContent={tab.content} />
                        </View>
                    )}
                </Tab.Screen>
            ))}
        </Tab.Navigator>
    );
};

const styles = StyleSheet.create({
    tabBar: {
        backgroundColor: 'rgba(255, 255, 255, 0.9)',
    },
    indicator: {
        backgroundColor: '#007AFF',
    },
    tabContent: {
        flex: 1,
    },
    rotatedView: {
        flex: 1,
        transform: [{ perspective: 1000 }],
    },
});
