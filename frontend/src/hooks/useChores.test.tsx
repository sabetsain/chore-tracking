import { renderHook, act, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { useChores } from './useChores';
import { api } from '../api/client';
import { audioService } from '../utils/audioService';
import { ChoreAssignment } from '../types';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    member: {
      id: 'm-1',
      household_id: 'h-1',
      nickname: 'Alex',
      role: 'admin',
      status: 'active',
      created_at: '2026-01-01T00:00:00Z',
    },
    refreshMe: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      listAssignments: vi.fn(),
      listUpForGrabs: vi.fn(),
      completeChore: vi.fn(),
      activateRotation: vi.fn(),
    },
  };
});

vi.mock('../utils/confetti', () => ({
  triggerPaperDustCelebration: vi.fn(),
}));

describe('useChores (Iteration 7)', () => {
  const baseAssignments: ChoreAssignment[] = [
    {
      id: 'a-mine',
      chore_id: 'c-1',
      member_id: 'm-1',
      week_start_date: '2026-08-24',
      status: 'pending',
      chore: {
        id: 'c-1',
        household_id: 'h-1',
        title: 'Dishes',
        effort_weight: 2,
        completion_type: 'single_weekly',
        is_active: true,
        created_at: '2026-01-01T00:00:00Z',
      },
      member: {
        id: 'm-1',
        household_id: 'h-1',
        nickname: 'Alex',
        role: 'admin',
        status: 'active',
        created_at: '2026-01-01T00:00:00Z',
      },
    },
    {
      id: 'a-unassigned',
      chore_id: 'c-2',
      member_id: null,
      week_start_date: '2026-08-24',
      status: 'pending',
      chore: {
        id: 'c-2',
        household_id: 'h-1',
        title: 'Sweep',
        effort_weight: 1,
        completion_type: 'single_weekly',
        is_active: true,
        created_at: '2026-01-01T00:00:00Z',
      },
    },
    {
      id: 'a-away',
      chore_id: 'c-3',
      member_id: 'm-2',
      week_start_date: '2026-08-24',
      status: 'pending',
      chore: {
        id: 'c-3',
        household_id: 'h-1',
        title: 'Mop',
        effort_weight: 3,
        completion_type: 'single_weekly',
        is_active: true,
        created_at: '2026-01-01T00:00:00Z',
      },
      member: {
        id: 'm-2',
        household_id: 'h-1',
        nickname: 'Sam',
        role: 'member',
        status: 'away',
        created_at: '2026-01-01T00:00:00Z',
      },
    },
  ];

  const makeWrapper = () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return {
      qc,
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
      ),
    };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listAssignments).mockResolvedValue(baseAssignments);
  });

  it('derives upForGrabs via useMemo without calling listUpForGrabs()', async () => {
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useChores('2026-08-24'), { wrapper });

    await waitFor(() => {
      expect(result.current.assignments).toHaveLength(3);
    });

    expect(api.listUpForGrabs).not.toHaveBeenCalled();
    expect(result.current.upForGrabs.map((a) => a.id)).toEqual(['a-unassigned', 'a-away']);
    expect(result.current.myPendingChoresCount).toBe(1);
  });

  it('tracks pendingIds and fires audioService only on mutation success', async () => {
    const clickSpy = vi.spyOn(audioService, 'playClick').mockImplementation(() => {});
    let rejectFn: (err: Error) => void;
    vi.mocked(api.completeChore).mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectFn = reject;
        })
    );

    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useChores(), { wrapper });

    await waitFor(() => {
      expect(result.current.assignments).toHaveLength(3);
    });

    let promise!: Promise<void>;
    act(() => {
      promise = result.current.completeChore('a-mine').catch(() => {});
    });

    expect(result.current.pendingIds.has('a-mine')).toBe(true);
    expect(clickSpy).not.toHaveBeenCalled();

    await waitFor(() => {
      expect(api.completeChore).toHaveBeenCalledWith('a-mine');
    });

    await act(async () => {
      rejectFn!(new Error('boom'));
      await promise;
    });

    expect(result.current.pendingIds.has('a-mine')).toBe(false);
    expect(clickSpy).not.toHaveBeenCalled();

    vi.mocked(api.completeChore).mockResolvedValueOnce({
      ...baseAssignments[0],
      status: 'completed',
    });
    await act(async () => {
      await result.current.completeChore('a-mine');
    });
    expect(clickSpy).toHaveBeenCalledTimes(1);
  });
});
