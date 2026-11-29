import React from 'react';
import { WebView } from 'react-native-webview';
import { ViewContent } from '../../ViewContent';

interface WebContentViewProps {
    viewContent: ViewContent;
}

export const WebContentView: React.FC<WebContentViewProps> = ({ viewContent }) => {
    const source = viewContent.get<string>('source', 'url');
    if (!source) {
        return null;
    }

    const embedded = viewContent.get('sourceType') === 'embedded';
    return (
        <WebView
            source={embedded ? { html: source } : { uri: source }}
            style={{ flex: 1, alignSelf: 'stretch' }}
            onError={(syntheticEvent) => {
                const { nativeEvent } = syntheticEvent;
                console.warn('WebView error: ', nativeEvent);
            }}
            onHttpError={(syntheticEvent) => {
                const { nativeEvent } = syntheticEvent;
                console.warn('WebView HTTP error: ', nativeEvent);
            }}
        />
    );
};
