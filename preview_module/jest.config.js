module.exports = {
    preset: 'react-native',
    transformIgnorePatterns: [
        'node_modules/(?!(@appstent/react-native|@react-navigation|@react-native(-community)?|(?:jest-)?react-native(?:-pager-view|-safe-area-context|-screens)?)/)',
    ],
};
