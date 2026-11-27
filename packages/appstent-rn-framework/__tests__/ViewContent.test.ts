jest.mock('@react-native-async-storage/async-storage', () =>
    require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

import { ViewContent, ViewContentRequestError } from '../src/ViewContent';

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
});
