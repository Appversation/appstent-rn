import React, { useContext } from 'react';
import { NavigationContainer, NavigationContainerRefContext } from '@react-navigation/native';

export function ContentNavigator({ children }: React.PropsWithChildren) {
    const hostNavigation = useContext(NavigationContainerRefContext);
    return hostNavigation ? children : <NavigationContainer>{children}</NavigationContainer>;
}
