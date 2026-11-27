import { ViewContentCache } from '../cache/ViewContentCache';

export interface ViewDescriptor {
    type?: string;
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
    deploymentStage?: string;
    contentEnvironment?: string;
    basePath?: string;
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
