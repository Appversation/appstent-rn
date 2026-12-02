import React from 'react';
import { processColor, requireNativeComponent, StyleSheet, View } from 'react-native';

const Gradient = requireNativeComponent('RN3LinearGradient');

export default function LinearGradient({ colors, start, end, style, children }) {
  return <View style={style}>
    <Gradient pointerEvents="none" style={StyleSheet.absoluteFill}
      colors={colors.map(processColor)} start={start} end={end} />
    {children}
  </View>;
}
