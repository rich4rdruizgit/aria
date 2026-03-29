import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiClient, ApiError } from '@/shared/api/client';

describe('apiClient', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  function mockFetch(status: number, body: unknown, statusText = 'OK') {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      statusText,
      json: () => Promise.resolve(body),
      text: () => Promise.resolve(JSON.stringify(body)),
    });
  }

  describe('get()', () => {
    it('sends GET request and returns parsed JSON', async () => {
      mockFetch(200, { data: 'ok' });

      const result = await apiClient.get<{ data: string }>('/api/test');

      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/api/test',
        expect.objectContaining({ method: 'GET' }),
      );
      expect(result).toEqual({ data: 'ok' });
    });
  });

  describe('post()', () => {
    it('sends POST request with JSON body', async () => {
      mockFetch(200, { id: '1' });

      const result = await apiClient.post('/api/items', { name: 'test' });

      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/api/items',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ name: 'test' }),
        }),
      );
      expect(result).toEqual({ id: '1' });
    });
  });

  describe('put()', () => {
    it('sends PUT request with JSON body', async () => {
      mockFetch(200, { updated: true });

      const result = await apiClient.put('/api/items/1', { name: 'updated' });

      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/api/items/1',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ name: 'updated' }),
        }),
      );
      expect(result).toEqual({ updated: true });
    });
  });

  describe('error handling', () => {
    it('throws ApiError on non-2xx response', async () => {
      mockFetch(404, { message: 'Not found' }, 'Not Found');

      await expect(apiClient.get('/api/missing')).rejects.toThrow(ApiError);
    });

    it('ApiError contains status and body', async () => {
      mockFetch(400, { message: 'Bad request' }, 'Bad Request');

      try {
        await apiClient.post('/api/fail', {});
        expect.unreachable('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError);
        const apiErr = err as ApiError;
        expect(apiErr.status).toBe(400);
        expect(apiErr.statusText).toBe('Bad Request');
        expect(apiErr.body).toEqual({ message: 'Bad request' });
      }
    });
  });

  describe('204 No Content', () => {
    it('returns undefined for 204 responses', async () => {
      (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
        ok: true,
        status: 204,
        statusText: 'No Content',
        json: () => Promise.reject(new Error('no body')),
        text: () => Promise.resolve(''),
      });

      const result = await apiClient.get('/api/empty');
      expect(result).toBeUndefined();
    });
  });
});
