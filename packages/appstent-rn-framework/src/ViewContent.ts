import {
    CacheStatus,
    ContentEnvironmentValidationResult,
    ViewContentConfig,
    ViewContentRequestErrorDetails,
    ViewDescriptor
} from "./types/ViewContent";

import { ViewContentCache } from "./cache/ViewContentCache";
import { decodeViewDescriptor, readDescriptorProperty } from "./ViewDescriptor";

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

export class ViewContent {
    private static config: ViewContentConfig;
    private viewDescriptor: ViewDescriptor;
    private cache: ViewContentCache;
    private static basePath: string;
    private static readonly platformDeploymentStage: DeploymentStage = DeploymentStage.Prod;

    public isLoaded: boolean = false;
    public cacheStatus: CacheStatus = CacheStatus.NONE;
    public error: Error | null = null;

    static configure(config: ViewContentConfig): void {
        this.config = {
            ...config,
            contentEnvironment: this.normalizeContentEnvironment(config.contentEnvironment)
        };
        this.basePath = config.basePath || 
            `https://9ikqzu1k56.execute-api.us-east-2.amazonaws.com/${this.platformDeploymentStage}/content/`;
    }

    static async validateContentEnvironment(contentEnvironment?: string): Promise<ContentEnvironmentValidationResult> {
        this.assertConfigured();

        const normalizedEnvironment = this.normalizeContentEnvironment(contentEnvironment || this.contentEnvironment);
        const response = await this.fetchContent("__appstent/environment", normalizedEnvironment);

        if (response.ok) {
            return {
                contentEnvironment: normalizedEnvironment,
                isValid: true,
                status: response.status
            };
        }

        const error = await this.createRequestError(response, normalizedEnvironment, this.basePath + "__appstent/environment");

        return {
            contentEnvironment: normalizedEnvironment,
            isValid: false,
            status: error.status,
            message: error.message
        };
    }

    static async assertContentEnvironmentIsActive(contentEnvironment?: string): Promise<void> {
        this.assertConfigured();

        const normalizedEnvironment = this.normalizeContentEnvironment(contentEnvironment || this.contentEnvironment);
        const response = await this.fetchContent("__appstent/environment", normalizedEnvironment);

        if (!response.ok) {
            throw await this.createRequestError(response, normalizedEnvironment, this.basePath + "__appstent/environment");
        }
    }

    constructor(contentId: string) {
        this.viewDescriptor = {};
        this.cache = ViewContentCache.getInstance();
        this.loadContent(contentId);
    }

    /**
     * Create a ViewContent instance from a descriptor object (for inline/nested views)
     * @param descriptor The view descriptor object
     * @returns A ViewContent instance with isLoaded = true
     */
    static fromDescriptor(descriptor: unknown): ViewContent {
        const instance = Object.create(ViewContent.prototype) as ViewContent;
        instance.viewDescriptor = decodeViewDescriptor(descriptor);
        instance.isLoaded = true;
        instance.cacheStatus = CacheStatus.CACHED;
        instance.error = null;
        instance.cache = ViewContentCache.getInstance();
        return instance;
    }

    public get type(): string {
        const type = this.get<unknown>('type');
        return typeof type === 'string' ? type : '';
    }

    public get nodeId(): string | undefined {
        const nodeId = this.get<unknown>('nodeId');
        return typeof nodeId === 'string' && nodeId.length > 0 ? nodeId : undefined;
    }

    private async loadContent(contentId: string): Promise<void> {
        // Try to load from cache first
        const cacheKey = ViewContent.cacheKey(contentId);
        const cachedData = await this.cache.retrieve(cacheKey);
        if (cachedData) {
            try {
                this.viewDescriptor = decodeViewDescriptor(JSON.parse(cachedData));
                this.isLoaded = true;
                this.cacheStatus = CacheStatus.CACHED;
            } catch (error) {
                console.error('Error decoding cached content:', error);
            }
        }

        // Always try to update from remote
        this.updateFromRemote(contentId);
    }

    private async updateFromRemote(contentId: string): Promise<void> {
        ViewContent.assertConfigured();

        try {
            this.error = null;
            this.cacheStatus = CacheStatus.UPDATING;
            const response = await ViewContent.fetchContent(contentId);

            if (!response.ok) {
                throw await ViewContent.createRequestError(
                    response,
                    ViewContent.contentEnvironment,
                    `${ViewContent.basePath}${contentId}`
                );
            }

            const data = decodeViewDescriptor(await response.json());
            const jsonString = JSON.stringify(data);
            
            // Only update and store if content has changed
            if (jsonString !== JSON.stringify(this.viewDescriptor)) {
                await this.cache.store(ViewContent.cacheKey(contentId), jsonString);
                this.viewDescriptor = data;
            }
            
            this.cacheStatus = CacheStatus.UP_TO_DATE;
        } catch (error) {
            this.error = error instanceof Error ? error : new Error(String(error));
            console.error('Error loading remote content:', this.error.message);
            this.cacheStatus = CacheStatus.ERROR;
        }

        this.isLoaded = true;
    }

    get<T>(key: string): T | undefined {
        return readDescriptorProperty<T>(this.viewDescriptor, key);
    }

    getArray<T>(key: string): T[] {
        const value = this.get<unknown>(key);
        return Array.isArray(value) ? value : [];
    }

    static clearCache(): void {
        ViewContentCache.getInstance().clear();
    }

    private static get contentEnvironment(): string {
        return this.config?.contentEnvironment || 'prod';
    }

    private static assertConfigured(): void {
        if (!this.config?.apiKey) {
            throw new Error('ViewContent not configured. Call ViewContent.configure() first.');
        }
    }

    private static normalizeContentEnvironment(value?: string): string {
        const normalizedValue = (value || 'prod').trim().toLowerCase();

        if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(normalizedValue)) {
            throw new Error('Invalid contentEnvironment; use 1-63 lowercase letters, numbers, underscores, or hyphens');
        }

        return normalizedValue;
    }

    private static cacheKey(contentId: string): string {
        return `${this.contentEnvironment}:${contentId}`;
    }

    private static fetchContent(contentId: string, contentEnvironment: string = this.contentEnvironment): Promise<Response> {
        const url = `${this.basePath}${contentId}`;

        return fetch(url, {
            method: 'GET',
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json',
                'x-api-key': this.config.apiKey,
                'content-environment': contentEnvironment
            }
        });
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
