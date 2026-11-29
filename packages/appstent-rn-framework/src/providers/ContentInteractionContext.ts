import { createContext, useContext } from 'react';
import type { ViewProps } from 'react-native';
import type { ViewContent } from '../ViewContent';

export type ContentActionHandler = (name: string, data: unknown) => void;

export interface ContentInteraction {
    content?: ViewContent;
    enabled: boolean;
    performAction?: ContentActionHandler;
    ownAction?: () => void;
    activate?: () => void;
}

export const ContentInteractionContext = createContext<ContentInteraction>({ enabled: true });

export function authoredAction(
    content: ViewContent, performAction?: ContentActionHandler,
): (() => void) | undefined {
    const name = content.get<string>('tapHandlerName');
    return typeof name === 'string' && name.trim() && content.get('isEnabled') !== false
        ? () => performAction?.(name, content.get('tapHandlerData'))
        : undefined;
}

export function contentInteraction(
    content: ViewContent, parent: ContentInteraction, handler = parent.performAction,
): ContentInteraction {
    const enabled = parent.enabled && content.get('isEnabled') !== false;
    const performAction = enabled ? handler : undefined;
    const ownAction = enabled ? authoredAction(content, performAction) : undefined;
    const ancestor = parent.activate;
    return {
        content,
        enabled,
        performAction,
        ownAction,
        activate: enabled && (ownAction || ancestor) ? () => {
            ownAction?.();
            ancestor?.();
        } : undefined,
    };
}

export function useContentInteraction(content: ViewContent): ContentInteraction {
    const current = useContext(ContentInteractionContext);
    return current.content === content ? current : contentInteraction(content, current);
}

const roles = new Map<string, ViewProps['accessibilityRole']>([
    ['button', 'button'], ['header', 'header'], ['image', 'image'], ['link', 'link'], ['toggle', 'togglebutton'],
]);

export function contentAccessibility(
    content: ViewContent, enabled: boolean, fallbackRole?: ViewProps['accessibilityRole'],
) {
    const decorative = content.get('isDecorative') === true;
    const role = content.get<string>('accessibilityRole');
    const traits = content.getArray<string>('accessibilityTraits');
    const selected = role === 'selected' || traits.includes('selected');
    const accessibilityLabel = content.get<string>('accessibilityLabel');
    const accessibilityHint = content.get<string>('accessibilityHint');
    const accessibilityRole = [role, ...traits].map(value => roles.get(value ?? '')).find(Boolean) ?? fallbackRole;
    return {
        accessible: decorative ? false : accessibilityRole || accessibilityLabel || accessibilityHint || selected
            ? true : undefined,
        accessibilityElementsHidden: decorative || undefined,
        importantForAccessibility: decorative ? 'no-hide-descendants' as const : undefined,
        accessibilityLabel,
        accessibilityHint,
        accessibilityRole,
        testID: content.get<string>('accessibilityIdentifier'),
        accessibilityState: !enabled || selected ? {
            disabled: !enabled || undefined, selected: selected || undefined,
        } : undefined,
    };
}
