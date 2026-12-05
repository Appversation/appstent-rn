import type { AppstentViewProps, ContentDocumentResolver, DocumentProfile } from '@appstent/react-native';
import sdkManifest from '@appstent/react-native/package.json';

export const previewComponentName = 'AppstentPreview';
export const bridgeVersion = 1;
export const sdkVersion = sdkManifest.version;

type DocumentRequest = Parameters<ContentDocumentResolver>[1] & {
    readonly surfaceId: string;
    readonly revision: string;
    readonly requestId: number;
    readonly identifier: string;
};

// Native adapters send an immutable, complete snapshot for each revision.
export interface PreviewSnapshot {
    readonly bridgeVersion: number;
    readonly revision: string;
    readonly profile: DocumentProfile;
    readonly document: unknown;
    readonly designTokens?: AppstentViewProps['designTokens'];
    readonly values?: Readonly<Record<string, string>>;
    readonly visibility?: Readonly<Record<string, boolean>>;
    readonly nativeCustomViews?: readonly string[];
    readonly allowedActions?: readonly string[];
    readonly interactionMode?: 'sample' | 'livePreview';
    /** Names already registered with the platform font runtime by the host. */
    readonly fontFamilies?: Readonly<Record<string, string>>;
    readonly viewport?: Readonly<{ width: number; height: number }>;
    /** Match the centered logical viewport used by Author's desktop renderers. */
    readonly centerDocument?: boolean;
}

/** Revision-local presentation changes. Native adapters send cumulative state. */
export interface PreviewControls {
    readonly selectedPath?: string | null;
    readonly invalidations?: Readonly<Record<string, number>>;
    readonly motionReplay?: number;
}

export type PreviewFailure = 'unsupported_bridge' | 'unsupported_profile' | 'invalid_snapshot' | 'invalid_document';

type RevisionEvent =
    | { type: 'revisionAccepted' }
    | { type: 'layoutReady'; width: number; height: number }
    | { type: 'failure'; code: PreviewFailure }
    | { type: 'previewSelection'; path: string }
    | { type: 'motionReplayed'; replay: number }
    | { type: 'action'; name: string; data: unknown };

export type PreviewEvent = { surfaceId: string } & (
    | { type: 'runtimeReady'; bridgeVersion: number; sdkVersion: string; profiles: readonly DocumentProfile[]; capabilities: readonly string[] }
    | (RevisionEvent & { revision: string })
);

// The JS adapter supplies host-owned resources. Native initial props are data only.
export interface PreviewHost {
    onEvent(event: PreviewEvent): void;
    resolveDocument?(request: DocumentRequest): ReturnType<ContentDocumentResolver>;
    resolveImage?: AppstentViewProps['resolveImageSource'];
    renderCustomView?: NonNullable<AppstentViewProps['customViewProvider']>['customViewFromName'];
}

export function usableSize(width: number, height: number): boolean {
    return Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;
}
