export interface ViewDescriptor {
    type?: string;
    schemaVersion?: string;
    nodeId?: string;
    title?: string;
    tapHandlerData?: any;
    [key: string]: any;
}

export enum CacheStatus {
    NONE = 'none',
    CACHED = 'cached',
    UPDATING = 'updating',
    UP_TO_DATE = 'upToDate',
    ERROR = 'error'
}

export interface ViewContentConfig {
    apiKey: string;
    contentEnvironment?: string;
    basePath?: string;
    /** Automatically load the environment's active design tokens when rendering. Defaults to true. */
    automaticallyLoadDesignTokens?: boolean;
}

export interface ViewContentRequestErrorDetails {
    status: number;
    statusText?: string;
    body?: string;
    message?: string;
    contentEnvironment: string;
    url: string;
}

export interface ContentEnvironmentValidationResult {
    contentEnvironment: string;
    isValid: boolean;
    status?: number;
    message?: string;
}
/** Platform whose authored descriptor overrides should be applied. */
export type DocumentProfile = 'ios' | 'android';

/** Supplies original authored JSON, or null when the host denies or cannot resolve the identifier. */
export type ContentDocumentResolver = (
    identifier: string,
    request: { readonly kind: 'include' | 'route'; readonly signal: AbortSignal; readonly origin?: string },
) => Promise<unknown>;
