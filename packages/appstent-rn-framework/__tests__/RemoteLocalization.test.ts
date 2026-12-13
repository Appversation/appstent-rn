jest.mock('@react-native-async-storage/async-storage', () =>
    require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ViewContent } from '../src/ViewContent';
import { ViewContentCache } from '../src/cache/ViewContentCache';
import { useAppstentLocalization, useViewContent } from '../src/useViewContent';

const revision = (version: string) => version.repeat(64);
const response = (status: number, value: unknown = null) => ({
    status, ok: status >= 200 && status < 300, json: async () => value,
});
const catalog = (locale: string, version: string, strings: Record<string, string>) => response(200, {
    contentEnvironment: 'qa', locale, revision: revision(version),
    catalog: { catalogVersion: 1, locale, strings },
});

describe('CMS string catalogs', () => {
    const fetchMock = jest.fn();
    const originalFetch = globalThis.fetch;

    beforeEach(async () => {
        fetchMock.mockReset();
        globalThis.fetch = fetchMock;
        await ViewContentCache.getInstance().clear();
        ViewContent.configure({ apiKey: 'owner-1', contentEnvironment: 'qa' });
    });
    afterEach(() => { globalThis.fetch = originalFetch; jest.restoreAllMocks(); });

    it('fetches only selected catalogs, reuses revisions, and survives an offline restart', async () => {
        let french = 'b';
        fetchMock.mockImplementation(async (url: string) => {
            const locale = url.split('?locale=')[1];
            if (locale === 'en') return catalog('en', 'a', { headline: 'Checkout', detail: 'Order help' });
            if (locale === 'fr') return catalog('fr', french, { headline: french === 'b' ? 'Commander' : 'Valider' });
            expect(locale).toBeUndefined();
            return response(200, {
                contentEnvironment: 'qa', sourceLocale: 'en',
                revisions: { en: revision('a'), fr: revision(french), ja: revision('c') },
            });
        });
        const first = await ViewContent.loadLocalization(['fr-CA']);
        const get = (localization: typeof first) => ViewContent.fromDescriptor(
            { type: 'text', text: '{{headline}}' }, undefined, localization,
        ).get('text');
        expect(get(first)).toBe('Commander');
        expect(first.lookup('{{detail}}').value).toBe('Order help');
        expect(fetchMock.mock.calls.map(([url]) => url.split('?locale=')[1])).toEqual([undefined, 'fr', 'en']);

        french = 'd';
        expect(get(await ViewContent.loadLocalization(['en']))).toBe('Checkout');
        expect(get(await ViewContent.loadLocalization(['fr']))).toBe('Valider');
        expect(fetchMock.mock.calls.map(([url]) => url.split('?locale=')[1]).slice(3)).toEqual([undefined, undefined, 'fr']);

        fetchMock.mockRejectedValue(new Error('offline'));
        const storage = jest.spyOn(AsyncStorage, 'getItem');
        jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 600_000);
        expect(get(await ViewContent.loadLocalization(['fr-CA']))).toBe('Valider');
        expect(storage).toHaveBeenCalledWith(expect.stringMatching(/^@ViewContent:localization-v1:/));
        ViewContent.configure({ apiKey: 'owner-2', contentEnvironment: 'qa' });
        expect(get(await ViewContent.loadLocalization(['fr']))).toBe('');
        ViewContent.configure({ apiKey: 'owner-1', contentEnvironment: 'prod' });
        expect(get(await ViewContent.loadLocalization(['fr']))).toBe('');
        ViewContent.configure({ apiKey: 'owner-1', contentEnvironment: 'qa', basePath: 'https://other.test/content/' });
        expect(get(await ViewContent.loadLocalization(['fr']))).toBe('');
    });

    it('revalidates a manifest/catalog race and stops using the cache after access is denied', async () => {
        const manifest = (version: string) => response(200, {
            contentEnvironment: 'qa', sourceLocale: 'fr', revisions: { fr: revision(version) },
        });
        fetchMock.mockResolvedValueOnce(manifest('a')).mockResolvedValueOnce(catalog('fr', 'b', { headline: 'Nouveau' }))
            .mockResolvedValueOnce(manifest('b')).mockResolvedValueOnce(catalog('fr', 'b', { headline: 'Nouveau' }));
        expect((await ViewContent.loadLocalization(['fr'])).lookup('{{headline}}').value).toBe('Nouveau');
        expect(fetchMock).toHaveBeenCalledTimes(4);
        fetchMock.mockResolvedValueOnce(response(403));
        expect((await ViewContent.loadLocalization(['fr'])).lookup('{{headline}}').value).toBe('');
        fetchMock.mockRejectedValueOnce(new Error('offline'));
        expect((await ViewContent.loadLocalization(['fr'])).lookup('{{headline}}').value).toBe('');
    });

    it('drops a superseded catalog response in the remote document hook', async () => {
        let completeFrench!: () => void;
        const french = new Promise(resolve => {
            completeFrench = () => resolve(catalog('fr', 'b', { headline: 'Commander' }));
        });
        fetchMock.mockImplementation(async (url: string) => {
            if (url.endsWith('/checkout')) return response(200, { type: 'text', text: '{{headline}}' });
            if (url.endsWith('?locale=fr')) return french;
            if (url.endsWith('?locale=en')) return catalog('en', 'a', { headline: 'Checkout' });
            return response(200, {
                contentEnvironment: 'qa', sourceLocale: 'en', revisions: { en: revision('a'), fr: revision('b') },
            });
        });
        function Screen({ locale }: { locale: string }) {
            const localization = useAppstentLocalization([locale])?.localization;
            const { viewContent } = useViewContent(localization ? 'checkout' : null, localization);
            return React.createElement(Text, null, viewContent?.get<string>('text'));
        }
        let renderer!: ReactTestRenderer;
        await act(async () => { renderer = create(React.createElement(Screen, { locale: 'fr' })); });
        expect(fetchMock.mock.calls.some(([url]) => url.endsWith('?locale=fr'))).toBe(true);
        await act(async () => { renderer.update(React.createElement(Screen, { locale: 'en' })); });
        expect(renderer.root.findByType(Text).props.children).toBe('Checkout');
        await act(async () => { completeFrench(); });
        expect(renderer.root.findByType(Text).props.children).toBe('Checkout');
        await act(async () => { renderer.unmount(); });
    });
});
