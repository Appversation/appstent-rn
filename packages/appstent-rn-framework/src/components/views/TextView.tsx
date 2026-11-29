import React from 'react';
import { Text, StyleSheet, type TextStyle } from 'react-native';
import { ViewContent } from '../../ViewContent';

interface TextViewProps {
    viewContent: ViewContent;
}

const textAlignments = new Map<string, TextStyle['textAlign']>([
    ['leading', 'left'],
    ['center', 'center'],
    ['trailing', 'right'],
]);

export const TextView: React.FC<TextViewProps> = ({ viewContent }) => {
    const text = viewContent.get<string>('text');
    const fontSize = viewContent.get<number>('fontSize') || 16;
    const color = viewContent.get<string>('foregroundColor') ?? viewContent.get<string>('color') ?? '#000000';
    const alignment = viewContent.get<string>('textAlignment') ?? '';
    const textAlign = textAlignments.get(alignment) ?? viewContent.get<TextStyle['textAlign']>('textAlign') ?? 'left';

    if (!text) {
        return null;
    }

    return (
        <Text style={[styles.text, { fontSize, color, textAlign }]}>
            {text}
        </Text>
    );
};

const styles = StyleSheet.create({
    text: {
        flexWrap: 'wrap',
    },
});
