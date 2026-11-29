import React, { useContext } from 'react';
import { View, StyleSheet } from 'react-native';
import { ContentFrameContext } from '../ContentLayout';
import { ContentAppearanceContext } from '../../providers/ContentStyleContext';

export function Divider() {
    const frame = useContext(ContentFrameContext);
    const appearance = useContext(ContentAppearanceContext);
    return <View style={[
        frame?.parentAxis === 'width' ? styles.vertical : styles.horizontal,
        { backgroundColor: appearance.foregroundColor ?? '#ccc' },
    ]} />;
}

const styles = StyleSheet.create({
    horizontal: { height: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
    vertical: { width: StyleSheet.hairlineWidth, flexGrow: 1 },
});
