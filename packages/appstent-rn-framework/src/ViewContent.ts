import {
    CacheStatus,
    ContentEnvironmentValidationResult,
    DocumentProfile,
    ViewContentConfig,
    ViewContentRequestErrorDetails,
    ViewDescriptor
} from "./types/ViewContent";

import { Sha256 } from "@aws-crypto/sha256-js";

import { ViewContentCache } from "./cache/ViewContentCache";
import { decodeViewDescriptor, isDescriptor, readDescriptorProperty } from "./ViewDescriptor";
import { AppstentLocalization, isLocalizedField } from "./Localization";
import { RemoteLocalization } from "./RemoteLocalization";
import type { DesignTokenDocument } from "./providers/ContentStyleContext";

export { ViewDescriptorError, type ViewDescriptorIssue } from "./ViewDescriptor";

enum DeploymentStage {
    Demo = 'demo',
    Staging = 'staging',
    Prod = 'prod'
}

export class ViewContentRequestError extends Error {
    readonly status: number;
    readonly statusText?: string;
    readonly body?: string;
    readonly contentEnvironment: string;
    readonly url: string;

    constructor(details: ViewContentRequestErrorDetails) {
        const serverMessage = details.message || details.body || details.statusText || 'Unknown server error';

        super(
            `Appstent content request failed with status ${details.status} ` +
            `for contentEnvironment "${details.contentEnvironment}": ${serverMessage}`
        );

        this.name = 'ViewContentRequestError';
        this.status = details.status;
        this.statusText = details.statusText;
        this.body = details.body;
        this.contentEnvironment = details.contentEnvironment;
        this.url = details.url;
    }
}

export interface ViewContentSnapshot {
    readonly hasContent: boolean;
    readonly cacheStatus: CacheStatus;
    readonly error: Error | null;
}

export interface ActiveDesignTokens {
    readonly contentEnvironment: string;
    readonly designTokens: Readonly<Record<string, unknown>> | null;
    readonly tokens: DesignTokenDocument | null;
}

interface ContentRequestContext {
    readonly basePath: string;
    readonly contentEnvironment: string;
    readonly cacheScope: string;
    readonly automaticallyLoadDesignTokens: boolean;
    fetchDocument(contentId: string, environment: string): Promise<Response>;
    loadDesignTokens(): Promise<DesignTokenDocument | null>;
    loadLocalization(preferredLocales: readonly string[], onMissingKey?: (key: string) => void): Promise<AppstentLocalization>;
}

const initialSnapshot: ViewContentSnapshot = {
    hasContent: false,
    cacheStatus: CacheStatus.NONE,
    error: null,
};

const includeReservedKeys = new Set(['type', 'source', 'id', 'nodeId', 'previewId', 'schemaVersion', 'includedContent']);

export class ViewContent {
    private static requestContext: ContentRequestContext | undefined;
    private static readonly configurationListeners = new Set<() => void>();
    private static readonly platformDeploymentStage: DeploymentStage = DeploymentStage.Prod;

    private viewDescriptor: ViewDescriptor = {};
    private readonly cache = ViewContentCache.getInstance();
    private readonly listeners = new Set<() => void>();
    private snapshot = initialSnapshot;
    private pending?: Promise<void>;

    readonly documentId?: string;
    readonly requestContext?: ContentRequestContext;

    static readonly getRequestContext = () => ViewContent.requestContext;

    static readonly subscribeToConfiguration = (listener: () => void) => {
        ViewContent.configurationListeners.add(listener);
        return () => { ViewContent.configurationListeners.delete(listener); };
    };

