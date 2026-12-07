import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Pressable, StyleSheet, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import PagerView from 'react-native-pager-view';
import type { ViewContent } from '../../ViewContent';
import { descriptorKey, isDescriptor } from '../../ViewDescriptor';
import type { ViewDescriptor } from '../../types/ViewContent';
import { useContentInteraction } from '../../providers/ContentInteractionContext';
import { useContentStyle } from '../../providers/ContentStyleContext';
import { AppstentView } from '../AppstentView';
import { ContentNavigator, useContentNavigators } from '../ContentNavigator';
import { useReducedMotion } from '../EntranceMotion';
import { ContentLayoutContext } from '../ContentLayout';
import { ContentMediaActivityContext } from '../ContentMediaActivity';

interface TabBarContentViewProps {
    viewContent: ViewContent;
}

interface ContentTab {
    key: string;
    title: string;
    content?: ViewDescriptor;
    icon?: ViewDescriptor;
}

const Tab = createBottomTabNavigator();
const AnimatedPagerView = Animated.createAnimatedComponent(PagerView);
const pageLayout = { intrinsicRoot: true, pageViewport: true };

export const TabBarContentView: React.FC<TabBarContentViewProps> = ({ viewContent }) => {
    const { enabled, activate } = useContentInteraction(viewContent);
    const tabs: ContentTab[] = viewContent.getArray<ViewDescriptor>('tabs').filter(isDescriptor).map((tab, index) => ({
        key: descriptorKey(tab, index),
        title: viewContent.getFromDescriptor<string>(tab, 'title') || `Tab ${index + 1}`,
        content: viewContent.getFromDescriptor<ViewDescriptor>(tab, 'tabContent'),
        icon: viewContent.getFromDescriptor<ViewDescriptor>(tab, 'icon'),
    }));
    if (tabs.length === 0) return null;

    const initialTabId = viewContent.get<string>('initialTabId');
    const initialIndex = Math.max(0, tabs.findIndex(tab => tab.key === initialTabId));
    if (viewContent.get('tabStyle') === 'pageStyle') {
        const vertical = viewContent.get('pagerAxis') === 'vertical';
        return <ContentPager key={String(vertical)} {...{ tabs, initialIndex, viewContent, vertical, enabled, activate }} />;
    }

    return (
        <ContentNavigator>
            <Tab.Navigator initialRouteName={tabs[initialIndex].key}
                screenListeners={{ tabPress: event => {
                    if (enabled) activate?.();
                    else event.preventDefault();
                } }}
                screenOptions={{
                    headerShown: viewContent.get('isBarHidden') !== true,
                    tabBarStyle: styles.tabBar,
                    tabBarActiveTintColor: '#007AFF',
                    tabBarInactiveTintColor: '#8E8E93',
                }}>
                {tabs.map(tab => (
                    <Tab.Screen key={tab.key} name={tab.key}
                        options={{ title: tab.title, tabBarIcon: tab.icon
                            ? () => <View pointerEvents="none"><AppstentView viewContent={tab.icon} /></View> : undefined }}>
                        {() => (
                            <View style={styles.tabContent}>
                                <AppstentView viewContent={tab.content} />
                            </View>
                        )}
                    </Tab.Screen>
                ))}
            </Tab.Navigator>
        </ContentNavigator>
    );
};

