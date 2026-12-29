import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useAppMode } from './useAppMode';
import { api } from '../api/client';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      getAppMeta: vi.fn(),
    },
  };
});

describe('useAppMode hook', () => {
  const makeAppLikeWrapper = () => {
    // Match App.tsx global QueryClient defaults to prove useAppMode overrides them
    const qc = new QueryClient({
      defaultOptions: {
        queries: {
          refetchOnWindowFocus: false,
          staleTime: 30000,
        },
      },
    });
    const Wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    return { qc, Wrapper };
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns test mode metadata and isResolved=true when /api/v1/meta succeeds in test mode', async () => {
    vi.mocked(api.getAppMeta).mockResolvedValueOnce({
      app_mode: 'test',
      git_ref: 'feat/example@1a2b3c4',
      boot_id: 'boot-1',
    });

    const { Wrapper } = makeAppLikeWrapper();
    const { result } = renderHook(() => useAppMode(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.isResolved).toBe(true);
    });

    expect(result.current).toEqual({
      appMode: 'test',
      gitRef: 'feat/example@1a2b3c4',
      bootId: 'boot-1',
      isTestMode: true,
      isResolved: true,
    });
  });

  it('falls back silently to production mode when /api/v1/meta fails', async () => {
    vi.mocked(api.getAppMeta).mockRejectedValueOnce(new Error('Network down'));

    const { Wrapper } = makeAppLikeWrapper();
    const { result } = renderHook(() => useAppMode(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(api.getAppMeta).toHaveBeenCalledTimes(1);
    });

    // Wait a tick so query error state settles
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.appMode).toBe('production');
    expect(result.current.gitRef).toBeNull();
    expect(result.current.bootId).toBeNull();
    expect(result.current.isTestMode).toBe(false);
    expect(result.current.isResolved).toBe(false);
  });

  it('overrides global QueryClient defaults and refetches on window focus and online reconnect', async () => {
    vi.mocked(api.getAppMeta).mockResolvedValue({
      app_mode: 'production',
      git_ref: null,
      boot_id: 'boot-1',
    });

    const { Wrapper } = makeAppLikeWrapper();
    const { result } = renderHook(() => useAppMode(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.isResolved).toBe(true);
    });
    expect(api.getAppMeta).toHaveBeenCalledTimes(1);

    // Window focus / visibilitychange should refetch despite global refetchOnWindowFocus: false
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => {
      expect(api.getAppMeta).toHaveBeenCalledTimes(2);
    });

    act(() => {
      window.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => {
      expect(api.getAppMeta).toHaveBeenCalledTimes(3);
    });

    // Offline -> online transition should refetch via refetchOnReconnect: true
    act(() => {
      window.dispatchEvent(new Event('offline'));
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => {
      expect(api.getAppMeta).toHaveBeenCalledTimes(4);
    });
  });

  it('calls reload callback when app_mode changes (production <-> test), but not on initial mount or same-mode boot_id change', async () => {
    const onModeChange = vi.fn();
    vi.mocked(api.getAppMeta)
      .mockResolvedValueOnce({
        app_mode: 'production',
        git_ref: null,
        boot_id: 'prod-boot-1',
      })
      .mockResolvedValueOnce({
        app_mode: 'production',
        git_ref: null,
        boot_id: 'prod-boot-2',
      })
      .mockResolvedValueOnce({
        app_mode: 'test',
        git_ref: 'feat/x@abc1234',
        boot_id: 'test-boot-1',
      });

    const { qc, Wrapper } = makeAppLikeWrapper();
    const { result } = renderHook(() => useAppMode({ onModeChange }), { wrapper: Wrapper });

    // Initial mount resolves production -> no reload
    await waitFor(() => {
      expect(result.current.bootId).toBe('prod-boot-1');
    });
    expect(onModeChange).not.toHaveBeenCalled();

    // Same mode with new boot_id -> no reload
    await act(async () => {
      await qc.invalidateQueries({ queryKey: ['app-meta'] });
    });
    await waitFor(() => {
      expect(result.current.bootId).toBe('prod-boot-2');
    });
    expect(onModeChange).not.toHaveBeenCalled();

    // Mode switches production -> test -> triggers reload callback
    await act(async () => {
      await qc.invalidateQueries({ queryKey: ['app-meta'] });
    });
    await waitFor(() => {
      expect(onModeChange).toHaveBeenCalledTimes(1);
    });
  });

  it('calls reload callback when app_mode changes from test to production', async () => {
    const onModeChange = vi.fn();
    vi.mocked(api.getAppMeta)
      .mockResolvedValueOnce({
        app_mode: 'test',
        git_ref: 'feat/x@abc1234',
        boot_id: 'test-boot-1',
      })
      .mockResolvedValueOnce({
        app_mode: 'production',
        git_ref: null,
        boot_id: 'prod-boot-1',
      });

    const { qc, Wrapper } = makeAppLikeWrapper();
    const { result } = renderHook(() => useAppMode({ onModeChange }), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.appMode).toBe('test');
    });
    expect(onModeChange).not.toHaveBeenCalled();

    await act(async () => {
      await qc.invalidateQueries({ queryKey: ['app-meta'] });
    });
    await waitFor(() => {
      expect(onModeChange).toHaveBeenCalledTimes(1);
    });
  });

  it('does not leak stale pre-mount test cache or trigger spurious reload when mount fetch fails and recovers to production', async () => {
    const onModeChange = vi.fn();
    vi.mocked(api.getAppMeta)
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({
        app_mode: 'production',
        git_ref: null,
        boot_id: 'fresh-prod-1',
      });

    const { qc, Wrapper } = makeAppLikeWrapper();
    qc.setQueryData(['app-meta'], {
      app_mode: 'test',
      git_ref: 'stale-branch',
      boot_id: 'stale-boot-1',
    });

    const { result } = renderHook(() => useAppMode({ onModeChange }), { wrapper: Wrapper });

    await waitFor(() => {
      expect(api.getAppMeta).toHaveBeenCalledTimes(1);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.isResolved).toBe(false);
    expect(result.current.appMode).toBe('production');
    expect(result.current.isTestMode).toBe(false);

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    await waitFor(() => {
      expect(result.current.isResolved).toBe(true);
    });
    expect(result.current.appMode).toBe('production');
    expect(result.current.bootId).toBe('fresh-prod-1');
    expect(onModeChange).not.toHaveBeenCalled();
  });

  it('does not expose isResolved=true from stale pre-mount production cache when mount fetch fails', async () => {
    vi.mocked(api.getAppMeta).mockRejectedValueOnce(new Error('Network down'));

    const { qc, Wrapper } = makeAppLikeWrapper();
    qc.setQueryData(['app-meta'], {
      app_mode: 'production',
      git_ref: null,
      boot_id: 'stale-prod-1',
    });

    const { result } = renderHook(() => useAppMode(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(api.getAppMeta).toHaveBeenCalledTimes(1);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.isResolved).toBe(false);
    expect(result.current.appMode).toBe('production');
    expect(result.current.bootId).toBeNull();
  });

  it('recovers cleanly from initial error to test mode without reload, then reloads once on test to production switch', async () => {
    const onModeChange = vi.fn();
    vi.mocked(api.getAppMeta)
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({
        app_mode: 'test',
        git_ref: 'feat/test@111',
        boot_id: 'test-boot-1',
      })
      .mockResolvedValueOnce({
        app_mode: 'production',
        git_ref: null,
        boot_id: 'prod-boot-1',
      });

    const { Wrapper } = makeAppLikeWrapper();
    const { result } = renderHook(() => useAppMode({ onModeChange }), { wrapper: Wrapper });

    await waitFor(() => {
      expect(api.getAppMeta).toHaveBeenCalledTimes(1);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.isResolved).toBe(false);
    expect(result.current.appMode).toBe('production');
    expect(onModeChange).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    await waitFor(() => {
      expect(result.current.isResolved).toBe(true);
    });
    expect(result.current.appMode).toBe('test');
    expect(result.current.isTestMode).toBe(true);
    expect(onModeChange).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    await waitFor(() => {
      expect(onModeChange).toHaveBeenCalledTimes(1);
    });
  });

  it('coalesces rapid focus bursts into a single in-flight /api/v1/meta request', async () => {
    let resolveInFlight!: (val: { app_mode: 'production'; git_ref: null; boot_id: string }) => void;
    vi.mocked(api.getAppMeta)
      .mockResolvedValueOnce({
        app_mode: 'production',
        git_ref: null,
        boot_id: 'boot-1',
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveInFlight = resolve;
          }),
      );

    const { Wrapper } = makeAppLikeWrapper();
    const { result } = renderHook(() => useAppMode(), { wrapper: Wrapper });

    await waitFor(() => {
      expect(result.current.isResolved).toBe(true);
    });
    expect(api.getAppMeta).toHaveBeenCalledTimes(1);

    act(() => {
      for (let i = 0; i < 5; i += 1) {
        window.dispatchEvent(new Event('focus'));
      }
    });

    expect(api.getAppMeta).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveInFlight({ app_mode: 'production', git_ref: null, boot_id: 'boot-2' });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(result.current.bootId).toBe('boot-2');
    });
  });
});
