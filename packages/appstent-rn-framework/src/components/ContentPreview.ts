import { createContext } from 'react';
import type { ViewContent } from '../ViewContent';

export interface ContentPreviewOptions {
    readonly documentVersions?: Readonly<Record<string, number>>;
    readonly showIncludeLoadErrors?: boolean;
    readonly selectedPath?: string | null;
    readonly onSelect?: (path: string) => void;
    readonly resolveFontFamily?: (name: string) => string | undefined;
    readonly motionReplay?: number;
}

export const ContentPreviewContext = createContext<ContentPreviewOptions | undefined>(undefined);

export function previewPath(content: ViewContent): string | undefined {
    const path: unknown = content.descriptor.__appstentPreviewPath;
    return typeof path === 'string' ? path : undefined;
}
