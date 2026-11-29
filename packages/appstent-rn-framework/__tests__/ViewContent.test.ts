jest.mock('@react-native-async-storage/async-storage', () =>
    require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { ViewContent, ViewContentRequestError, ViewDescriptorError } from '../src/ViewContent';
import { CacheStatus } from '../src/types/ViewContent';
import { ViewContentCache } from '../src/cache/ViewContentCache';

describe('ViewContent content environment support', () => {
    const fetchMock = jest.fn();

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
            await new Promise<void>(resolve => setImmediate(resolve));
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
});
