import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { AppstentLocalization } from './Localization';
import { ViewContent, type ViewContentSnapshot } from './ViewContent';
import { CacheStatus, type ContentDocumentResolver, type DocumentProfile } from './types/ViewContent';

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
    readonly resolveDocument?: ContentDocumentResolver;
    readonly documentVersions?: Readonly<Record<string, number>>;
}

export const ContentScopeContext = createContext<ContentScope | undefined>(undefined);
export const LocalizationContext = createContext<AppstentLocalization | undefined>(undefined);
export const DocumentProfileContext = createContext<DocumentProfile | undefined>(undefined);

interface LocalizationLoadResult {
    localization?: AppstentLocalization;
    error?: Error;
}

/** Load the current environment's catalogs and discard responses from superseded language selections. */
export function useAppstentLocalization(preferredLocales: readonly string[], refreshVersion = 0): LocalizationLoadResult | undefined {
    const request = useConfiguredContentRequest();
    const selection = JSON.stringify(preferredLocales);
    const options = useMemo(() => ({ request, selection, refreshVersion }), [request, selection, refreshVersion]);
    const [loaded, setLoaded] = useState<{
        options: typeof options;
        result: LocalizationLoadResult;
    }>();
    useEffect(() => {
        let active = true;
        void options.request?.loadLocalization(JSON.parse(options.selection)).then(
            localization => { if (active) setLoaded({ options, result: { localization } }); },
            error => { if (active) setLoaded({ options, result: { error } }); },
        );
        return () => { active = false; };
    }, [options]);
    return loaded?.options === options ? loaded.result : undefined;
}

export function useContentScope(
    content: ViewContent | null | undefined,
    inheritedScope?: ContentScope,
    resolvedHostId?: string,
): ContentScope | undefined {
    const context = useContext(ContentScopeContext);
    const parent = inheritedScope ?? context;
    const request = content?.requestContext;
    const documentId = content?.documentId;
    return useMemo(() => {
        if (parent?.resolveDocument) {
            return resolvedHostId === undefined ? parent
                : { ...parent, documentIds: [...parent.documentIds, resolvedHostId] };
        }
        if (!request || documentId === undefined) return parent;
        if (parent?.request === request && parent.documentIds.at(-1) === documentId) return parent;
        return {
            request,
            documentIds: [...(parent?.request === request ? parent.documentIds : []), documentId],
        };
    }, [parent, request, documentId, resolvedHostId]);
}

/** Load a document in the active SDK configuration and revalidate cached content. */
export function useViewContent(contentId: string | null | undefined, localization?: AppstentLocalization) {
    const { scope: _scope, ...result } = useScopedViewContent(contentId, useContext(ContentScopeContext), 'route', undefined, localization);
    return result;
}

export function useScopedViewContent(
    contentId: string | null | undefined, parent: ContentScope | undefined, kind: 'include' | 'route' = 'route', origin?: string, explicitLocalization?: AppstentLocalization,
) {
    const configuredRequest = useConfiguredContentRequest(!parent);
    const request = parent ? parent.request : configuredRequest;
    const [loaded, setLoaded] = useState<ViewContent | null>(null);
    const resolveDocument = parent?.resolveDocument;
    const profile = useContext(DocumentProfileContext);
    const inheritedLocalization = useContext(LocalizationContext);
    const localization = explicitLocalization ?? inheritedLocalization;
    const versions = parent?.documentVersions;
    const version = contentId != null && versions && Object.prototype.hasOwnProperty.call(versions, contentId)
        ? versions[contentId] : 0;
    const host = useHostDocument(contentId, resolveDocument, profile, kind, origin, version, localization);

    useEffect(() => {
        setLoaded(contentId == null || resolveDocument ? null : new ViewContent(contentId, request, profile, localization));
    }, [contentId, request, resolveDocument, profile, localization]);

    // Hide a previous document immediately when the requested ID or scope changes.
    const matching = loaded?.documentId === contentId && loaded?.requestContext === request &&
        loaded?.documentProfile === profile && loaded?.localization === localization;
    const content = resolveDocument ? host.viewContent : matching ? loaded : null;
    const snapshot = useViewContentSnapshot(content);
    const scope = useContentScope(content, parent, resolveDocument && host.viewContent ? contentId ?? undefined : undefined);
    if (resolveDocument) return { ...host, scope };
    const pending = snapshot.cacheStatus === CacheStatus.NONE ||
        snapshot.cacheStatus === CacheStatus.CACHED || snapshot.cacheStatus === CacheStatus.UPDATING;

    return {
        viewContent: snapshot.hasContent ? content : null,
        cacheStatus: snapshot.cacheStatus,
        error: snapshot.error,
        isLoading: contentId != null && pending && !snapshot.hasContent,
        isRefreshing: pending && snapshot.hasContent,
        refresh: content?.refresh ?? emptyRefresh,
        scope,
    };
}

function useHostDocument(
    identifier: string | null | undefined, resolveDocument: ContentDocumentResolver | undefined,
    profile: DocumentProfile | undefined, kind: 'include' | 'route', origin: string | undefined, version: number, localization?: AppstentLocalization,
) {
    const request = useMemo(() => identifier == null || !resolveDocument ? null
        : { identifier, resolveDocument, profile, kind, origin, version, localization }, [identifier, resolveDocument, profile, kind, origin, version, localization]);
    const activeLoad = useRef<{ request: NonNullable<typeof request>; refresh: () => Promise<void> } | null>(null);
    const [loading, setLoading] = useState<typeof request>(null);
    const [result, setResult] = useState<{
        request: NonNullable<typeof request>;
        viewContent: ViewContent | null;
        error: Error | null;
    } | null>(null);

    useEffect(() => {
        if (!request) return;
        const controller = new AbortController();
        const { signal } = controller;
        async function load(active: NonNullable<typeof request>) {
            try {
                const document = await active.resolveDocument(active.identifier, { kind: active.kind, signal, ...(active.origin === undefined ? {} : { origin: active.origin }) });
                if (signal.aborted) return;
                const viewContent = document == null ? null : ViewContent.fromDescriptor(document, active.profile, active.localization);
                if (viewContent && !viewContent.type) throw new Error('Invalid host document.');
                setResult({ request: active, viewContent, error: null });
            } catch (error) {
                if (!signal.aborted) setResult({ request: active, viewContent: null,
                    error: error instanceof Error ? error : new Error(String(error)) });
            }
        }
        let pending: Promise<void> | undefined;
        function refresh(active: NonNullable<typeof request>) {
            if (!pending) {
                setLoading(active);
                pending = load(active).finally(() => {
                    pending = undefined;
                    if (!signal.aborted) setLoading(null);
                });
            }
            return pending;
        }
        activeLoad.current = { request, refresh: () => refresh(request) };
        void refresh(request);
        return () => {
            activeLoad.current = null;
            controller.abort();
        };
    }, [request]);

    const active = result?.request === request ? result : null;
    const refresh = useCallback(() => {
        const load = activeLoad.current;
        return load && load.request === request ? load.refresh() : emptyRefresh();
    }, [request]);
    const pending = request !== null && (active === null || loading === request);
    return {
        viewContent: active?.viewContent ?? null,
        error: active?.error ?? null,
        cacheStatus: pending ? CacheStatus.UPDATING
            : active?.error ? CacheStatus.ERROR : active ? CacheStatus.UP_TO_DATE : CacheStatus.NONE,
        isLoading: pending && !active?.viewContent,
        isRefreshing: pending && !!active?.viewContent,
        refresh,
    };
}
