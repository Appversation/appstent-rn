import React, { createContext, useContext } from 'react';
import { NavigationContainer, NavigationContainerRefContext } from '@react-navigation/native';
import type { ViewDescriptor } from '../types/ViewContent';

export function ContentNavigator({ children }: React.PropsWithChildren) {
    const hostNavigation = useContext(NavigationContainerRefContext);
    return hostNavigation ? children : <NavigationContainer>{children}</NavigationContainer>;
}

export interface ContentDestination {
    route?: string;
    custom?: ViewDescriptor;
    title?: string;
}

export const contentDestinationScreen = 'AppstentDestination';
export const ContentRouteContext = createContext(false);
