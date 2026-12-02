import React from 'react';
import { Platform } from 'react-native';
import './build/shell';

if (React.version !== '19.1.4' || Platform.OS !== 'macos' || !global.HermesInternal) {
  throw new Error('Expected React 19.1.4 and native macOS Hermes');
}
