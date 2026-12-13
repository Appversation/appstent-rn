jest.mock('@react-native-async-storage/async-storage', () =>
    require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { AppstentLocalization, type AppstentStringCatalog } from '../src/Localization';
import { ViewContent } from '../src/ViewContent';
import type { ViewDescriptor } from '../src/types/ViewContent';

const fixture: {
    sourceLocale: string;
    catalogs: AppstentStringCatalog[];
    lookupCases: Array<{
        name: string;
        authored: string;
        preferences: string[];
        candidates: string[];
        expected: { value: string; locale: string | null; missingKey?: string };
    }>;
    documentCases: Array<{
        name: string;
        document: ViewDescriptor & { source?: string };
        includes?: Record<string, ViewDescriptor>;
        preferences: string[];
        expected: Record<'ios' | 'android', Record<string, unknown>>;
    }>;
} = require('./fixtures/localization-v1.json');

function localization(preferredLocales: string[], onMissingKey?: (key: string) => void) {
    return new AppstentLocalization({
        sourceLocale: fixture.sourceLocale, catalogs: fixture.catalogs, preferredLocales, onMissingKey,
    });
}

describe('localization contract', () => {
    test.each(fixture.lookupCases)('$name', ({ authored, preferences, candidates, expected }) => {
        const missing: string[] = [];
        const resolver = localization(preferences, key => missing.push(key));
        expect(resolver.candidates).toEqual(candidates);
        expect(resolver.lookup(authored)).toEqual({ value: expected.value, locale: expected.locale });
        expect(missing).toEqual(expected.missingKey ? [expected.missingKey] : []);
        const rendered = ViewContent.fromDescriptor({ type: 'text', text: authored }, 'ios', localization(preferences));
        expect(rendered.get('text')).toBe(expected.value);
    });

    test.each(fixture.documentCases)('$name', ({ document, includes, preferences, expected }) => {
        (['ios', 'android'] as const).forEach(platform => {
            const context = localization(preferences);
            const wrapper = ViewContent.fromDescriptor(document, platform, context);
            const content = includes
                ? ViewContent.fromDescriptor(includes[document.source ?? ''], platform, context).withIncludeOverrides(wrapper)
                : wrapper;
            for (const [key, value] of Object.entries(expected[platform])) {
                expect(content.get(key)).toEqual(value);
            }
        });
    });

    test('a new locale resolves from authored input without modifying it', () => {
        const descriptor: ViewDescriptor = { type: 'text', text: '{{checkout.heading}}' };
        const french = ViewContent.fromDescriptor(descriptor, 'ios', localization(['fr']));
        const german = ViewContent.fromDescriptor(descriptor, 'ios', localization(['de']));
        expect(french.get('text')).toBe('Commander');
        expect(german.get('text')).toBe('Zur Kasse');
        expect(german.descriptor).toEqual(descriptor);
    });
});
