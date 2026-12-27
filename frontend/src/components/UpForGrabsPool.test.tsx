import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UpForGrabsPool } from './UpForGrabsPool';
import { ToastProvider } from './ui';
import { api } from '../api/client';
import { ChoreAssignment, Member } from '../types';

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
      claimChore: vi.fn(),
      deleteChore: vi.fn(),
    },
  };
});

describe('UpForGrabsPool Component', () => {
  const currentMember: Member = {
    id: 'm-1',
    household_id: 'h-1',
    nickname: 'Alex',
    role: 'admin',
    status: 'active',
    created_at: new Date().toISOString(),
  };

  const awayMember: Member = {
    id: 'm-2',
    household_id: 'h-1',
    nickname: 'Taylor',
    role: 'member',
    status: 'away',
    created_at: new Date().toISOString(),
  };

  const mockUpForGrabs: ChoreAssignment[] = [
    {
      id: 'a-open-1',
      chore_id: 'c-10',
      member_id: null,
      week_start_date: '2026-08-24',
      status: 'pending',
      chore: {
        id: 'c-10',
        household_id: 'h-1',
        title: 'Mow the Lawn',
        description: 'Front and back yard',
        effort_weight: 4,
        completion_type: 'single_weekly',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      member: null,
    },
    {
      id: 'a-open-2',
      chore_id: 'c-11',
      member_id: 'm-2',
      week_start_date: '2026-08-24',
      status: 'pending',
      chore: {
        id: 'c-11',
        household_id: 'h-1',
        title: 'Clean Kitchen Stovetop',
        description: 'Degrease cooktop and oven exterior',
        effort_weight: 2,
        completion_type: 'single_weekly',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      member: awayMember,
    },
  ];

  const renderPool = (assignments: ChoreAssignment[], onAddChore?: () => void) => {
    vi.mocked(api.listAssignments).mockResolvedValue(assignments);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(['chores', 'assignments'], assignments);

    return render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <UpForGrabsPool onAddChore={onAddChore} />
        </ToastProvider>
      </QueryClientProvider>
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders up-for-grabs chores and triggers claim action', async () => {
    const user = userEvent.setup();
    vi.mocked(api.claimChore).mockResolvedValueOnce({
      ...mockUpForGrabs[0],
      member_id: 'm-1',
      member: currentMember,
    });

    renderPool(mockUpForGrabs);

    expect(screen.getByText('Mow the Lawn')).toBeInTheDocument();
    expect(screen.getByText('Clean Kitchen Stovetop')).toBeInTheDocument();
    expect(screen.getByText(/Taylor \(Away\)/i)).toBeInTheDocument();

    const claimButtons = screen.getAllByRole('button', { name: /claim chore/i });
    await user.click(claimButtons[0]);

    expect(api.claimChore).toHaveBeenCalledWith('a-open-1');
  });

  it('shows "No chores created yet" with Add Chore CTA when household has zero chores', async () => {
    const user = userEvent.setup();
    const onAddChore = vi.fn();

    renderPool([], onAddChore);

    expect(screen.getByText(/no chores created yet/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /add chore/i }));
    expect(onAddChore).toHaveBeenCalledTimes(1);
  });

  it('shows "All chores are currently assigned" when chores exist but pool is empty', () => {
    renderPool([
      {
        ...mockUpForGrabs[0],
        member_id: 'm-1',
        member: currentMember,
      },
    ]);

    expect(screen.getByText(/no chores up for grabs/i)).toBeInTheDocument();
    expect(
      screen.getByText(/all chores are currently assigned to active roommates/i)
    ).toBeInTheDocument();
  });
});
