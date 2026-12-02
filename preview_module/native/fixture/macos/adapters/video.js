import React from 'react';
import { requireNativeComponent } from 'react-native';

const Player = requireNativeComponent('RN3Video');

export default function Video({ source, style, resizeMode, repeat, paused, muted, controls }) {
  return <Player {...{ style, resizeMode, repeat, paused, muted, controls }} uri={source?.uri} />;
}
