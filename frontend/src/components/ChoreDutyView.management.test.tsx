import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChoreDutyView } from './ChoreDutyView';
import { ChoreFormModal } from './ChoreFormModal';
import { UpForGrabsPool } from './UpForGrabsPool';
import { ToastProvider } from './ui';
import { api } from '../api/client';
import { Chore, ChoreAssignment, Household, Member } from '../types';

const mockUpdateStatus = vi.fn();
let mockAuthState: {
  member: Member;
  household: Household;
  updateStatus: typeof mockUpdateStatus;
  refreshMe: ReturnType<typeof vi.fn>;
};

vi.mock('../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      listAssignments: vi.fn(),
      listMembers: vi.fn(),
      unclaimChore: vi.fn(),
      updateChore: vi.fn(),
      deleteChore: vi.fn(),
      claimChore: vi.fn(),
    },
  };
});

describe('ChoreDutyView & Management Components', () => {
  const currentMember: Member = {
    id: 'm-1',
    household_id: 'h-1',
    nickname: 'Alex',
    role: 'admin',
    status: 'active',
    created_at: new Date().toISOString(),
  };

  const sampleChore: Chore = {
    id: 'c-1',
    household_id: 'h-1',
    title: 'Clean Microwave',
    description: 'Wipe inside with lemon water',
    effort_weight: 2,
    completion_type: 'single_weekly',
    is_active: true,
    created_at: new Date().toISOString(),
  };

  const sampleAssignment: ChoreAssignment = {
    id: 'a-1',
    chore_id: 'c-1',
    member_id: 'm-1',
    week_start_date: '2026-08-24',
    status: 'pending',
    chore: sampleChore,
    member: currentMember,
  };

  const inactiveHousehold: Household = {
    id: 'h-1',
    name: 'Stationery House',
    invite_code: 'STAT12',
    timezone: 'UTC',
    chore_rotation_active: false,
    created_at: new Date().toISOString(),
  };

  const activeHousehold: Household = {
    ...inactiveHousehold,
    chore_rotation_active: true,
  };

  const renderWithProviders = (
    ui: React.ReactElement,
    {
      household = inactiveHousehold,
      assignments = [sampleAssignment],
      members = [currentMember],
    }: { household?: Household; assignments?: ChoreAssignment[]; members?: Member[] } = {}
  ) => {
    mockAuthState = {
      member: currentMember,
      household,
      updateStatus: mockUpdateStatus,
      refreshMe: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(api.listAssignments).mockResolvedValue(assignments);
    vi.mocked(api.listMembers).mockResolvedValue(members);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(['chores', 'assignments'], assignments);
    qc.setQueryData(['members'], members);

    return render(
      <QueryClientProvider client={qc}>
        <ToastProvider>{ui}</ToastProvider>
      </QueryClientProvider>
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows Release to pool inside OverflowMenu when rotation is paused and triggers unclaimChore', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    vi.mocked(api.unclaimChore).mockResolvedValueOnce({ ...sampleAssignment, member_id: null });

    renderWithProviders(<ChoreDutyView />);

    await user.click(screen.getByRole('button', { name: /actions for clean microwave/i }));
    await user.click(screen.getByText(/release to pool/i));
    expect(api.unclaimChore).toHaveBeenCalledWith('a-1');
  });

  it('does NOT show Release to pool when rotation is active', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderWithProviders(<ChoreDutyView />, { household: activeHousehold });

    await user.click(screen.getByRole('button', { name: /actions for clean microwave/i }));
    expect(screen.queryByText(/release to pool/i)).not.toBeInTheDocument();
  });

  it('opens Edit chore modal from OverflowMenu', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    renderWithProviders(<ChoreDutyView />);

    await user.click(screen.getByRole('button', { name: /actions for clean microwave/i }));
    await user.click(screen.getByText(/edit chore/i));

    expect(screen.getByRole('dialog', { name: /edit chore/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/chore title/i)).toHaveValue('Clean Microwave');
  });

  it('deletes chore via lifted danger confirmation modal in ChoreDutyView', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    vi.mocked(api.deleteChore).mockResolvedValueOnce(undefined);

    renderWithProviders(<ChoreDutyView />);

    await user.click(screen.getByRole('button', { name: /actions for clean microwave/i }));
    await user.click(screen.getByText(/delete chore/i));
    expect(screen.getByRole('dialog', { name: /^delete chore$/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^delete chore$/i }));
    expect(api.deleteChore).toHaveBeenCalledWith('c-1');
  });

  it('ChoreFormModal pre-populates, updates chore data, and invokes onSubmit', async () => {
    const user = userEvent.setup();
    const mockOnClose = vi.fn();
    const mockOnSubmit = vi.fn().mockResolvedValueOnce(undefined);
    const mockOnDelete = vi.fn();

    render(
      <ChoreFormModal
        isOpen={true}
        chore={sampleChore}
        onClose={mockOnClose}
        onSubmit={mockOnSubmit}
        onDelete={mockOnDelete}
      />
    );

    const titleInput = screen.getByLabelText(/chore title/i);
    expect(titleInput).toHaveValue('Clean Microwave');

    const descInput = screen.getByLabelText(/description/i);
    expect(descInput).toHaveValue('Wipe inside with lemon water');

    await user.clear(titleInput);
    await user.type(titleInput, 'Deep Steam Microwave');
    await user.click(screen.getByRole('button', { name: /increment number/i }));
    await user.click(screen.getByRole('radio', { name: /continuous duty/i }));
    await user.click(screen.getByRole('button', { name: /save changes/i }));

    expect(mockOnSubmit).toHaveBeenCalledWith({
      title: 'Deep Steam Microwave',
      description: 'Wipe inside with lemon water',
      effort_weight: 3,
      completion_type: 'continuous_duty',
    });
    expect(mockOnClose).toHaveBeenCalled();
  });

  it('UpForGrabsPool allows editing and deleting chores via OverflowMenu', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const mockOnEditChore = vi.fn();
    vi.mocked(api.deleteChore).mockResolvedValueOnce(undefined);

    const poolAssignment: ChoreAssignment = {
      id: 'a-unassigned',
      chore_id: 'c-1',
      member_id: null,
      week_start_date: '2026-08-24',
      status: 'pending',
      chore: sampleChore,
    };

    renderWithProviders(<UpForGrabsPool onEditChore={mockOnEditChore} />, {
      assignments: [poolAssignment],
    });

    await user.click(screen.getByRole('button', { name: /actions for clean microwave/i }));
    await user.click(screen.getByText(/edit chore/i));
    expect(mockOnEditChore).toHaveBeenCalledWith(sampleChore);

    await user.click(screen.getByRole('button', { name: /actions for clean microwave/i }));
    await user.click(screen.getByText(/delete chore/i));
    expect(screen.getByRole('dialog', { name: /^delete chore$/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^delete chore$/i }));
    expect(api.deleteChore).toHaveBeenCalledWith('c-1');
  });
});
