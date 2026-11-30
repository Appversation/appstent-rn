module.exports = {
  preset: 'react-native',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation|react-native-pager-view|react-native-safe-area-context|react-native-screens|react-native-tab-view|standard-navigation)/)',
  ],
};
