export interface AppstentStringCatalog {
    readonly catalogVersion: 1;
    readonly locale: string;
    readonly strings: Readonly<Record<string, string>>;
}

const reference = /^\{\{([A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z][A-Za-z0-9_-]*)*)\}\}(?![\s\S])/;
const localeTag = /^([a-z]{2,8})(?:-([a-z]{4}))?(?:-([a-z]{2}|[0-9]{3}))?((?:-(?:[a-z0-9]{5,8}|[0-9][a-z0-9]{3}))*)(?:-[0-9a-wy-z](?:-[a-z0-9]{2,8})+)*(?:-x(?:-[a-z0-9]{1,8})+)?(?![\s\S])/;
const blank = /^[\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]*(?![\s\S])/;

function normalize(tag: string): string[] {
    const match = localeTag.exec(tag.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, '').replace(/_/g, '-').toLowerCase());
    if (!match) return [];
    const [, language, script, region, variants] = match;
    return [language, script && script[0].toUpperCase() + script.slice(1),
        region?.toUpperCase(), ...variants.split('-')].filter(Boolean);
}

export class AppstentLocalization {
    readonly candidates: readonly string[];
    private readonly catalogs: ReadonlyMap<string, Readonly<Record<string, string>>>;
    private readonly onMissingKey?: (key: string) => void;

    constructor(options: {
        sourceLocale: string;
        preferredLocales: readonly string[];
        catalogs: readonly AppstentStringCatalog[];
        onMissingKey?: (key: string) => void;
    }) {
        const candidates = new Set<string>();
        for (const preference of options.preferredLocales) {
            const parts = normalize(preference);
            while (parts.length) {
                candidates.add(parts.join('-'));
                parts.pop();
            }
        }
        const source = normalize(options.sourceLocale).join('-');
        if (source) candidates.add(source);
        this.candidates = [...candidates];
        this.catalogs = new Map(options.catalogs.filter(catalog => catalog.catalogVersion === 1)
            .map(catalog => [catalog.locale, { ...catalog.strings }]));
        this.onMissingKey = options.onMissingKey;
    }

    lookup(authored: string): { value: string; locale: string | null } {
        const key = reference.exec(authored)?.[1];
        if (!key) return { value: authored, locale: null };
        for (const locale of this.candidates) {
            const strings = this.catalogs.get(locale);
            const value = strings && Object.prototype.hasOwnProperty.call(strings, key) ? strings[key] : undefined;
            if (typeof value === 'string' && !blank.test(value)) return { value, locale };
        }
        this.onMissingKey?.(key);
        return { value: '', locale: null };
    }
}

export function isLocalizedField(owner: string, key: string, nested: boolean): boolean {
    if (nested) return key === 'title' && (owner === 'list' || owner === 'tabbedView');
    if (!owner || owner === 'custom') return false;
    if (key === 'accessibilityLabel' || key === 'accessibilityHint') return true;
    switch (owner) {
        case 'text': return key === 'text';
        case 'link': return key === 'text' || key === 'title';
        case 'menu': return key === 'title';
        case 'navigationView':
        case 'navigationLink': return key === 'barTitle';
        case 'progressView': return key === 'label' || key === 'currentValueLabel';
        default: return false;
    }
}
