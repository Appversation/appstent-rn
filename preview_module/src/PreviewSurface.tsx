import { AppstentView, ViewContent, type ContentDocumentResolver, type DocumentProfile } from '@appstent/react-native';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { bridgeVersion, sdkVersion, usableSize, type PreviewControls, type PreviewFailure, type PreviewHost, type PreviewSnapshot } from './bridge';

const emptyTokens = Object.freeze({});

interface PreviewSurfaceProps {
    surfaceId: string;
    snapshot?: PreviewSnapshot | null;
    host?: PreviewHost;
    controls?: PreviewControls;
}

const descriptorSlots = new Set([
    'views', 'toolbarViews', 'triggerView', 'overlayView', 'label', 'content',
    'sections', 'tabs', 'tabContent', 'icon', 'includedContent',
]);
const capabilities = ['authoredSelection', 'documentInvalidation', 'fontFamilies', 'motionReplay', 'nativeCustomViews'] as const;

function prepareDocument(value: unknown, profile: DocumentProfile, nativeViews: readonly string[] | undefined, path = '$', preservePaths = true): unknown {
    if (Array.isArray(value)) return value.map((entry, index) => prepareDocument(entry, profile, nativeViews, `${path}[${index}]`, preservePaths));
    if (!value || typeof value !== 'object') return value;
    const fields = Object.entries(value);
    const descriptor = fields.some(([name, entry]) =>
        (name === 'type' || name === 'ios:type' || name === 'android:type') && typeof entry === 'string');
    const result = Object.fromEntries(fields.map(([name, entry]) =>
        [name, descriptorSlots.has(name.replace(/^(ios|android):/, ''))
            ? prepareDocument(entry, profile, nativeViews, `${path}.${name}`, preservePaths) : entry]));
    if (descriptor && (!preservePaths || typeof result.__appstentPreviewPath !== 'string' || !result.__appstentPreviewPath)) {
        result.__appstentPreviewPath = path;
    }
    if (descriptor && nativeViews) {
        const read = (key: string, alias = key) => {
            const authored = [`${profile}:${key}`, `${profile}:${alias}`, key, alias]
                .find(candidate => Object.prototype.hasOwnProperty.call(result, candidate));
            return authored === undefined ? undefined : result[authored];
        };
        const customView = read('customViewName', 'customView');
        if (read('type') === 'custom' && typeof customView === 'string' && nativeViews.includes(customView)) {
            // Native screens have no intrinsic Yoga size. Give their authored wrapper a size on unspecified axes.
            for (const axis of ['Width', 'Height'] as const) {
                const dimension = axis.toLowerCase();
                const fill = `fillMax${axis}`;
                const modifier = read('fillModifier');
                const authored = [
                    read(dimension), read(`ideal${axis}`), read(`percent${axis}`, `percent_${dimension}`),
                    read(`min${axis}`, `min_${dimension}`), read(`max${axis}`, `max_${dimension}`), read(`fixed${axis}`), read(fill),
                ];
                if (modifier !== fill && modifier !== 'fillMaxSize' && authored.every(value => value === undefined)) {
                    result[fill] = true;
                }
            }
        }
    }
    return result;
}

function prepareSnapshot(surfaceId: string, snapshot: PreviewSnapshot) {
    if (snapshot.bridgeVersion !== bridgeVersion) return 'unsupported_bridge';
    if (snapshot.profile !== 'ios' && snapshot.profile !== 'android') {
        return 'unsupported_profile';
    }
    if (typeof surfaceId !== 'string' || !surfaceId.trim() || typeof snapshot.revision !== 'string' ||
        !snapshot.revision.trim() || (snapshot.viewport && !usableSize(snapshot.viewport.width, snapshot.viewport.height)) ||
        (snapshot.centerDocument !== undefined && typeof snapshot.centerDocument !== 'boolean') ||
        (snapshot.interactionMode !== undefined && snapshot.interactionMode !== 'sample' && snapshot.interactionMode !== 'livePreview') ||
        (snapshot.fontFamilies !== undefined && (snapshot.fontFamilies === null || typeof snapshot.fontFamilies !== 'object' ||
            Array.isArray(snapshot.fontFamilies) || Object.entries(snapshot.fontFamilies).some(([key, name]) =>
                !key.trim() || typeof name !== 'string' || !name.trim()))) ||
        (snapshot.nativeCustomViews !== undefined && (!Array.isArray(snapshot.nativeCustomViews) ||
            snapshot.nativeCustomViews.some(name => typeof name !== 'string'))) ||
        (snapshot.allowedActions !== undefined && (!Array.isArray(snapshot.allowedActions) ||
            snapshot.allowedActions.some(name => typeof name !== 'string')))) return 'invalid_snapshot';

    try {
        const content = ViewContent.fromDescriptor(
            prepareDocument(snapshot.document, snapshot.profile, snapshot.nativeCustomViews), snapshot.profile,
        );
        if (content.type) return content;
    } catch {
        // The host receives a stable code, without document contents in diagnostics.
    }
    return 'invalid_document';
}

