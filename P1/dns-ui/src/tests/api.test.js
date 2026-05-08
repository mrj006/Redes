import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import api from '../api/client';

const mockJson = vi.fn();
const mockFetch = vi.fn(() => Promise.resolve({ json: mockJson }));

beforeEach(() => {
  vi.stubGlobal('fetch', mockFetch);
  mockJson.mockResolvedValue({ ok: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('api.get', () => {
  it('llama a fetch con la ruta correcta', async () => {
    await api.get('/api/exists?domain=foo');
    expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('/api/exists?domain=foo'));
  });
});

describe('api.post', () => {
  it('usa el método POST y envía el cuerpo como JSON', async () => {
    await api.post('/api/record', { type: 'single', ip: '1.2.3.4' });
    const [, options] = mockFetch.mock.calls[0];
    expect(options.method).toBe('POST');
    expect(options.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(options.body)).toEqual({ type: 'single', ip: '1.2.3.4' });
  });
});

describe('api.put', () => {
  it('usa el método PUT', async () => {
    await api.put('/api/record/foo', { ip: '5.6.7.8' });
    const [, options] = mockFetch.mock.calls[0];
    expect(options.method).toBe('PUT');
  });
});

describe('api.del', () => {
  it('usa el método DELETE', async () => {
    await api.del('/api/record/foo');
    const [, options] = mockFetch.mock.calls[0];
    expect(options.method).toBe('DELETE');
  });
});
