import React, { useContext } from 'react';
import { I18nManager, Text, type TextStyle } from 'react-native';
import { ViewContent } from '../../ViewContent';
import { ContentDataContext } from '../../providers/ContentDataContext';
import { ContentFormatUtil } from '../../utils/ContentFormatUtil';
import { ContentAppearanceContext, useContentStyle } from '../../providers/ContentStyleContext';
import { ContentPreviewContext } from '../ContentPreview';
import { renderInlineMarkdown } from './InlineMarkdown';

interface TextViewProps {
    viewContent: ViewContent;
    fallbackText?: string;
    defaultStyle?: TextStyle;
}

const semanticSizes = new Map([
    ['largeTitle', 34],
    ['title', 28],
    ['title2', 22],
    ['title3', 20],
    ['headline', 17],
    ['subheadline', 15],
    ['body', 17],
    ['callout', 16],
    ['footnote', 13],
    ['caption', 12],
    ['caption2', 11],
]);

const fontWeights = new Map<string, TextStyle['fontWeight']>([
    ['ultraLight', '100'],
    ['thin', '200'],
    ['light', '300'],
    ['regular', '400'],
    ['medium', '500'],
    ['semibold', '600'],
    ['bold', '700'],
    ['heavy', '800'],
    ['black', '900'],
]);

export const TextView: React.FC<TextViewProps> = ({ viewContent, fallbackText, defaultStyle }) => {
    const { dataProvider } = useContext(ContentDataContext);
    const contentStyle = useContentStyle();
    const appearance = useContext(ContentAppearanceContext);
    const resolveFont = useContext(ContentPreviewContext)?.resolveFontFamily;
    const field = viewContent.get<string>('dynamicText');
    const dynamicText = field ? dataProvider?.stringForFieldName(field) : undefined;
    const text = dynamicText ?? (viewContent.get<string>('previewText') || viewContent.get<string>('text')) ?? fallbackText;
    if (!text) return null;

    const alignment = viewContent.get<string>('textAlignment');
    const leading = I18nManager.isRTL ? 'right' : 'left';
    const trailing = I18nManager.isRTL ? 'left' : 'right';
    const textAlign = alignment === 'center' ? 'center'
        : alignment === 'trailing' ? trailing
        : alignment === 'leading' ? leading
        : viewContent.get<TextStyle['textAlign']>('textAlign') ?? leading;
    const font = contentStyle.string(viewContent.get('font')) ?? appearance.font ?? 'body';
    const semanticSize = semanticSizes.get(font);
    const authoredSize = contentStyle.number(viewContent.get('fontSize')) ?? appearance.fontSize;
    const hasExplicitSize = authoredSize !== undefined && authoredSize > 0;
    const fontSize = hasExplicitSize ? authoredSize : semanticSize ?? 17;
    const emphasis = viewContent.getArray<string>('textEmphasis');
    const weight = fontWeights.get(contentStyle.string(viewContent.get('fontWeight')) ?? appearance.fontWeight ?? '');
    const lineLimit = ContentFormatUtil.literalNumber(viewContent.get('lineLimit'));
    const style: TextStyle = {
        ...defaultStyle,
        color: contentStyle.color(viewContent.get('foregroundColor', 'color')) ?? appearance.foregroundColor ?? defaultStyle?.color,
        fontSize,
        lineHeight: Math.round(fontSize * 1.25),
        includeFontPadding: false,
        fontFamily: semanticSize === undefined && hasExplicitSize && !font.startsWith('{') ? (resolveFont ? resolveFont(font) : font) : undefined,
        fontWeight: emphasis.includes('bold') ? 'bold' : weight ?? (font === 'headline' ? 'bold' : undefined),
        fontStyle: emphasis.includes('italic') ? 'italic' : undefined,
        textDecorationLine: emphasis.includes('underline') ? 'underline' : defaultStyle?.textDecorationLine,
        textAlign,
    };

    return (
        <Text style={style} numberOfLines={lineLimit !== undefined && lineLimit >= 0 ? Math.floor(lineLimit) : undefined}>
            {viewContent.get<boolean>('isMarkdown') ? renderInlineMarkdown(text) : text}
        </Text>
    );
};
