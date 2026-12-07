import React from 'react';
import { ActivityIndicator, Button, StyleSheet, Text, View } from 'react-native';

export function DocumentLoadStatus({ loading, retry }: { loading?: boolean; retry: () => Promise<void> }) {
    return (
        <View style={styles.container}>
            {loading ? <ActivityIndicator accessibilityLabel="Loading content" /> : (
                <>
                    <Text accessibilityRole="alert">Unable to load this content.</Text>
                    <Button title="Retry" onPress={() => { void retry(); }} />
                </>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flexGrow: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16 },
});
