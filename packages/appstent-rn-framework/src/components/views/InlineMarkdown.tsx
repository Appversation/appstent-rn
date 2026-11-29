import React, { type ReactNode } from 'react';
import { Linking, Platform, Text, type TextStyle } from 'react-native';
import MarkdownIt from 'markdown-it';

const markdown = new MarkdownIt();

const inlineStyles = new Map<string, TextStyle>([
    ['strong', { fontWeight: 'bold' }],
    ['em', { fontStyle: 'italic' }],
    ['a', { textDecorationLine: 'underline' }],
    ['code', { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }],
]);

export function renderInlineMarkdown(text: string): ReactNode[] {
    const tokens = markdown.parseInline(text, {})[0]?.children ?? [];
    const root: ReactNode[] = [];
    const stack = [root];

    tokens.forEach((token, index) => {
        if (token.nesting === -1) {
            stack.pop();
            return;
        }

        const parent = stack[stack.length - 1];
        if (token.nesting === 1) {
            const children: ReactNode[] = [];
            const href = token.attrGet('href');
            const link = href && /^(https?:|mailto:|tel:)/i.test(href) ? href : undefined;
            parent.push(
                <Text
                    key={index}
                    style={inlineStyles.get(token.tag)}
                    accessibilityRole={link ? 'link' : undefined}
                    onPress={link ? () => { Linking.openURL(link).catch(() => {}); } : undefined}
                >
                    {children}
                </Text>,
            );
            stack.push(children);
        } else if (token.type === 'softbreak' || token.type === 'hardbreak') {
            parent.push('\n');
        } else if (token.type === 'code_inline') {
            parent.push(<Text key={index} style={inlineStyles.get('code')}>{token.content}</Text>);
        } else {
            parent.push(token.content);
        }
    });

    return root;
}