function ContentPager({ tabs, viewContent, initialIndex, vertical, enabled, activate }: {
    tabs: ContentTab[];
    viewContent: ViewContent;
    initialIndex: number;
    vertical: boolean;
    enabled: boolean;
    activate?: () => void;
}) {
    const pager = useRef<PagerView>(null);
    const [selection, setSelection] = useState(() => tabs[initialIndex].key);
    const [initialPage] = useState(initialIndex);
    const activeIndex = Math.max(0, tabs.findIndex(tab => tab.key === selection));
    const [position] = useState(() => new Animated.Value(initialIndex));
    const [offset] = useState(() => new Animated.Value(0));
    const progress = useMemo(() => Animated.add(position, offset), [position, offset]);
    const onPageScroll = useMemo(() => Animated.event([{ nativeEvent: { position, offset } }],
        { useNativeDriver: true }), [position, offset]);
    const navigators = useContentNavigators();
    const parentMediaActive = useContext(ContentMediaActivityContext);
    const rotating = viewContent.get('autorotate') === true;
    const hasEffect = viewContent.get('effects') === '3DRotate';
    const reduceMotion = useReducedMotion(true);
    const tokenStyle = useContentStyle();
    const angle = tokenStyle.number(viewContent.get('rotationAngle')) ?? -10;
    const indexMode = viewContent.get('pageIndexMode');
    const showIndicators = indexMode === 'show' || (indexMode !== 'hide' && !vertical && tabs.length > 1);
    const scrollState = useRef('idle');
    const previousIndex = useRef(activeIndex);
    const selectedId = tabs[activeIndex].key;
    useEffect(() => {
        if (previousIndex.current !== activeIndex || selectedId !== selection) {
            // A live descriptor can move or remove the selected tab.
            pager.current?.setPageWithoutAnimation(activeIndex);
            if (selectedId !== selection) setSelection(selectedId);
        }
        previousIndex.current = activeIndex;
    }, [activeIndex, selection, selectedId]);

    useEffect(() => {
        if (!enabled || !rotating || reduceMotion !== false || tabs.length < 2) return;
        const timer = setInterval(() => {
            if (scrollState.current === 'idle' && navigators.every(navigator => navigator.isFocused()) &&
                (AppState.currentState == null || AppState.currentState === 'active')) {
                pager.current?.setPage((activeIndex + 1) % tabs.length);
            }
        }, 3000);
        return () => clearInterval(timer);
    }, [activeIndex, enabled, navigators, reduceMotion, rotating, tabs.length]);

    return (
        <View style={styles.tabContent}>
            <AnimatedPagerView ref={pager} style={styles.tabContent} initialPage={initialPage}
                orientation={vertical ? 'vertical' : 'horizontal'} scrollEnabled={enabled}
                onPageSelected={({ nativeEvent }) => {
                    const index = nativeEvent.position;
                    if (!tabs[index]) return;
                    previousIndex.current = index;
                    setSelection(tabs[index].key);
                }}
                onPageScrollStateChanged={({ nativeEvent }) => { scrollState.current = nativeEvent.pageScrollState; }}
                onPageScroll={hasEffect && reduceMotion === false ? onPageScroll : undefined}>
                {tabs.map((tab, index) => {
                    const rotation = progress.interpolate({
                        inputRange: [index - 1, index, index + 1],
                        outputRange: [`${angle}deg`, '0deg', `${-angle}deg`],
                        extrapolate: 'clamp',
                    });
                    const transform = [{ perspective: 1000 }, vertical ? { rotateX: rotation } : { rotateY: rotation }];
                    const page = (
                        <ContentMediaActivityContext.Provider value={parentMediaActive && activeIndex === index}>
                            <ContentLayoutContext.Provider value={pageLayout}>
                                <AppstentView viewContent={tab.content} />
                            </ContentLayoutContext.Provider>
                        </ContentMediaActivityContext.Provider>
                    );
                    return (
                        <View key={tab.key} collapsable={false} style={styles.page}
                            accessibilityElementsHidden={activeIndex !== index}
                            importantForAccessibility={activeIndex === index ? undefined : 'no-hide-descendants'}>
                            {hasEffect ? (
                                <Animated.View style={[styles.tabContent, reduceMotion === false && { transform }]}>
                                    {page}
                                </Animated.View>
                            ) : page}
                        </View>
                    );
                })}
            </AnimatedPagerView>
            {showIndicators && (
                <View style={styles.indicators}>
                    {tabs.map((tab, index) => (
                        <Pressable key={tab.key} accessibilityRole="tab" accessibilityLabel={tab.title}
                            accessibilityState={{ selected: activeIndex === index, disabled: !enabled }}
                            disabled={!enabled}
                            onPress={() => {
                                if (!enabled) return;
                                activate?.();
                                if (reduceMotion === false) pager.current?.setPage(index);
                                else pager.current?.setPageWithoutAnimation(index);
                            }}
                            style={styles.indicatorButton}>
                            {tab.icon ? <View pointerEvents="none"><AppstentView viewContent={tab.icon} /></View> :
                                <View style={[styles.dot, activeIndex === index && styles.selectedDot]} />}
                        </Pressable>
                    ))}
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    tabBar: { backgroundColor: 'rgba(255, 255, 255, 0.9)' },
    tabContent: { flex: 1 },
    page: { width: '100%', height: '100%' },
    indicators: { flexDirection: 'row', justifyContent: 'center' },
    indicatorButton: { minWidth: 24, minHeight: 24, alignItems: 'center', justifyContent: 'center' },
    dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#8E8E93' },
    selectedDot: { backgroundColor: '#007AFF' },
});
