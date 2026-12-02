import React from 'react';
import { WebView as NativeWebView } from '../node_modules/react-native-webview/lib/index';

export function WebView({ containerStyle, ...props }) {
  return <NativeWebView {...props}
    containerStyle={[{ alignSelf: 'stretch', width: '100%' }, containerStyle]} />;
}
