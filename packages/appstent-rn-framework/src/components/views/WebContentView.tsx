import React, { useState } from 'react';
import { Button, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { ViewContent } from '../../ViewContent';

interface WebContentViewProps {
    viewContent: ViewContent;
}

export const WebContentView: React.FC<WebContentViewProps> = ({ viewContent }) => {
    const [attempt, setAttempt] = useState(0);
    const source = viewContent.get<string>('source', 'url');
    if (!source) {
        return null;
    }

    const embedded = viewContent.get('sourceType') === 'embedded';
    return (
        <WebView
            key={JSON.stringify([embedded, source, attempt])}
            source={embedded ? { html: source } : { uri: source }}
            containerStyle={styles.viewport}
            startInLoadingState
            onHttpError={({ nativeEvent }) => console.warn('WebView HTTP error: ', nativeEvent)}
            renderError={() => (
                <View style={styles.error}>
                    <Text accessibilityRole="alert">Unable to load this web page.</Text>
                    <Button title="Retry" onPress={() => setAttempt(value => value + 1)} />
                </View>
            )}
        />
    );
};

const styles = StyleSheet.create({
    viewport: { alignSelf: 'stretch' },
    error: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16 },
});
