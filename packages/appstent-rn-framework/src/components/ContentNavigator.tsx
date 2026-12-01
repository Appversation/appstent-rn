import React, { createContext, useContext, useMemo } from 'react';
import { NavigationContainer, NavigationContext, NavigationIndependentTree, ThemeContext } from '@react-navigation/native';
import type { ViewDescriptor } from '../types/ViewContent';

type ScreenNavigation = NonNullable<React.ContextType<typeof NavigationContext>>;
const ParentNavigationContext = createContext<readonly ScreenNavigation[]>([]);

export function useContentNavigators() {
    const current = useContext(NavigationContext);
    const parents = useContext(ParentNavigationContext);
    return useMemo(() => current ? [current, ...parents] : parents, [current, parents]);
}

export function ContentNavigator({ children }: React.PropsWithChildren) {
    const parents = useContentNavigators();
    const theme = useContext(ThemeContext);
    // Sibling content navigators each need their own registration and state.
    return (
        <ParentNavigationContext.Provider value={parents}>
            <NavigationIndependentTree>
                <NavigationContainer theme={theme}>{children}</NavigationContainer>
            </NavigationIndependentTree>
        </ParentNavigationContext.Provider>
    );
}

export interface ContentDestination {
    route?: string;
    origin?: string;
    custom?: ViewDescriptor;
    title?: string;
}

export const contentDestinationScreen = 'AppstentDestination';
export const ContentRouteContext = createContext(false);
