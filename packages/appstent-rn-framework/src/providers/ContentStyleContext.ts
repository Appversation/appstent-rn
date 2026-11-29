import { createContext, useContext } from 'react';
import { ContentFormatUtil } from '../utils/ContentFormatUtil';

export type DesignTokenDocument = Readonly<Record<string, unknown>>;

const reference = /^\{([A-Za-z0-9_.-]+)\}$/;

function tokenValue(value: unknown, tokens?: DesignTokenDocument): unknown {
    const visited = new Set<string>();
    while (typeof value === 'string') {
        const path = reference.exec(value)?.[1];
        if (!path) break;
        if (visited.has(path)) return undefined;
        visited.add(path);
        let entry: unknown = tokens;
        for (const segment of path.split('.')) {
            entry = ownProperty(entry, segment);
        }
        value = ownProperty(entry, '$value');
    }
    return value;
}

function ownProperty(object: unknown, key: string): unknown {
    return object && typeof object === 'object' && Object.prototype.hasOwnProperty.call(object, key)
        ? (object as Record<string, unknown>)[key]
        : undefined;
}

export function createContentStyle(tokens?: DesignTokenDocument) {
    return {
        number(value: unknown): number | undefined {
            const resolved = tokenValue(value, tokens);
            if (typeof resolved === 'string' && typeof value === 'string' && reference.test(value)) {
                const dimension = /^([+-]?(?:\d+\.?\d*|\.\d+))\s*(?:px|pt|dp|sp)$/.exec(resolved.trim());
                return dimension ? ContentFormatUtil.literalNumber(Number(dimension[1])) : undefined;
            }
            return ContentFormatUtil.literalNumber(resolved);
        },
        color(value: unknown): string | undefined {
            return ContentFormatUtil.colorFromString(tokenValue(value, tokens));
        },
        string(value: unknown): string | undefined {
            const resolved = tokenValue(value, tokens);
            return typeof resolved === 'string' ? resolved : undefined;
        },
    };
}

export const defaultContentStyle = createContentStyle();
export const ContentStyleContext = createContext<ReturnType<typeof createContentStyle> | undefined>(undefined);
export const useContentStyle = () => useContext(ContentStyleContext) ?? defaultContentStyle;

export const ContentAppearanceContext = createContext<{
    foregroundColor?: string;
    font?: string;
    fontSize?: number;
    fontWeight?: string;
}>({});
