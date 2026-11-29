jest.mock('@react-native-async-storage/async-storage', () =>
    require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import { ViewContent, ViewContentRequestError, ViewDescriptorError } from '../src/ViewContent';
import { CacheStatus } from '../src/types/ViewContent';
import { ViewContentCache } from '../src/cache/ViewContentCache';

describe('ViewContent content environment support', () => {
    const fetchMock = jest.fn();
    const originalFetch = globalThis.fetch;

    afterEach(() => {
        globalThis.fetch = originalFetch;
        jest.restoreAllMocks();
    });

    beforeEach(() => {
        fetchMock.mockReset();
        globalThis.fetch = fetchMock;

        ViewContent.configure({
            apiKey: 'test-api-key',
            contentEnvironment: 'QA',
            basePath: 'https://example.test/content/'
        });
    });

    it('validates the configured content environment without listing documents', async () => {
        fetchMock.mockResolvedValue({
            ok: true,
            status: 204,
            statusText: 'No Content',
            text: jest.fn()
        });

        const result = await ViewContent.validateContentEnvironment();

        expect(result).toEqual({
            contentEnvironment: 'qa',
            isValid: true,
            status: 204
        });
        expect(fetchMock).toHaveBeenCalledWith('https://example.test/content/__appstent/environment', {
            method: 'GET',
            headers: {
                Accept: 'application/json',
                'Content-Type': 'application/json',
                'x-api-key': 'test-api-key',
                'content-environment': 'qa'
            }
        });
    });

    it('returns inactive environment details from the server response', async () => {
        fetchMock.mockResolvedValue({
            ok: false,
            status: 404,
            statusText: 'Not Found',
            text: jest.fn().mockResolvedValue(JSON.stringify({
                message: 'Content environment not found or inactive',
                contentEnvironment: 'qa'
            }))
        });

        const result = await ViewContent.validateContentEnvironment();

        expect(result.isValid).toBe(false);
        expect(result.contentEnvironment).toBe('qa');
        expect(result.status).toBe(404);
        expect(result.message).toContain('Content environment not found or inactive');
    });

    it('throws typed request errors for preflight assertions', async () => {
        fetchMock.mockResolvedValue({
            ok: false,
            status: 403,
            statusText: 'Forbidden',
            text: jest.fn().mockResolvedValue('No account found for the provided API key')
        });

        await expect(ViewContent.assertContentEnvironmentIsActive('prod')).rejects.toMatchObject({
            name: 'ViewContentRequestError',
            status: 403,
            contentEnvironment: 'prod',
            url: 'https://example.test/content/__appstent/environment'
        });

        await expect(ViewContent.assertContentEnvironmentIsActive('prod')).rejects.toBeInstanceOf(ViewContentRequestError);
    });

    it('rejects invalid content environment names before making a request', async () => {
        await expect(ViewContent.validateContentEnvironment('../prod')).rejects.toThrow(
            'Invalid contentEnvironment'
        );
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('reports invalid versioned remote descriptors and retains the last valid cached descriptor', async () => {
        const cache = ViewContentCache.getInstance();
        const cached = { schemaVersion: '1.0.0', type: 'text', nodeId: 'message', text: 'Cached message' };
        const retrieve = jest.spyOn(cache, 'retrieve').mockResolvedValue(JSON.stringify(cached));
        const store = jest.spyOn(cache, 'store');
        const logError = jest.spyOn(console, 'error').mockImplementation(() => {});
        fetchMock.mockResolvedValue({
            ok: true,
            json: async () => ({ schemaVersion: '1.0.0', type: 'text' }),
        });

        try {
            const content = new ViewContent('invalid-remote-descriptor');
            await content.refresh();
            expect(content.isLoaded).toBe(true);
            expect(content.cacheStatus).toBe(CacheStatus.ERROR);
            expect(content.error).toBeInstanceOf(ViewDescriptorError);
            expect(content.nodeId).toBe('message');
            expect(content.get('text')).toBe('Cached message');
            expect(store).not.toHaveBeenCalled();
        } finally {
            retrieve.mockRestore();
            store.mockRestore();
            logError.mockRestore();
        }
    });

    it.each([
        ['environment', { contentEnvironment: 'prod' }],
        ['base path', { basePath: 'https://other.test/content/' }],
        ['account', { apiKey: 'other-api-key' }],
    ])('isolates persistent cache entries when the %s changes during a request', async (_dimension, change) => {
        const cache = ViewContentCache.getInstance();
        await cache.clear();
        await AsyncStorage.setItem('@ViewContent:qa:shared', JSON.stringify({ type: 'text', text: 'Legacy' }));
        const retrieve = jest.spyOn(cache, 'retrieve');
        const store = jest.spyOn(cache, 'store');
        const oldConfig = { apiKey: 'test-api-key', contentEnvironment: 'qa', basePath: 'https://example.test/content/' };
        const nextConfig = { ...oldConfig, ...change };
        const remote = (text: string) => ({ ok: true, json: async () => ({ type: 'text', text }) });
        let finishOldRequest!: (response: ReturnType<typeof remote>) => void;
        const oldResponse = new Promise(resolve => { finishOldRequest = resolve; });
        fetchMock.mockImplementation((url, { headers }) =>
            url === oldConfig.basePath + 'shared' &&
            headers['x-api-key'] === oldConfig.apiKey &&
            headers['content-environment'] === oldConfig.contentEnvironment
                ? oldResponse
                : Promise.resolve(remote('New'))
        );

        const old = new ViewContent('shared');
        // Reconfigure before asynchronous cache lookup and before the old request is sent.
        ViewContent.configure(nextConfig);
        const next = new ViewContent('shared');
        await next.refresh();
        expect(fetchMock).toHaveBeenNthCalledWith(1, oldConfig.basePath + 'shared', expect.objectContaining({
            headers: expect.objectContaining({
                'x-api-key': oldConfig.apiKey, 'content-environment': oldConfig.contentEnvironment,
            }),
        }));
        expect(fetchMock).toHaveBeenNthCalledWith(2, nextConfig.basePath + 'shared', expect.objectContaining({
            headers: expect.objectContaining({
                'x-api-key': nextConfig.apiKey, 'content-environment': nextConfig.contentEnvironment,
            }),
        }));

        finishOldRequest(remote('Old'));
        await old.refresh();
        const [oldKey, newKey] = retrieve.mock.calls.map(([key]) => key);
        expect(oldKey).not.toBe(newKey);
        expect(store).toHaveBeenNthCalledWith(1, newKey, expect.stringContaining('New'));
        expect(store).toHaveBeenNthCalledWith(2, oldKey, expect.stringContaining('Old'));
        const storageKeys = await AsyncStorage.getAllKeys();
        expect(storageKeys.every(key => !key.includes(oldConfig.apiKey) && !key.includes(nextConfig.apiKey))).toBe(true);
        await expect(AsyncStorage.getItem('@ViewContent:' + oldKey)).resolves.toContain('Old');
        await expect(AsyncStorage.getItem('@ViewContent:' + newKey)).resolves.toContain('New');

        fetchMock.mockRejectedValue(new Error('Offline'));
        const cachedNext = new ViewContent('shared');
        ViewContent.configure(oldConfig);
        const cachedOld = new ViewContent('shared');
        await Promise.all([cachedNext.refresh(), cachedOld.refresh()]);
        expect(cachedNext.get('text')).toBe('New');
        expect(cachedOld.get('text')).toBe('Old');
    });

    it('labels delayed content and preflight errors with their original request configuration', async () => {
        let finishRequests!: (value: unknown) => void;
        fetchMock.mockReturnValue(new Promise(resolve => { finishRequests = resolve; }));
        const content = new ViewContent('missing');
        const preflight = ViewContent.assertContentEnvironmentIsActive('staging');
        await new Promise<void>(resolve => setImmediate(resolve));
        ViewContent.configure({
            apiKey: 'other-api-key',
            contentEnvironment: 'prod',
            basePath: 'https://other.test/content/',
        });

        finishRequests({ ok: false, status: 404, text: async () => '{"message":"Missing"}' });
        await expect(preflight).rejects.toMatchObject({
            contentEnvironment: 'staging',
            url: 'https://example.test/content/__appstent/environment',
        });
        await content.refresh();
        expect(content.error).toMatchObject({
            contentEnvironment: 'qa',
            url: 'https://example.test/content/missing',
        });
        expect(content.getSnapshot()).toMatchObject({ hasContent: false, cacheStatus: CacheStatus.ERROR });
    });

});
