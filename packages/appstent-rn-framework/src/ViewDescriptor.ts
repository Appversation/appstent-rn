import Ajv, { type ValidateFunction } from 'ajv';
import { Platform } from 'react-native';
import schema from './ViewContent.schema.json'; // AppstentAuthor/Shared/ViewContent.schema.json
import type { ViewDescriptor } from './types/ViewContent';

const aliases: Readonly<Record<string, string>> = {
    textAlignment: 'text_alignment',
    percentWidth: 'percent_width',
    percentHeight: 'percent_height',
    minWidth: 'min_width',
    maxWidth: 'max_width',
    minHeight: 'min_height',
    maxHeight: 'max_height',
    overlayView: 'overlay_view',
};

function ownValue(descriptor: ViewDescriptor, key: string): unknown {
    return Object.prototype.hasOwnProperty.call(descriptor, key) ? descriptor[key] : undefined;
}

export function readDescriptorProperty<T>(descriptor: ViewDescriptor, key: string, legacyKey?: string): T | undefined {
    const alias = legacyKey ?? ownValue(aliases, key);
    const platform = Platform.OS;
    const resolve = (prefix: string) => {
        const value = ownValue(descriptor, prefix + key);
        return alias ? value ?? ownValue(descriptor, prefix + alias) ?? value : value;
    };

    if (key !== 'nodeId' && key !== 'schemaVersion' && (platform === 'ios' || platform === 'android')) {
        const override = resolve(platform + ':');
        if (override !== undefined && override !== null) return override as T;
    }
    return resolve('') as T | undefined;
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

let validateVersionedNode: ValidateFunction | undefined;

function versionedNodeValidator(): ValidateFunction {
    if (validateVersionedNode) return validateVersionedNode;

    const { viewContent, versionedViewContentRules, typeSpecificViewContent } = schema.definitions;
    // Use the authoring rules for each node and visit child views separately to
    // apply platform overrides and avoid validating the same subtree through several schema refs.
    validateVersionedNode = new Ajv({ allErrors: true, jsonPointers: true }).compile({
        ...viewContent,
        allOf: [{ $ref: '#/definitions/versionedViewContentRules' }],
        definitions: {
            ...schema.definitions,
            viewContent: { type: 'object' },
            versionedViewContent: { type: 'object' },
            versionedViewContentRules,
            typeSpecificViewContent: {
                allOf: typeSpecificViewContent.oneOf.flatMap(({ properties }) => properties ? [{
                    if: { required: ['type'], properties: { type: properties.type } },
                    then: { properties },
                }] : []),
            },
        },
    });
    return validateVersionedNode;
}

export function decodeViewDescriptor(value: unknown): ViewDescriptor {
    if (!isDescriptor(value)) return {};

    const issues: ViewDescriptorIssue[] = [];
    visit(value, '', false, issues);
    if (issues.length > 0) throw new ViewDescriptorError(issues);
    return value;
}

function visit(node: unknown, path: string, inheritedVersion: boolean, issues: ViewDescriptorIssue[]): void {
    if (!isDescriptor(node)) return;

    const versioned = inheritedVersion || Object.prototype.hasOwnProperty.call(node, 'schemaVersion');
    const read = (key: string) => readDescriptorProperty<unknown>(node, key);
    if (versioned) {
        const keys = new Set(Object.keys(node).concat(Object.keys(aliases)));
        for (const key of Object.keys(node)) {
            if (key.startsWith(Platform.OS + ':')) keys.add(key.slice(Platform.OS.length + 1));
        }
        const effectiveNode = Object.fromEntries(Array.from(keys, key => [key, read(key)]));
        for (const [key, fields] of [['sections', ['title', 'views']], ['tabs', ['title', 'tabContent', 'icon']]] as const) {
            const entries = effectiveNode[key];
            if (Array.isArray(entries)) {
                effectiveNode[key] = entries.map(entry => isDescriptor(entry) ? {
                    ...entry,
                    ...Object.fromEntries(fields.map(field => [field, readDescriptorProperty(entry, field)])),
                } : entry);
            }
        }
        const validate = versionedNodeValidator();
        if (!validate(effectiveNode)) {
            for (const error of validate.errors ?? []) {
                if (error.keyword !== 'if') {
                    const message = error.keyword === 'const' && error.dataPath === '/schemaVersion'
                        ? `must be the supported schema version "${schema['x-appstent-contractVersion']}"`
                        : error.message ?? error.keyword;
                    issues.push({ path: path + error.dataPath, message });
                }
            }
        }
    }

    for (const key of ['views', 'toolbarViews', 'label', 'content']) {
        const children = read(key);
        if (Array.isArray(children)) {
            children.forEach((child, index) => visit(child, `${path}/${key}/${index}`, versioned, issues));
        } else if (key === 'content') {
            visit(children, path + '/content', versioned, issues);
        }
    }
    for (const key of ['triggerView', 'overlayView', 'overlay_view']) {
        const child = read(key);
        if (key === 'overlay_view' && child === read('overlayView')) continue;
        visit(child, path + '/' + key, versioned, issues);
    }
    const sections = read('sections');
    if (Array.isArray(sections)) {
        sections.forEach((section, index) => {
            const views = isDescriptor(section) && readDescriptorProperty(section, 'views');
            if (Array.isArray(views)) {
                views.forEach((child, childIndex) => visit(child, `${path}/sections/${index}/views/${childIndex}`, versioned, issues));
            }
        });
    }
    const tabs = read('tabs');
    if (Array.isArray(tabs)) {
        tabs.forEach((tab, index) => {
            if (!isDescriptor(tab)) return;
            for (const key of ['tabContent', 'icon']) {
                visit(readDescriptorProperty(tab, key), `${path}/tabs/${index}/${key}`, versioned, issues);
            }
        });
    }
}