    static configure(config: ViewContentConfig): void {
        const { apiKey, automaticallyLoadDesignTokens = true } = config;
        const contentEnvironment = this.normalizeContentEnvironment(config.contentEnvironment);
        const basePath = config.basePath ||
            `https://9ikqzu1k56.execute-api.us-east-2.amazonaws.com/${this.platformDeploymentStage}/content/`;

        // Old environment-only cache entries have no endpoint or account provenance.
        // Use a new namespace and keep the API key out of persisted storage keys.
        const hash = new Sha256();
        hash.update(JSON.stringify([basePath, contentEnvironment, apiKey]));
        const cacheScope = Array.from(hash.digestSync(), byte => byte.toString(16).padStart(2, '0')).join('');

        if (apiKey && this.requestContext?.cacheScope === cacheScope &&
            this.requestContext.automaticallyLoadDesignTokens === automaticallyLoadDesignTokens) return;

        let tokenLoad: Promise<DesignTokenDocument | null> | undefined;
        const remoteLocalization = new RemoteLocalization(cacheScope, contentEnvironment,
            path => request.fetchDocument(path, contentEnvironment));
        const request: ContentRequestContext = {
            basePath,
            contentEnvironment,
            cacheScope,
            automaticallyLoadDesignTokens,
            loadLocalization: (locales, onMissingKey) => remoteLocalization.load(locales, onMissingKey),
            fetchDocument: (contentId, environment) => fetch(basePath + contentId, {
                method: 'GET',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'x-api-key': apiKey,
                    'content-environment': environment,
                },
            }),
            loadDesignTokens: () => {
                tokenLoad ??= this.requestDesignTokens(request).then(result => result.tokens, error => {
                    if (error instanceof ViewContentRequestError && error.status === 404) return null;
                    tokenLoad = undefined;
                    throw error;
                });
                return tokenLoad;
            },
        };
        this.requestContext = apiKey ? request : undefined;
        this.configurationListeners.forEach(listener => listener());
    }

    /** Fetch the current environment's active token document and report request failures to the caller. */
    static async fetchActiveDesignTokens(): Promise<ActiveDesignTokens> {
        return this.requestDesignTokens(this.configuredRequest());
    }

    /** Load only the published catalogs in the active locale chain. Call again to refresh. */
    static async loadLocalization(
        preferredLocales: readonly string[], onMissingKey?: (key: string) => void,
    ): Promise<AppstentLocalization> {
        return this.configuredRequest().loadLocalization(preferredLocales, onMissingKey);
    }

    private static async requestDesignTokens(request: ContentRequestContext): Promise<ActiveDesignTokens> {
        const path = '__appstent/design-tokens';
        const { basePath, contentEnvironment } = request;
        const response = await request.fetchDocument(path, contentEnvironment);
        if (!response.ok) {
            throw await this.createRequestError(response, contentEnvironment, basePath + path);
        }

        const body: unknown = await response.json();
        if (!isDescriptor(body) || (body.tokens !== null && !isDescriptor(body.tokens))) {
            throw new Error('Appstent design token response must contain a tokens object or null.');
        }

        return {
            contentEnvironment,
            designTokens: isDescriptor(body.designTokens) ? body.designTokens : null,
            tokens: body.tokens,
        };
    }

    static async validateContentEnvironment(contentEnvironment?: string): Promise<ContentEnvironmentValidationResult> {
        const request = this.configuredRequest();
        const environment = this.normalizeContentEnvironment(contentEnvironment || request.contentEnvironment);
        const path = '__appstent/environment';
        const response = await request.fetchDocument(path, environment);

        if (response.ok) {
            return { contentEnvironment: environment, isValid: true, status: response.status };
        }

        const error = await this.createRequestError(response, environment, request.basePath + path);
        return {
            contentEnvironment: environment,
            isValid: false,
            status: error.status,
            message: error.message
        };
    }

    static async assertContentEnvironmentIsActive(contentEnvironment?: string): Promise<void> {
        const request = this.configuredRequest();
        const environment = this.normalizeContentEnvironment(contentEnvironment || request.contentEnvironment);
        const path = '__appstent/environment';
        const response = await request.fetchDocument(path, environment);

        if (!response.ok) {
            throw await this.createRequestError(response, environment, request.basePath + path);
        }
    }

    constructor(
        content: string | ViewDescriptor, requestContext = ViewContent.getRequestContext(),
        readonly documentProfile?: DocumentProfile,
        readonly localization?: AppstentLocalization,
    ) {
        if (typeof content === 'string') {
            this.documentId = content;
            this.requestContext = requestContext;
            this.startLoad(true);
        } else {
            this.viewDescriptor = decodeViewDescriptor(content);
            this.snapshot = { hasContent: true, cacheStatus: CacheStatus.CACHED, error: null };
        }
    }

    /** Create loaded content from an inline descriptor. */
    static fromDescriptor(descriptor: unknown, profile?: DocumentProfile, localization?: AppstentLocalization): ViewContent {
        return new ViewContent(isDescriptor(descriptor) ? descriptor : {}, undefined, profile, localization);
    }

    /** Read the complete decoded descriptor, including custom payload fields. */
    get descriptor(): Readonly<ViewDescriptor> {
        return this.viewDescriptor;
    }

    /** Apply presentation overrides to a copy of the resolved document. */
    withIncludeOverrides(wrapper: ViewContent): ViewContent {
        const overrides = Object.entries(wrapper.viewDescriptor).filter(([key]) => {
            const property = key.replace(/^(ios|android):/, '');
            return !includeReservedKeys.has(property) && !property.startsWith('__appstentPreview');
        });
        return ViewContent.fromDescriptor(
            { ...this.viewDescriptor, ...Object.fromEntries(overrides) }, this.documentProfile ?? wrapper.documentProfile,
            this.localization ?? wrapper.localization,
        );
    }

    get isLoaded(): boolean {
        return this.snapshot.hasContent || this.snapshot.cacheStatus === CacheStatus.ERROR;
    }

    get cacheStatus(): CacheStatus {
        return this.snapshot.cacheStatus;
    }

    get error(): Error | null {
        return this.snapshot.error;
    }

    readonly getSnapshot = (): ViewContentSnapshot => this.snapshot;

    readonly subscribe = (listener: () => void): (() => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };

    /** Revalidate against the request configuration captured by this instance. */
    readonly refresh = (): Promise<void> => this.startLoad(false);

    public get type(): string {
        const type = this.get<unknown>('type');
        return typeof type === 'string' ? type : '';
    }

    public get nodeId(): string | undefined {
        const nodeId = this.get<unknown>('nodeId');
        return typeof nodeId === 'string' && nodeId.length > 0 ? nodeId : undefined;
    }

    private startLoad(readCache: boolean): Promise<void> {
        if (this.documentId === undefined) return Promise.resolve();
        if (this.pending) return this.pending;

        this.pending = this.loadContent(this.documentId, readCache).finally(() => { this.pending = undefined; });
        return this.pending;
    }

    private async loadContent(contentId: string, readCache: boolean): Promise<void> {
        // Defer loading until startLoad has registered the in-flight promise.
        await Promise.resolve();
        try {
            const request = this.requestContext ?? ViewContent.missingConfiguration();
            const cacheKey = `v2:${request.cacheScope}:${contentId}`;
            if (readCache) {
                const cachedData = await this.cache.retrieve(cacheKey);
                if (cachedData) {
                    const initialDescriptor = this.viewDescriptor;
                    try {
                        this.viewDescriptor = decodeViewDescriptor(JSON.parse(cachedData));
                    } catch (_error) {
                        // An unreadable cache entry can be replaced by the remote response.
                    }
                    if (this.viewDescriptor !== initialDescriptor) {
                        this.publish({ hasContent: true, cacheStatus: CacheStatus.CACHED, error: null });
                    }
                }
            }

            if (this.cacheStatus !== CacheStatus.CACHED || !readCache) {
                this.publish({ ...this.snapshot, cacheStatus: CacheStatus.UPDATING, error: null });
            }

            const response = await request.fetchDocument(contentId, request.contentEnvironment);
            if (!response.ok) {
                throw await ViewContent.createRequestError(
                    response, request.contentEnvironment, request.basePath + contentId,
                );
            }

            const data = decodeViewDescriptor(await response.json());
            const json = JSON.stringify(data);
            if (!this.snapshot.hasContent || json !== JSON.stringify(this.viewDescriptor)) {
                await this.cache.store(cacheKey, json);
                this.viewDescriptor = data;
            }

            this.publish({ hasContent: true, cacheStatus: CacheStatus.UP_TO_DATE, error: null });
        } catch (error) {
            this.publish({
                ...this.snapshot,
                cacheStatus: CacheStatus.ERROR,
                error: error instanceof Error ? error : new Error(String(error)),
            });
        }
    }

    private publish(snapshot: ViewContentSnapshot): void {
        this.snapshot = snapshot;
        this.listeners.forEach(listener => listener());
    }

    get<T>(key: string, legacyKey?: string): T | undefined {
        return this.getFromDescriptor<T>(this.viewDescriptor, key, legacyKey);
    }

    /** Read a nested entry using the same authored platform rules as this document. */
    getFromDescriptor<T>(descriptor: ViewDescriptor, key: string, legacyKey?: string): T | undefined {
        const value = readDescriptorProperty<T>(descriptor, key, legacyKey, this.documentProfile);
        if (!this.localization || typeof value !== 'string') return value;
        const owner = readDescriptorProperty<string>(this.viewDescriptor, 'type', undefined, this.documentProfile);
        return isLocalizedField(owner ?? '', key, descriptor !== this.viewDescriptor)
            ? this.localization.lookup(value).value as T : value;
    }

    getArray<T>(key: string): T[] {
        const value = this.get<unknown>(key);
        return Array.isArray(value) ? value : [];
    }

    static clearCache(): void {
        ViewContentCache.getInstance().clear();
    }

    private static configuredRequest(): ContentRequestContext {
        return this.requestContext ?? this.missingConfiguration();
    }

    private static missingConfiguration(): never {
        throw new Error('ViewContent not configured. Call ViewContent.configure() first.');
    }

    private static normalizeContentEnvironment(value?: string): string {
        const normalizedValue = (value || 'prod').trim().toLowerCase();

        if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(normalizedValue)) {
            throw new Error('Invalid contentEnvironment; use 1-63 lowercase letters, numbers, underscores, or hyphens');
        }

        return normalizedValue;
    }

    private static async createRequestError(
        response: Response,
        contentEnvironment: string,
        url: string
    ): Promise<ViewContentRequestError> {
        const body = await this.readResponseBody(response);
        const message = this.extractErrorMessage(body);

        return new ViewContentRequestError({
            status: response.status,
            statusText: response.statusText,
            body,
            message,
            contentEnvironment,
            url
        });
    }

    private static async readResponseBody(response: Response): Promise<string | undefined> {
        try {
            const body = await response.text();
            return body || undefined;
        } catch (_error) {
            return undefined;
        }
    }

    private static extractErrorMessage(body?: string): string | undefined {
        if (!body) return undefined;

        try {
            const parsedBody = JSON.parse(body);

            if (typeof parsedBody === 'string') return parsedBody;
            if (typeof parsedBody.message === 'string') return parsedBody.message;
            if (typeof parsedBody.error === 'string') return parsedBody.error;
        } catch (_error) {
            return body;
        }

        return body;
    }
}
