import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';
import { api, ApiError, getStoredToken, setStoredToken } from '../api/client';
import React from 'react';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    api: {
      getMe: vi.fn(),
      login: vi.fn(),
      logout: vi.fn(),
      joinHousehold: vi.fn(),
      createHousehold: vi.fn(),
      updateMyStatus: vi.fn(),
    },
  };
});

describe('AuthContext', () => {
  const mockHousehold = {
    id: 'h-1',
    name: 'Dream House',
    invite_code: 'CODE12',
    timezone: 'America/New_York',
    chore_rotation_active: false,
    created_at: new Date().toISOString(),
  };

  const mockMember = {
    id: 'm-1',
    household_id: 'h-1',
    nickname: 'Taylor',
    role: 'admin' as const,
    status: 'active' as const,
    created_at: new Date().toISOString(),
  };

  const makeWrapper = (qc?: QueryClient) => {
    const queryClient =
      qc ?? new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return {
      queryClient,
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={queryClient}>
          <AuthProvider>{children}</AuthProvider>
        </QueryClientProvider>
      ),
    };
  };

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.mocked(api.logout).mockResolvedValue(undefined);
  });

  it('initializes as unauthenticated when getMe returns 401 and no token is stored', async () => {
    vi.mocked(api.getMe).mockRejectedValueOnce(new ApiError(401, 'Unauthorized'));
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(api.getMe).toHaveBeenCalledTimes(1);
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.member).toBeNull();
    expect(result.current.household).toBeNull();
  });

  it('restores persistent cookie session on mount even with empty localStorage', async () => {
    expect(getStoredToken()).toBeNull();
    vi.mocked(api.getMe).mockResolvedValueOnce({
      ...mockMember,
      household: mockHousehold,
    });

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    expect(result.current.member?.nickname).toBe('Taylor');
    expect(result.current.household?.name).toBe('Dream House');
    expect(getStoredToken()).toBeNull();
    expect(api.getMe).toHaveBeenCalledTimes(1);
  });

  it('migrates and clears legacy localStorage token after getMe succeeds', async () => {
    setStoredToken('legacy-token');
    vi.mocked(api.getMe).mockResolvedValueOnce({
      ...mockMember,
      household: mockHousehold,
    });

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    expect(getStoredToken()).toBeNull();
    expect(result.current.token).toBeNull();
  });

  it('does not persist JWT to localStorage on login and skips redundant getMe', async () => {
    vi.mocked(api.getMe).mockRejectedValueOnce(new ApiError(401, 'Unauthorized'));
    vi.mocked(api.login).mockResolvedValueOnce({
      access_token: 'fresh-token',
      token_type: 'bearer',
      member: mockMember,
      household: mockHousehold,
    });

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(api.getMe).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.login({ nickname: 'Taylor', invite_code: 'CODE12' });
    });

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.member?.nickname).toBe('Taylor');
    expect(getStoredToken()).toBeNull();
    expect(api.getMe).toHaveBeenCalledTimes(1);
  });

  it('clears legacy stored token on HTTP 401 from getMe()', async () => {
    setStoredToken('expired-token');
    vi.mocked(api.getMe).mockRejectedValueOnce(new ApiError(401, 'Unauthorized'));

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(getStoredToken()).toBeNull();
  });

  it('preserves legacy stored token on transient 503 errors', async () => {
    setStoredToken('valid-token');
    vi.mocked(api.getMe).mockRejectedValueOnce(new ApiError(503, 'Service Unavailable'));

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(getStoredToken()).toBe('valid-token');
    expect(result.current.token).toBe('valid-token');
  });

  it('calls backend logout, clears state, and clears React Query cache on logout', async () => {
    vi.mocked(api.getMe).mockResolvedValueOnce({
      ...mockMember,
      household: mockHousehold,
    });

    const { wrapper, queryClient } = makeWrapper();
    queryClient.setQueryData(['appliances'], [{ id: 'app-1' }]);
    const clearSpy = vi.spyOn(queryClient, 'clear');

    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    await act(async () => {
      await result.current.logout();
    });

    expect(api.logout).toHaveBeenCalledTimes(1);
    expect(result.current.isAuthenticated).toBe(false);
    expect(getStoredToken()).toBeNull();
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(queryClient.getQueryData(['appliances'])).toBeUndefined();
  });

  it('still clears local session state if backend logout request fails', async () => {
    vi.mocked(api.getMe).mockResolvedValueOnce({
      ...mockMember,
      household: mockHousehold,
    });
    vi.mocked(api.logout).mockRejectedValueOnce(new Error('Network offline'));

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useAuth(), { wrapper });

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    await act(async () => {
      await result.current.logout();
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.member).toBeNull();
  });
});
