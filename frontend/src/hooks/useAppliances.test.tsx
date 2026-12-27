import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { useApplianceHistory, useAppliances } from './useAppliances';
import { api } from '../api/client';
import { audioService } from '../utils/audioService';
import { Appliance, ApplianceStateLog } from '../types';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      listAppliances: vi.fn(),
      updateApplianceState: vi.fn(),
      deleteAppliance: vi.fn(),
      getApplianceHistory: vi.fn(),
    },
  };
});

describe('useAppliances & useApplianceHistory (Iteration 7)', () => {
  const sampleAppliance: Appliance = {
    id: 'app-1',
    household_id: 'h-1',
    name: 'Washer',
    type: 'washer',
    current_state: 'needs_attention',
    state_step_1: 'empty',
    state_step_2: 'running',
    state_step_3: 'needs_attention',
    timer_enabled: true,
    state_updated_at: '2026-01-01T00:00:00Z',
  };

  const sampleLogs: ApplianceStateLog[] = [
    {
      id: 'log-1',
      appliance_id: 'app-1',
      from_state: 'running',
      to_state: 'needs_attention',
      trigger_source: 'manual',
      created_at: '2026-01-01T00:00:00Z',
    },
  ];

  const makeWrapper = () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listAppliances).mockResolvedValue([sampleAppliance]);
    vi.mocked(api.getApplianceHistory).mockResolvedValue(sampleLogs);
  });

  it('tracks pendingIds and calls audioService.playStamp() only on success', async () => {
    const stampSpy = vi.spyOn(audioService, 'playStamp').mockImplementation(() => {});
    let resolveFn!: (val: Appliance) => void;
    vi.mocked(api.updateApplianceState).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFn = resolve;
        })
    );

    const { result } = renderHook(() => useAppliances(), { wrapper: makeWrapper() });

    await waitFor(() => {
      expect(result.current.appliances).toHaveLength(1);
    });
    expect(result.current.pendingAttentionCount).toBe(1);

    let promise!: Promise<void>;
    act(() => {
      promise = result.current.updateState('app-1', 'empty');
    });

    expect(result.current.pendingIds.has('app-1')).toBe(true);
    expect(stampSpy).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(api.updateApplianceState).toHaveBeenCalledWith('app-1', 'empty', {
        timerDurationMinutes: undefined,
      });
    });

    await act(async () => {
      resolveFn({ ...sampleAppliance, current_state: 'empty' });
      await promise;
    });

    expect(result.current.pendingIds.has('app-1')).toBe(false);
    expect(stampSpy).toHaveBeenCalledTimes(1);
    expect(api.updateApplianceState).toHaveBeenCalledWith('app-1', 'empty', {
      timerDurationMinutes: undefined,
    });
  });

  it('loads appliance history via useApplianceHistory only when enabled', async () => {
    const { result, rerender } = renderHook(
      ({ id, enabled }: { id: string | null; enabled: boolean }) =>
        useApplianceHistory(id, enabled),
      {
        wrapper: makeWrapper(),
        initialProps: { id: 'app-1', enabled: false },
      }
    );

    expect(api.getApplianceHistory).not.toHaveBeenCalled();

    rerender({ id: 'app-1', enabled: true });

    await waitFor(() => {
      expect(result.current.data).toEqual(sampleLogs);
    });
    expect(api.getApplianceHistory).toHaveBeenCalledWith('app-1');
  });

  it('tracks pendingIds during deleteAppliance and calls api.deleteAppliance', async () => {
    let resolveFn!: () => void;
    vi.mocked(api.deleteAppliance).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveFn = () => resolve(undefined as unknown as void);
        })
    );

    const { result } = renderHook(() => useAppliances(), { wrapper: makeWrapper() });

    await waitFor(() => {
      expect(result.current.appliances).toHaveLength(1);
    });

    let promise!: Promise<void>;
    act(() => {
      promise = result.current.deleteAppliance('app-1');
    });

    expect(result.current.pendingIds.has('app-1')).toBe(true);

    await waitFor(() => {
      expect(api.deleteAppliance).toHaveBeenCalledWith('app-1');
    });

    await act(async () => {
      resolveFn();
      await promise;
    });

    expect(result.current.pendingIds.has('app-1')).toBe(false);
  });
});
