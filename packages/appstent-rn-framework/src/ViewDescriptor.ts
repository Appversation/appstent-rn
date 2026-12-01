import Ajv, { type ValidateFunction } from 'ajv';
import { Platform } from 'react-native';
import schema from './ViewContent.schema.json'; // AppstentAuthor/Shared/ViewContent.schema.json
import { canonicalProperty, platformPropertyKeys, propertySource, resolvePlatformValue, versionedContentIssues, versionedNodeSchema } from './ViewContentPlatformValidation';
import type { DocumentProfile, ViewDescriptor } from './types/ViewContent';

// Children retain their authored keys for the next descriptor's validation.
const descriptorSlots = new Set([
    'views', 'toolbarViews', 'triggerView', 'overlayView', 'label', 'content',
    'sections', 'tabs', 'tabContent', 'icon', 'includedContent',
]);

export function readDescriptorProperty<T>(
    descriptor: ViewDescriptor, key: string, legacyKey?: string, profile?: DocumentProfile,
): T | undefined {
    const canonical = canonicalProperty(key);
    const platform = profile ?? (Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : undefined);
    const source = propertySource(descriptor, canonical, platform, legacyKey);
    const value = source === undefined ? undefined : descriptor[source];
    return (descriptorSlots.has(canonical) ? value : resolvePlatformValue(value, platform)) as T | undefined;
}

export function descriptorKey(descriptor: ViewDescriptor | null | undefined, index: number): string {
    const nodeId = descriptor?.nodeId;
    return typeof nodeId === 'string' && nodeId.length > 0 ? nodeId : `index:${index}`;
}

export function isDescriptor(value: unknown): value is ViewDescriptor {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export interface ViewDescriptorIssue {
    /** JSON pointer within the descriptor document. The empty string denotes the root. */
    readonly path: string;
    readonly message: string;
}

export class ViewDescriptorError extends Error {
    constructor(readonly issues: readonly ViewDescriptorIssue[]) {
        super('Invalid ViewContent descriptor: ' +
            issues.map(({ path, message }) => `${path || '/'} ${message}`).join('; '));
        this.name = 'ViewDescriptorError';
    }
}

const propertyKeys = platformPropertyKeys(schema.definitions);
let schemaValidator: ValidateFunction | undefined;

function schemaIssues(document: unknown) {
    schemaValidator ??= new Ajv({ allErrors: true, jsonPointers: true, format: 'full' }).compile(versionedNodeSchema(schema));
    if (schemaValidator(document)) return [];
    return (schemaValidator.errors ?? []).map(error => ({
        instancePath: error.dataPath,
        keyword: error.keyword,
        message: error.message ?? error.keyword,
        missingProperty: 'missingProperty' in error.params ? error.params.missingProperty : undefined,
    }));
}

export function decodeViewDescriptor(value: unknown): ViewDescriptor {
    if (!isDescriptor(value)) return {};

    const issues = versionedContentIssues(value, propertyKeys, schemaIssues).map(issue => ({
        path: issue.instancePath,
        message: issue.keyword === 'const' && issue.instancePath.endsWith('/schemaVersion')
            ? `must be the supported schema version "${schema['x-appstent-contractVersion']}"`
            : issue.message,
    }));
    if (issues.length > 0) throw new ViewDescriptorError(issues);
    return value;
}