function Presentation({ surfaceId, snapshot, host, content, controls }: {
    surfaceId: string;
    snapshot: PreviewSnapshot;
    host?: PreviewHost;
    content: ViewContent;
    controls?: PreviewControls;
}) {
    const { revision, viewport, values, visibility, designTokens, allowedActions, interactionMode, fontFamilies } = snapshot;
    const live = interactionMode === 'livePreview';
    const replay = live ? controls?.motionReplay ?? 0 : 0;
    const active = useRef(false);
    const frame = useRef<number | null>(null);
    const reportedLayout = useRef(false);
    const requestCount = useRef(0);
    const resolveHostDocument = host?.resolveDocument;
    const { profile, nativeCustomViews } = snapshot;
    const resolveDocument = useCallback<ContentDocumentResolver>(async (identifier, request) => {
        const document = await resolveHostDocument?.({ ...request, identifier, surfaceId, revision, requestId: ++requestCount.current });
        return request.signal.aborted || document == null ? null
            : prepareDocument(document, profile, nativeCustomViews, `${request.origin ?? '$'} -> ${identifier}`, false);
    }, [resolveHostDocument, surfaceId, revision, profile, nativeCustomViews]);

    useLayoutEffect(() => {
        active.current = true;
        return () => {
            active.current = false;
            if (frame.current !== null) cancelAnimationFrame(frame.current);
            frame.current = null;
        };
    }, []);

    const onSelect = useCallback((path: string) => {
        if (active.current) host?.onEvent({ type: 'previewSelection', path, surfaceId, revision });
    }, [host, surfaceId, revision]);
    const resolveFontFamily = useCallback((name: string) =>
        fontFamilies && Object.prototype.hasOwnProperty.call(fontFamilies, name) ? fontFamilies[name] : undefined,
    [fontFamilies]);
    const reportedReplay = useRef(0);
    useEffect(() => {
        if (replay <= reportedReplay.current) return;
        reportedReplay.current = replay;
        host?.onEvent({ type: 'motionReplayed', replay, surfaceId, revision });
    }, [replay, host, surfaceId, revision]);

    function onLayout({ nativeEvent: { layout: { width, height } } }: LayoutChangeEvent) {
        if (!active.current || reportedLayout.current || frame.current !== null || !usableSize(width, height)) return;
        frame.current = requestAnimationFrame(() => {
            frame.current = null;
            if (!active.current) return;
            reportedLayout.current = true;
            host?.onEvent({ type: 'layoutReady', surfaceId, revision, width, height });
        });
    }

    return (
        <View style={viewport ?? { flex: 1 }} onLayout={onLayout} collapsable={false}>
            <SafeAreaProvider style={snapshot.centerDocument
                ? { flex: 1, justifyContent: 'center', alignItems: 'center' }
                : { flex: 1 }}>
                <AppstentView
                    viewContent={content}
                    resolveDocument={resolveDocument}
                    designTokens={designTokens ?? emptyTokens}
                    preview={{
                        documentVersions: controls?.invalidations,
                        showIncludeLoadErrors: interactionMode === 'sample',
                        selectedPath: live ? controls?.selectedPath : undefined,
                        onSelect: live ? onSelect : undefined,
                        resolveFontFamily,
                        motionReplay: replay,
                    }}
                    customDataProvider={{
                        stringForFieldName: name => values && Object.prototype.hasOwnProperty.call(values, name)
                            ? values[name] : undefined,
                        visibilityForFieldName: name => visibility && Object.prototype.hasOwnProperty.call(visibility, name)
                            ? visibility[name] : undefined,
                    }}
                    resolveImageSource={host?.resolveImage}
                    customViewProvider={{
                        customViewFromName: host?.renderCustomView ?? (() => null),
                        visibilityFromRule: (name, value) => {
                            const userState = values?.user_state;
                            if (!userState || (name !== 'user_state' && name !== 'userState')) return true;
                            if (value === 'loggedIn') return userState === 'logged_in';
                            if (value === 'loggedOut') return userState === 'logged_out';
                            return userState === value;
                        },
                    }}
                    onAction={(name, data) => {
                        if (active.current && allowedActions?.includes(name)) {
                            host?.onEvent({ type: 'action', surfaceId, revision, name, data });
                        }
                    }}
                />
            </SafeAreaProvider>
        </View>
    );
}

export function PreviewSurface({ surfaceId, snapshot, host, controls }: PreviewSurfaceProps) {
    const prepared = useMemo(() => snapshot ? prepareSnapshot(surfaceId, snapshot) : null, [surfaceId, snapshot]);
    const onEvent = host?.onEvent;
    useLayoutEffect(() => {
        onEvent?.({ type: 'runtimeReady', surfaceId, bridgeVersion, sdkVersion, profiles: ['ios', 'android'], capabilities });
    }, [onEvent, surfaceId]);

    const revision = snapshot?.revision;
    const failure: PreviewFailure | undefined = typeof prepared === 'string' ? prepared : undefined;
    const accepted = prepared instanceof ViewContent;
    useLayoutEffect(() => {
        if (revision === undefined) return;
        if (failure) onEvent?.({ type: 'failure', code: failure, surfaceId, revision });
        else if (accepted) onEvent?.({ type: 'revisionAccepted', surfaceId, revision });
    }, [onEvent, surfaceId, revision, failure, accepted]);

    if (!accepted || !snapshot) return null;
    return <Presentation key={JSON.stringify([surfaceId, revision])} {...{ surfaceId, snapshot, host, controls }} content={prepared} />;
}
