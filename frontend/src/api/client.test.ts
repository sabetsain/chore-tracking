import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { api, ApiError, getStoredToken, setStoredToken } from './client';

describe('api/client', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stores and clears JWT token in localStorage', () => {
    expect(getStoredToken()).toBeNull();
    setStoredToken('abc.def.ghi');
    expect(getStoredToken()).toBe('abc.def.ghi');
    setStoredToken(null);
    expect(getStoredToken()).toBeNull();
  });

  it('attaches Bearer token and JSON headers on requests', async () => {
    setStoredToken('jwt-123');
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify([{ id: 'm-1', nickname: 'Alex' }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const members = await api.listMembers();
    expect(members).toHaveLength(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/members');
    expect(init.credentials).toBe('same-origin');
    const headers = init.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer jwt-123');
  });

  it('calls POST /api/v1/auth/logout with same-origin credentials', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const res = await api.logout();
    expect(res).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/auth/logout',
      expect.objectContaining({ method: 'POST', credentials: 'same-origin' })
    );
  });

  it('throws ApiError with parsed detail and status on non-OK responses', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Invalid credentials' }), {
        status: 401,
        statusText: 'Unauthorized',
        headers: { 'Content-Type': 'application/json' },
      })
    );

    await expect(api.getMe()).rejects.toMatchObject({
      name: 'ApiError',
      status: 401,
      message: 'Invalid credentials',
    });

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Invalid credentials' }), {
        status: 401,
      })
    );
    await expect(api.getMe()).rejects.toBeInstanceOf(ApiError);
  });

  it('returns null on 204 No Content responses', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const result = await api.deleteMember('m-2');
    expect(result).toBeNull();
  });

  it('deletes an appliance via DELETE /api/v1/appliances/{id}', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const result = await api.deleteAppliance('app-42');
    expect(result).toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/appliances/app-42',
      expect.objectContaining({ method: 'DELETE' })
    );
  });

  it('mints single-use WS ticket via POST /api/v1/ws/ticket', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ticket: 't-xyz', expires_in: 30 }), { status: 200 })
    );

    const res = await api.createWsTicket();
    expect(res).toEqual({ ticket: 't-xyz', expires_in: 30 });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/ws/ticket',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('serializes updateApplianceState options object cleanly', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ id: 'app-1' }), { status: 200 }));

    await api.updateApplianceState('app-1', 'running', {
      timerDurationMinutes: 45,
      force: true,
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/v1/appliances/app-1/state');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({
      to_state: 'running',
      force: true,
      timer_duration_minutes: 45,
    });
  });

  it('sends explicit endpoint body or ?all=true for unsubscribePush', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await api.unsubscribePush({ endpoint: 'https://push.example/1' });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/push/unsubscribe');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      endpoint: 'https://push.example/1',
    });

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await api.unsubscribePush({ all: true });
    expect(fetchMock.mock.calls[1][0]).toBe('/api/v1/push/unsubscribe?all=true');
    expect(fetchMock.mock.calls[1][1].body).toBeUndefined();
  });

  it('fetches runtime app metadata via GET /api/v1/meta with same-origin credentials', async () => {
    const meta = {
      app_mode: 'test' as const,
      git_ref: 'feat/test-env@abc1234',
      boot_id: 'boot-uuid-1',
    };
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(meta), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const res = await api.getAppMeta();
    expect(res).toEqual(meta);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/meta',
      expect.objectContaining({ credentials: 'same-origin' })
    );
  });
});
