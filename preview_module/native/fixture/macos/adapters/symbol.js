import React from 'react';
import { Image } from 'react-native';

export function SFSymbol({ name, color, resizeMode, style }) {
  return <Image source={{ uri: `appstent-symbol://symbol/${encodeURIComponent(name)}` }}
    tintColor={color} {...{ resizeMode, style }} />;
}
