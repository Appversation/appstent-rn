import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { createNavigatorFactory, StackRouter, TabRouter, useNavigationBuilder } from '@react-navigation/native';

function Stack(props) {
  const { state, navigation, descriptors, NavigationContent } = useNavigationBuilder(StackRouter, props);
  const { options } = descriptors[state.routes[state.index].key];
  return (
    <NavigationContent>
      <View style={styles.container}>
        {options.headerShown !== false && <View style={styles.bar}>
          {state.index > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={navigation.goBack}>
            <Text style={styles.label}>Back</Text>
          </Pressable>}
          <Text accessibilityRole="header" style={styles.label}>{options.title}</Text>
          {options.headerRight?.({ canGoBack: state.index > 0 })}
        </View>}
        <Screens state={state} descriptors={descriptors} />
      </View>
    </NavigationContent>
  );
}

function Tabs(props) {
  const { state, navigation, descriptors, NavigationContent } = useNavigationBuilder(TabRouter, props);
  return (
    <NavigationContent>
      <View style={styles.container}>
        <Screens state={state} descriptors={descriptors} />
        <View style={styles.bar}>
          {state.routes.map((route, index) => {
            const selected = index === state.index;
            const { options } = descriptors[route.key];
            const color = selected ? options.tabBarActiveTintColor : options.tabBarInactiveTintColor;
            const title = options.title ?? route.name;
            return <Pressable key={route.key} accessibilityRole="tab" accessibilityState={{ selected }}
              accessibilityLabel={title} style={styles.tab} onPress={() => {
                const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!selected && !event.defaultPrevented) navigation.navigate(route.name, route.params);
              }}>
              {options.tabBarIcon?.({ focused: selected, color, size: 20 })}
              <Text style={[styles.label, { color }]}>{title}</Text>
            </Pressable>;
          })}
        </View>
      </View>
    </NavigationContent>
  );
}

function Screens({ state, descriptors }) {
  return state.routes.map((route, index) => {
    const visible = index === state.index;
    return <View key={route.key} style={visible ? styles.container : styles.hidden}
      accessibilityElementsHidden={!visible}>
      {descriptors[route.key].render()}
    </View>;
  });
}

export const createNativeStackNavigator = createNavigatorFactory(Stack);
export const createBottomTabNavigator = createNavigatorFactory(Tabs);

const styles = StyleSheet.create({
  container: { flex: 1 },
  hidden: { display: 'none' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#EEEEEE' },
  tab: { flex: 1, alignItems: 'center' },
  label: { color: '#242424', padding: 8 },
});
