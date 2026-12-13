import { createContext, useContext, type ReactNode } from 'react';
import { useWindowDimensions } from 'react-native';
import { ViewContent } from '../ViewContent';
import { DocumentProfileContext, LocalizationContext } from '../useViewContent';
import { isDescriptor } from '../ViewDescriptor';
import type { ViewDescriptor } from '../types/ViewContent';
import { ContentInteractionContext, authoredAction, type ContentActionHandler, type ContentInteraction }
    from './ContentInteractionContext';
import { ContentDataContext, type ContentImageResolver } from './ContentDataContext';
import type { CustomContentDataProvider } from './CustomContentDataProvider';
import { useContentStyle, type createContentStyle } from './ContentStyleContext';

export interface CustomContentViewContext {
    viewContent: ViewContent;
    viewName: string;
    dataProvider?: CustomContentDataProvider;
    resolveImageSource?: ContentImageResolver;
    performAction?: ContentActionHandler;
    isEnabled: boolean;
    style: ReturnType<typeof createContentStyle>;
}

export interface CustomContentViewProvider {
    customViewFromName(viewName: string, context: CustomContentViewContext): ReactNode;
    visibilityFromRule?(ruleName: string, ruleValue: string): boolean;
}

export const nativeContentControls = new Set(['link', 'navigationLink', 'menu', 'disclosureGroup']);

export function isContentVisible(
    content: ViewContent,
    dataProvider?: CustomContentDataProvider,
    provider?: CustomContentViewProvider,
    dimensions?: { width: number; height: number },
): boolean {
    const field = content.get<string>('fieldVisibility');
    if (field && dataProvider?.visibilityForFieldName?.(field) === false) return false;
    const rules = content.getArray<{
        ruleName?: string; ruleValue?: string; starts?: string; end?: string; duration?: number;
    }>('visibility');
    if (rules.length === 0) return true;

    const now = new Date();
    const minute = (value: unknown) => {
        const match = typeof value === 'string' && /^(\d{2}):(\d{2})$/.exec(value);
        if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) return undefined;
        return Number(match[1]) * 60 + Number(match[2]);
    };

    return rules.every(rule => {
        if (!rule || typeof rule.ruleName !== 'string') return true;
        const { ruleName, ruleValue = '', starts, end, duration } = rule;
        if (customVisibilityProvider?.visibility(ruleName, ruleValue) === false) return false;
        switch (ruleName) {
            case 'schedule': {
                const match = starts && /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):(\d{2})$/.exec(starts);
                const start = match ? new Date(Number(match[3]), Number(match[1]) - 1,
                    Number(match[2]), Number(match[4]), Number(match[5]), Number(match[6])).getTime()
                    : Date.parse(starts ?? '');
                return !Number.isFinite(start) ||
                    (now.getTime() >= start && (duration == null || now.getTime() < start + duration * 60_000));
            }
            case 'daily': {
                const start = minute(starts);
                const finish = minute(end);
                const current = now.getHours() * 60 + now.getMinutes();
                return start === undefined || finish === undefined ||
                    (finish < start ? current >= start || current <= finish : current >= start && current <= finish);
            }
            case 'horizontalSizeClass':
            case 'verticalSizeClass': {
                const size = ruleName === 'horizontalSizeClass' ? dimensions?.width : dimensions?.height;
                return size === undefined || (size >= 600) === (ruleValue === 'regular');
            }
            default:
                return provider?.visibilityFromRule?.(ruleName, ruleValue) !== false;
        }
    });
}

export const CustomViewContext = createContext<CustomContentViewProvider | undefined>(undefined);

export function inferredLabel(
    contents: ViewContent[],
    dataProvider?: CustomContentDataProvider,
    provider?: CustomContentViewProvider,
    dimensions?: { width: number; height: number },
): string | undefined {
    const labels = contents.flatMap(content => {
        if (content.get('isDecorative') === true || !isContentVisible(content, dataProvider, provider, dimensions)) {
            return [];
        }
        const field = content.get<string>('dynamicText');
        const label = content.get<string>('accessibilityLabel') ?? (field && dataProvider?.stringForFieldName(field)) ??
            content.get<string>('previewText') ?? content.get<string>('text') ?? content.get<string>('title');
        if (label) return [label];
        const children = content.getArray<ViewDescriptor>('views').filter(isDescriptor)
            .map(child => ViewContent.fromDescriptor(child, content.documentProfile, content.localization))
            .filter(child => !child.get('tapHandlerName') && !nativeContentControls.has(child.type));
        return [inferredLabel(children, dataProvider, provider, dimensions)].filter(Boolean);
    });
    return labels.join(', ') || undefined;
}

export function useControlLabel(labels: (ViewContent | ViewDescriptor)[], interaction: ContentInteraction) {
    const provider = useContext(CustomViewContext);
    const { dataProvider } = useContext(ContentDataContext);
    const dimensions = useWindowDimensions();
    const profile = useContext(DocumentProfileContext);
    const localization = useContext(LocalizationContext);
    const contents = labels.map(label => label instanceof ViewContent ? label : ViewContent.fromDescriptor(label, profile, localization));
    return {
        label: inferredLabel(contents, dataProvider, provider, dimensions),
        identifier: contents.length === 1 ? contents[0].get<string>('accessibilityIdentifier') : undefined,
        activate: () => {
            if (!interaction.enabled) return;
            for (const content of contents) {
                if (isContentVisible(content, dataProvider, provider, dimensions)) {
                    authoredAction(content, interaction.performAction)?.();
                }
            }
        },
    };
}

export function CustomContent({ viewContent }: { viewContent: ViewContent }) {
    const provider = useContext(CustomViewContext);
    const { dataProvider, resolveImageSource } = useContext(ContentDataContext);
    const style = useContentStyle();
    const { enabled, performAction } = useContext(ContentInteractionContext);
    const viewName = viewContent.get<string>('customViewName', 'customView') ?? '';
    const context = { viewContent, viewName, dataProvider, resolveImageSource, style, performAction, isEnabled: enabled };
    return provider ? provider.customViewFromName(viewName, context)
        : customViewProvider?.viewForContent(viewContent, context) ?? null;
}

let customViewProvider: CustomViewProvider | null = null;
let customVisibilityProvider: CustomVisibilityProvider | null = null;

export interface CustomViewProvider {
    viewForContent(viewContent: ViewContent, context: CustomContentViewContext): ReactNode;
}

export interface CustomVisibilityProvider {
    visibility(ruleName: string, ruleValue: string): boolean;
}

export const setCustomViewProvider = (provider: CustomViewProvider | null) => {
    customViewProvider = provider;
};

export const setCustomVisibilityProvider = (provider: CustomVisibilityProvider | null) => {
    customVisibilityProvider = provider;
};
