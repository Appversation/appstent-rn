import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ViewContent, type ViewContentSnapshot } from './ViewContent';
import { CacheStatus } from './types/ViewContent';

const emptySnapshot: ViewContentSnapshot = { hasContent: false, cacheStatus: CacheStatus.NONE, error: null };
const getEmptySnapshot = () => emptySnapshot;
const emptySubscribe = () => () => {};
const emptyRefresh = () => Promise.resolve();
const getNoRequest = () => undefined;

export function useConfiguredContentRequest(enabled = true): ViewContent['requestContext'] {
    return useSyncExternalStore(
        enabled ? ViewContent.subscribeToConfiguration : emptySubscribe,
        enabled ? ViewContent.getRequestContext : getNoRequest,
    );
}

export function useViewContentSnapshot(content: ViewContent | null | undefined): ViewContentSnapshot {
    return useSyncExternalStore(content?.subscribe ?? emptySubscribe, content?.getSnapshot ?? getEmptySnapshot);
}

interface ContentScope {
    readonly request: ViewContent['requestContext'];
    readonly documentIds: readonly string[];
}

export const ContentScopeContext = createContext<ContentScope | undefined>(undefined);

export function useContentScope(
    content: ViewContent | null | undefined,
    inheritedScope?: ContentScope,
): ContentScope | undefined {
    const context = useContext(ContentScopeContext);
    const parent = inheritedScope ?? context;
    const request = content?.requestContext;
    const documentId = content?.documentId;
    return useMemo(() => {
        if (!request || documentId === undefined) return parent;
        return {
            request,
            documentIds: [...(parent?.request === request ? parent.documentIds : []), documentId],
        };
    }, [parent, request, documentId]);
}

/** Load a document in the active SDK configuration and revalidate cached content. */
export function useViewContent(contentId: string | null | undefined) {
    return useScopedViewContent(contentId, useContext(ContentScopeContext));
}

export function useScopedViewContent(contentId: string | null | undefined, parent: ContentScope | undefined) {
    const configuredRequest = useConfiguredContentRequest(!parent);
    const request = parent ? parent.request : configuredRequest;
    const [loaded, setLoaded] = useState<ViewContent | null>(null);

    useEffect(() => {
        setLoaded(contentId == null ? null : new ViewContent(contentId, request));
    }, [contentId, request]);

    // Hide a previous document immediately when the requested ID or scope changes.
    const content = loaded?.documentId === contentId && loaded?.requestContext === request ? loaded : null;
    const snapshot = useViewContentSnapshot(content);
    const pending = snapshot.cacheStatus === CacheStatus.NONE ||
        snapshot.cacheStatus === CacheStatus.CACHED || snapshot.cacheStatus === CacheStatus.UPDATING;

    return {
        viewContent: snapshot.hasContent ? content : null,
        cacheStatus: snapshot.cacheStatus,
        error: snapshot.error,
        isLoading: contentId != null && pending && !snapshot.hasContent,
        isRefreshing: pending && snapshot.hasContent,
        refresh: content?.refresh ?? emptyRefresh,
    };
}
