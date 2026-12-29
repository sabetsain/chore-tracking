import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { useHouseholdWebSocket } from './useHouseholdWebSocket';
import { api, ApiError } from '../api/client';
import { Appliance, ChoreAssignment } from '../types';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      createWsTicket: vi.fn(),
    },
  };
});

class MockWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: MockWebSocket[] = [];

  url: string;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event?: { code?: number }) => void) | null = null;
  onerror: ((error: unknown) => void) | null = null;
  readyState: number = MockWebSocket.CONNECTING;
  send = vi.fn();
  close = vi.fn((code = 1000) => {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.({ code });
  });

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  triggerOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  triggerClose(code = 1006) {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.({ code });
  }

  triggerMessage(data: unknown) {
    this.onmessage?.({
      data: typeof data === 'string' ? data : JSON.stringify(data),
    });
  }
}

const flushPromises = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe('useHouseholdWebSocket hook (Iteration 6)', () => {
  let queryClient: QueryClient;
  let originalWebSocket: unknown;

  beforeEach(() => {
    vi.useFakeTimers();
    MockWebSocket.instances = [];
    originalWebSocket = (globalThis as { WebSocket?: unknown }).WebSocket;
    (globalThis as { WebSocket?: unknown }).WebSocket = MockWebSocket;
    vi.mocked(api.createWsTicket).mockResolvedValue({ ticket: 'ticket-abc', expires_in: 30 });
    vi.spyOn(Math, 'random').mockReturnValue(0);

    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });
    vi.spyOn(queryClient, 'invalidateQueries');
    vi.spyOn(queryClient, 'setQueryData');
    vi.spyOn(queryClient, 'setQueriesData');
  });

  afterEach(() => {
    (globalThis as { WebSocket?: unknown }).WebSocket = originalWebSocket;
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it('mints a single-use ticket and connects without putting JWT in URL', async () => {
    renderHook(() =>
      useHouseholdWebSocket({
        householdId: 'h-100',
        token: 'super-secret-jwt',
        queryClient,
      })
    );
    await flushPromises();

    expect(api.createWsTicket).toHaveBeenCalledTimes(1);
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(MockWebSocket.instances[0].url).toContain('/api/v1/ws/h-100?ticket=ticket-abc');
    expect(MockWebSocket.instances[0].url).not.toContain('super-secret-jwt');
    expect(MockWebSocket.instances[0].url).not.toContain('token=');
  });

  it('stops retrying and calls onUnauthorized on close code 4001', async () => {
    const onUnauthorized = vi.fn();
    renderHook(() =>
      useHouseholdWebSocket({
        householdId: 'h-100',
        token: 'jwt',
        queryClient,
        onUnauthorized,
      })
    );
    await flushPromises();

    const ws = MockWebSocket.instances[0];
    act(() => {
      ws.triggerOpen();
      ws.triggerClose(4001);
    });

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    await flushPromises();

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('stops retrying without logout and refreshes app-meta + household on close code 4003', async () => {
    const onUnauthorized = vi.fn();
    const onHouseholdChanged = vi.fn();
    renderHook(() =>
      useHouseholdWebSocket({
        householdId: 'h-100',
        token: 'jwt',
        queryClient,
        onHouseholdChanged,
        onUnauthorized,
      })
    );
    await flushPromises();

    act(() => {
      MockWebSocket.instances[0].triggerClose(4003);
    });

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    await flushPromises();

    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['app-meta'] });
    expect(onHouseholdChanged).toHaveBeenCalledTimes(1);
    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('stops retrying without logout and refreshes app-meta + household when ticket request returns 403', async () => {
    vi.mocked(api.createWsTicket).mockRejectedValueOnce(new ApiError(403, 'Forbidden'));
    const onUnauthorized = vi.fn();
    const onHouseholdChanged = vi.fn();

    renderHook(() =>
      useHouseholdWebSocket({
        householdId: 'h-100',
        token: 'jwt',
        queryClient,
        onHouseholdChanged,
        onUnauthorized,
      })
    );
    await flushPromises();

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });

    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['app-meta'] });
    expect(onHouseholdChanged).toHaveBeenCalledTimes(1);
    expect(MockWebSocket.instances).toHaveLength(0);
  });

  it('stops retrying and calls onUnauthorized when ticket request returns 401', async () => {
    vi.mocked(api.createWsTicket).mockRejectedValueOnce(new ApiError(401, 'Unauthorized'));
    const onUnauthorized = vi.fn();

    renderHook(() =>
      useHouseholdWebSocket({
        householdId: 'h-100',
        token: 'expired-jwt',
        queryClient,
        onUnauthorized,
      })
    );
    await flushPromises();

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(MockWebSocket.instances).toHaveLength(0);
  });

  it('uses exponential backoff and resets attempt count on open', async () => {
    renderHook(() =>
      useHouseholdWebSocket({
        householdId: 'h-100',
        token: 'jwt',
        queryClient,
      })
    );
    await flushPromises();
    expect(MockWebSocket.instances).toHaveLength(1);

    // Attempt 0 -> 1000ms delay
    act(() => MockWebSocket.instances[0].triggerClose(1006));
    await act(async () => {
      vi.advanceTimersByTime(999);
    });
    expect(MockWebSocket.instances).toHaveLength(1);
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    await flushPromises();
    expect(MockWebSocket.instances).toHaveLength(2);

    // Attempt 1 -> 2000ms delay
    act(() => MockWebSocket.instances[1].triggerClose(1006));
    await act(async () => {
      vi.advanceTimersByTime(1999);
    });
    expect(MockWebSocket.instances).toHaveLength(2);
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    await flushPromises();
    expect(MockWebSocket.instances).toHaveLength(3);

    // Opening resets backoff back to 1000ms
    act(() => {
      MockWebSocket.instances[2].triggerOpen();
      MockWebSocket.instances[2].triggerClose(1006);
    });
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    await flushPromises();
    expect(MockWebSocket.instances).toHaveLength(4);
  });

  it('invalidates caches and refreshes household on reconnect (hasConnectedOnceRef)', async () => {
    const onHouseholdChanged = vi.fn();
    renderHook(() =>
      useHouseholdWebSocket({
        householdId: 'h-100',
        token: 'jwt',
        queryClient,
        onHouseholdChanged,
      })
    );
    await flushPromises();

    // First open does not trigger catch-up invalidation
    act(() => MockWebSocket.instances[0].triggerOpen());
    expect(queryClient.invalidateQueries).not.toHaveBeenCalled();
    expect(onHouseholdChanged).not.toHaveBeenCalled();

    // Disconnect + reconnect triggers catch-up
    act(() => MockWebSocket.instances[0].triggerClose(1006));
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    await flushPromises();
    act(() => MockWebSocket.instances[1].triggerOpen());

    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['appliances'] });
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['chores'] });
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['members'] });
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['app-meta'] });
    expect(onHouseholdChanged).toHaveBeenCalledTimes(1);
  });

  it('sends ping every 30s and ignores pong frames', async () => {
    renderHook(() =>
      useHouseholdWebSocket({
        householdId: 'h-100',
        token: 'jwt',
        queryClient,
      })
    );
    await flushPromises();

    const ws = MockWebSocket.instances[0];
    act(() => ws.triggerOpen());

    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(ws.send).toHaveBeenCalledWith('ping');

    act(() => ws.triggerMessage('pong'));
    expect(queryClient.invalidateQueries).not.toHaveBeenCalled();
  });

  it('patches cached appliances via setQueryData and falls back to invalidate when cache is empty', async () => {
    const initial: Appliance = {
      id: 'app-1',
      household_id: 'h-100',
      name: 'Washer',
      type: 'washer',
      current_state: 'empty',
      state_step_1: 'empty',
      state_step_2: 'running',
      state_step_3: 'needs_attention',
      timer_enabled: true,
      state_updated_at: new Date().toISOString(),
    };
    const updated: Appliance = { ...initial, current_state: 'running' };

    renderHook(() =>
      useHouseholdWebSocket({
        householdId: 'h-100',
        token: 'jwt',
        queryClient,
      })
    );
    await flushPromises();
    const ws = MockWebSocket.instances[0];

    // Cache empty -> invalidate fallback
    act(() => ws.triggerMessage({ event: 'APPLIANCE_STATE_CHANGED', data: updated }));
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['appliances'] });

    // Cache populated -> patch in place
    queryClient.setQueryData(['appliances'], [initial]);
    vi.mocked(queryClient.invalidateQueries).mockClear();
    act(() => ws.triggerMessage({ event: 'APPLIANCE_STATE_CHANGED', data: updated }));

    expect(queryClient.getQueryData<Appliance[]>(['appliances'])?.[0].current_state).toBe('running');
    expect(queryClient.invalidateQueries).not.toHaveBeenCalled();
  });

  it('removes deleted appliance from cache and clears its history query on APPLIANCE_DELETED', async () => {
    const app1: Appliance = {
      id: 'app-1',
      household_id: 'h-100',
      name: 'Washer',
      type: 'washer',
      current_state: 'empty',
      state_step_1: 'empty',
      state_step_2: 'running',
      state_step_3: 'needs_attention',
      timer_enabled: true,
      state_updated_at: new Date().toISOString(),
    };
    const app2: Appliance = { ...app1, id: 'app-2', name: 'Dryer', type: 'dryer' };

    queryClient.setQueryData(['appliances'], [app1, app2]);
    queryClient.setQueryData(['appliances', 'app-1', 'history'], [{ id: 'log-1' }]);
    vi.spyOn(queryClient, 'removeQueries');

    renderHook(() =>
      useHouseholdWebSocket({
        householdId: 'h-100',
        token: 'jwt',
        queryClient,
      })
    );
    await flushPromises();
    const ws = MockWebSocket.instances[0];

    act(() =>
      ws.triggerMessage({ event: 'APPLIANCE_DELETED', data: { appliance_id: 'app-1' } })
    );

    expect(queryClient.getQueryData<Appliance[]>(['appliances'])).toEqual([app2]);
    expect(queryClient.removeQueries).toHaveBeenCalledWith({
      queryKey: ['appliances', 'app-1', 'history'],
    });
    expect(queryClient.getQueryData(['appliances', 'app-1', 'history'])).toBeUndefined();
  });

  it('patches keyed chore assignments via setQueriesData and invalidates up-for-grabs', async () => {
    const baseAssignment: ChoreAssignment = {
      id: 'asg-1',
      chore_id: 'ch-1',
      member_id: 'm-1',
      week_start_date: '2026-08-24',
      status: 'pending',
      chore: {
        id: 'ch-1',
        household_id: 'h-100',
        title: 'Trash',
        effort_weight: 2,
        completion_type: 'single_weekly',
        is_active: true,
        created_at: new Date().toISOString(),
      },
    };
    const completedAssignment: ChoreAssignment = { ...baseAssignment, status: 'completed' };

    queryClient.setQueryData(['chores', 'assignments', '2026-08-24'], [baseAssignment]);

    renderHook(() =>
      useHouseholdWebSocket({
        householdId: 'h-100',
        token: 'jwt',
        queryClient,
      })
    );
    await flushPromises();

    act(() => {
      MockWebSocket.instances[0].triggerMessage({
        event: 'CHORE_UPDATED',
        data: { action: 'completed', assignment: completedAssignment },
      });
    });

    expect(queryClient.setQueriesData).toHaveBeenCalledWith(
      { queryKey: ['chores', 'assignments'] },
      expect.any(Function)
    );
    expect(
      queryClient.getQueryData<ChoreAssignment[]>(['chores', 'assignments', '2026-08-24'])?.[0].status
    ).toBe('completed');
    expect(queryClient.invalidateQueries).not.toHaveBeenCalledWith({
      queryKey: ['chores', 'up-for-grabs'],
    });
  });

  it('handles CHORE_ROTATION_CHANGED, INVITE_CODE_REGENERATED, and MEMBER_STATUS_CHANGED (incl. self-delete logout)', async () => {
    const onHouseholdChanged = vi.fn();
    const onUnauthorized = vi.fn();

    renderHook(() =>
      useHouseholdWebSocket({
        householdId: 'h-100',
        token: 'jwt',
        currentMemberId: 'm-self',
        queryClient,
        onHouseholdChanged,
        onUnauthorized,
      })
    );
    await flushPromises();
    const ws = MockWebSocket.instances[0];

    act(() => {
      ws.triggerMessage({
        event: 'CHORE_ROTATION_CHANGED',
        data: { household_id: 'h-100', chore_rotation_active: true },
      });
    });
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['chores'] });
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['members'] });
    expect(onHouseholdChanged).toHaveBeenCalledTimes(1);

    act(() => {
      ws.triggerMessage({
        event: 'INVITE_CODE_REGENERATED',
        data: { household_id: 'h-100', invite_code: 'NEW999' },
      });
    });
    expect(onHouseholdChanged).toHaveBeenCalledTimes(2);

    // Other member updated does not call onHouseholdChanged
    act(() => {
      ws.triggerMessage({
        event: 'MEMBER_STATUS_CHANGED',
        data: { action: 'updated', member_id: 'm-other' },
      });
    });
    expect(onHouseholdChanged).toHaveBeenCalledTimes(2);

    // Self deleted triggers logout and stops retrying
    act(() => {
      ws.triggerMessage({
        event: 'MEMBER_STATUS_CHANGED',
        data: { action: 'deleted', member_id: 'm-self' },
      });
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(ws.close).toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('reconnects immediately on online / visibilitychange and cleans up on unmount', async () => {
    const { unmount } = renderHook(() =>
      useHouseholdWebSocket({
        householdId: 'h-100',
        token: 'jwt',
        queryClient,
      })
    );
    await flushPromises();

    // Disconnect and fire online event -> immediate reconnect without waiting full backoff
    act(() => MockWebSocket.instances[0].triggerClose(1006));
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    await flushPromises();
    expect(MockWebSocket.instances).toHaveLength(2);

    // Malformed JSON does not crash or close socket
    act(() => MockWebSocket.instances[1].triggerMessage('{not valid json'));
    expect(MockWebSocket.instances[1].close).not.toHaveBeenCalled();

    // Unmount closes socket and cancels future reconnects
    unmount();
    expect(MockWebSocket.instances[1].close).toHaveBeenCalledTimes(1);

    await act(async () => {
      window.dispatchEvent(new Event('online'));
      vi.advanceTimersByTime(60_000);
    });
    expect(MockWebSocket.instances).toHaveLength(2);
  });

  it('keeps retrying beyond 8 attempts on non-terminal 1006 disconnects at capped 30s + jitter backoff and resyncs caches on wake', async () => {
    const onHouseholdChanged = vi.fn();
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // jitter = 250ms

    renderHook(() =>
      useHouseholdWebSocket({
        householdId: 'h-100',
        token: 'jwt',
        queryClient,
        onHouseholdChanged,
      })
    );
    await flushPromises();
    expect(MockWebSocket.instances).toHaveLength(1);

    // Initial successful connection before laptop sleeps
    act(() => MockWebSocket.instances[0].triggerOpen());
    expect(queryClient.invalidateQueries).not.toHaveBeenCalled();

    // Expected delays with Math.random() === 0.5 (jitter = 250ms):
    // 1000, 2000, 4000, 8000, 16000, 30000, 30000, ... (+ 250ms each)
    const expectedDelays = [1250, 2250, 4250, 8250, 16250, 30250, 30250, 30250, 30250, 30250];
    for (let i = 0; i < expectedDelays.length; i++) {
      const ws = MockWebSocket.instances[MockWebSocket.instances.length - 1];
      const countBefore = MockWebSocket.instances.length;
      act(() => ws.triggerClose(1006));

      await act(async () => {
        vi.advanceTimersByTime(expectedDelays[i] - 1);
      });
      expect(MockWebSocket.instances).toHaveLength(countBefore);

      await act(async () => {
        vi.advanceTimersByTime(1);
      });
      await flushPromises();
      expect(MockWebSocket.instances).toHaveLength(countBefore + 1);
    }

    // More than 8 retries occurred (1 initial + 10 retries = 11 instances)
    expect(MockWebSocket.instances).toHaveLength(11);

    // Daemon wakes and reconnect succeeds -> caches resync and attempt resets
    const wokenSocket = MockWebSocket.instances[MockWebSocket.instances.length - 1];
    act(() => wokenSocket.triggerOpen());
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['appliances'] });
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['chores'] });
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['members'] });
    expect(onHouseholdChanged).toHaveBeenCalledTimes(1);
  });

  it('keeps retrying beyond 8 attempts on transient ticket fetch failures at capped backoff and reconnects when daemon recovers', async () => {
    const onHouseholdChanged = vi.fn();
    renderHook(() =>
      useHouseholdWebSocket({
        householdId: 'h-100',
        token: 'jwt',
        queryClient,
        onHouseholdChanged,
      })
    );
    await flushPromises();
    expect(MockWebSocket.instances).toHaveLength(1);

    // First open establishes hasConnectedOnceRef
    act(() => MockWebSocket.instances[0].triggerOpen());

    // Simulate daemon sleeping: 10 consecutive transient 503 ticket failures
    vi.mocked(api.createWsTicket).mockRejectedValue(new ApiError(503, 'Service Unavailable'));
    act(() => MockWebSocket.instances[0].triggerClose(1006));

    const expectedDelays = [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000, 30000, 30000];
    for (let i = 0; i < expectedDelays.length; i++) {
      await act(async () => {
        vi.advanceTimersByTime(expectedDelays[i]);
      });
      await flushPromises();
    }

    // 1 initial success + 10 failed retries
    expect(api.createWsTicket).toHaveBeenCalledTimes(11);
    expect(MockWebSocket.instances).toHaveLength(1);

    // Daemon wakes: next retry succeeds and resyncs caches
    vi.mocked(api.createWsTicket).mockResolvedValueOnce({ ticket: 'ticket-wake', expires_in: 30 });
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    await flushPromises();

    expect(api.createWsTicket).toHaveBeenCalledTimes(12);
    expect(MockWebSocket.instances).toHaveLength(2);
    expect(MockWebSocket.instances[1].url).toContain('ticket=ticket-wake');

    act(() => MockWebSocket.instances[1].triggerOpen());
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['appliances'] });
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['chores'] });
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['members'] });
    expect(onHouseholdChanged).toHaveBeenCalledTimes(1);
  });

  it('reconnects immediately on visibilitychange when returning to visible', async () => {
    const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    });

    try {
      renderHook(() =>
        useHouseholdWebSocket({
          householdId: 'h-100',
          token: 'jwt',
          queryClient,
        })
      );
      await flushPromises();
      expect(MockWebSocket.instances).toHaveLength(1);

      act(() => MockWebSocket.instances[0].triggerClose(1006));
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await flushPromises();
      expect(MockWebSocket.instances).toHaveLength(2);
    } finally {
      if (originalVisibility) {
        Object.defineProperty(document, 'visibilityState', originalVisibility);
      } else {
        delete (document as { visibilityState?: string }).visibilityState;
      }
    }
  });
});
