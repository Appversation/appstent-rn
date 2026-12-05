import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { NativeEventEmitter, NativeModules, requireNativeComponent, type ViewProps } from 'react-native';
import { PreviewSurface } from './PreviewSurface';
import type { PreviewControls, PreviewEvent, PreviewHost, PreviewSnapshot } from './bridge';

interface SnapshotMessage {
    surfaceId: string;
    sequence: number;
    json: string | null;
    controls?: PreviewControls;
}

interface NativeBridge {
    addListener(name: string): void;
    removeListeners(count: number): void;
    getSnapshot(surfaceId: string): Promise<SnapshotMessage | null>;
    emitEvent(event: PreviewEvent): void;
    resolveDocument(surfaceId: string, revision: string, requestId: number, identifier: string, kind: string): Promise<string | null>;
    cancelDocument(surfaceId: string, revision: string, requestId: number): void;
}

type NativeContentProps = ViewProps & { preview: { surfaceId: string; revision: string; name: string } };
let IOSNativeContent: ReturnType<typeof requireNativeComponent<NativeContentProps>> | undefined;
let AndroidNativeContent: ReturnType<typeof requireNativeComponent<NativeContentProps>> | undefined;

export function NativePreviewRoot({
    surfaceId, systemImageScheme, iosHostResources, androidHostResources, androidImages,
}: {
    surfaceId: string;
    systemImageScheme?: string;
    iosHostResources?: boolean;
    androidHostResources?: boolean;
    androidImages?: { authority: string; symbols: string[] };
}) {
    const bridge = NativeModules.AppstentPreviewBridge as NativeBridge | undefined;
    const [state, setState] = useState<SnapshotMessage>();

    useEffect(() => {
        if (!bridge) return;
        let active = true;
        let sequence = -1;
        const receive = (message: SnapshotMessage | null) => {
            if (!active || !message || message.surfaceId !== surfaceId || message.sequence <= sequence) return;
            sequence = message.sequence;
            setState(message);
        };
        const subscription = new NativeEventEmitter(bridge).addListener('appstentPreviewSnapshot', receive);
        void bridge.getSnapshot(surfaceId).then(receive, () => {});
        return () => { active = false; subscription.remove(); };
    }, [bridge, surfaceId]);

    const current = state?.surfaceId === surfaceId ? state : undefined;
    const json = current?.json;
    const snapshot = useMemo(() => json == null ? null : JSON.parse(json) as PreviewSnapshot, [json]);
    const revision = snapshot?.revision;
    const customViews = snapshot?.nativeCustomViews;

    const onEvent = useCallback((event: PreviewEvent) => bridge?.emitEvent(event), [bridge]);
    const host = useMemo<PreviewHost | undefined>(() => bridge && ({
        onEvent,
        resolveImage: iosHostResources
            ? (name, kind) => ({ uri: `appstent-preview-image://${kind}/?name=${encodeURIComponent(name)}` })
            : androidImages
                ? (name, kind) => kind === 'local' || androidImages.symbols.includes(name)
                    ? { uri: `content://${androidImages.authority}/${kind}/${encodeURIComponent(name)}` }
                    : undefined
            : systemImageScheme
                ? (name, kind) => kind === 'system' ? { uri: `${systemImageScheme}://symbol/${encodeURIComponent(name)}` } : undefined
                : undefined,
        renderCustomView: (iosHostResources || androidHostResources) && revision && customViews
            ? (name, { isEnabled, style, viewContent }) => {
                if (!customViews.includes(name)) return null;
                const NativeContent = androidHostResources
                    ? (AndroidNativeContent ??= requireNativeComponent<NativeContentProps>('AppstentAndroidPreviewSlot'))
                    : (IOSNativeContent ??= requireNativeComponent<NativeContentProps>('APPreviewNativeContent'));
                const width = style.number(viewContent.get('width'));
                const height = style.number(viewContent.get('height'));
                return <NativeContent preview={{ surfaceId, revision, name }}
                    style={{ width: width ?? '100%', height: height ?? '100%' }}
                    pointerEvents={isEnabled ? 'auto' : 'none'} />;
            }
            : undefined,
        async resolveDocument({ surfaceId: id, revision, requestId, identifier, kind, signal }) {
            if (signal.aborted) return null;
            const cancel = () => bridge.cancelDocument(id, revision, requestId);
            signal.addEventListener('abort', cancel);
            try {
                const json = await bridge.resolveDocument(id, revision, requestId, identifier, kind);
                return signal.aborted || json == null ? null : JSON.parse(json);
            } finally {
                signal.removeEventListener('abort', cancel);
            }
        },
    }), [bridge, onEvent, systemImageScheme, iosHostResources, androidHostResources, androidImages, surfaceId, revision, customViews]);

    return <PreviewSurface key={surfaceId} surfaceId={surfaceId}
        snapshot={snapshot} controls={current?.controls} host={host} />;
}
