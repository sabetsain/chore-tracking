import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChoreDutyView } from './ChoreDutyView';
import { ToastProvider } from './ui';
import { api } from '../api/client';
import { audioService } from '../utils/audioService';
import { ChoreAssignment, Household, Member } from '../types';

const mockUpdateStatus = vi.fn();
const mockRefreshMe = vi.fn();
let mockAuthState: {
  member: Member;
  household: Household;
  updateStatus: typeof mockUpdateStatus;
  refreshMe: typeof mockRefreshMe;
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
      completeChore: vi.fn(),
      uncompleteChore: vi.fn(),
      logChoreDuty: vi.fn(),
      createChore: vi.fn(),
      reassignChore: vi.fn(),
      activateRotation: vi.fn(),
      deactivateRotation: vi.fn(),
      reshuffleRotation: vi.fn(),
    },
  };
});

describe('ChoreDutyView Component', () => {
  const currentMember: Member = {
    id: 'm-1',
    household_id: 'h-1',
    nickname: 'Alex',
    role: 'admin',
    status: 'active',
    created_at: new Date().toISOString(),
  };

  const otherMember: Member = {
    id: 'm-2',
    household_id: 'h-1',
    nickname: 'Sam',
    role: 'member',
    status: 'active',
    created_at: new Date().toISOString(),
  };

  const baseHousehold: Household = {
    id: 'h-1',
    name: 'Maple House',
    invite_code: 'MAP123',
    timezone: 'UTC',
    chore_rotation_active: false,
    created_at: new Date().toISOString(),
  };

  const mockAssignments: ChoreAssignment[] = [
    {
      id: 'a-1',
      chore_id: 'c-1',
      member_id: 'm-1',
      week_start_date: '2026-08-24',
      status: 'pending',
      chore: {
        id: 'c-1',
        household_id: 'h-1',
        title: 'Deep Clean Bathroom',
        description: 'Scrub tub, sink, and toilet',
        effort_weight: 3,
        completion_type: 'single_weekly',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      member: currentMember,
    },
    {
      id: 'a-2',
      chore_id: 'c-2',
      member_id: 'm-1',
      week_start_date: '2026-08-24',
      status: 'pending',
      chore: {
        id: 'c-2',
        household_id: 'h-1',
        title: 'Kitchen Trash & Recycling',
        description: 'Take bins to curb and replace bags',
        effort_weight: 1,
        completion_type: 'continuous_duty',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      member: currentMember,
    },
    {
      id: 'a-3',
      chore_id: 'c-3',
      member_id: 'm-2',
      week_start_date: '2026-08-24',
      status: 'pending',
      chore: {
        id: 'c-3',
        household_id: 'h-1',
        title: 'Vacuum Common Areas',
        description: 'Living room and hallway',
        effort_weight: 2,
        completion_type: 'single_weekly',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      member: otherMember,
    },
  ];

  const renderView = ({
    assignments = mockAssignments,
    members = [currentMember, otherMember],
    household = baseHousehold,
  }: {
    assignments?: ChoreAssignment[];
    members?: Member[];
    household?: Household;
  } = {}) => {
    mockAuthState = {
      member: currentMember,
      household,
      updateStatus: mockUpdateStatus,
      refreshMe: mockRefreshMe,
    };
    vi.mocked(api.listAssignments).mockResolvedValue(assignments);
    vi.mocked(api.listMembers).mockResolvedValue(members);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(['chores', 'assignments'], assignments);
    qc.setQueryData(['members'], members);

    return render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <ChoreDutyView />
        </ToastProvider>
      </QueryClientProvider>
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockRefreshMe.mockResolvedValue(undefined);
  });

  it('renders weekly chores grouped by roommate without duplicate Set Away button', () => {
    renderView();

    expect(screen.getByText('Deep Clean Bathroom')).toBeInTheDocument();
    expect(screen.getByText('Kitchen Trash & Recycling')).toBeInTheDocument();
    expect(screen.getByText('Vacuum Common Areas')).toBeInTheDocument();
    expect(screen.getByText(/My Duties \(Alex\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Sam's Duties/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /set away/i })).not.toBeInTheDocument();
  });

  it('shows zero-chores empty state with Add Chore CTA when no chores exist', () => {
    renderView({ assignments: [] });

    expect(screen.getByText(/no chores created yet/i)).toBeInTheDocument();
    expect(screen.queryByText(/all chores are currently assigned/i)).not.toBeInTheDocument();
  });

  it('completes single_weekly chore on 1-tap Mark Done and plays audio once via hook onSuccess', async () => {
    const user = userEvent.setup();
    const clickSpy = vi.spyOn(audioService, 'playClick').mockImplementation(() => {});
    vi.mocked(api.completeChore).mockResolvedValueOnce({
      ...mockAssignments[0],
      status: 'completed',
    });

    renderView();

    const markDoneBtn = screen.getByRole('button', { name: /mark done/i });
    expect(markDoneBtn.className).toContain('chores-btn-full');
    await user.click(markDoneBtn);

    expect(api.completeChore).toHaveBeenCalledWith('a-1');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();
  });

  it('logs continuous_duty immediately in 1 tap with Log Duty and shows toast feedback', async () => {
    const user = userEvent.setup();
    vi.mocked(api.logChoreDuty).mockResolvedValueOnce({
      id: 'log-1',
      assignment_id: 'a-2',
      actor_member_id: 'm-1',
      log_type: 'duty_instance',
      logged_at: new Date().toISOString(),
    });

    renderView();

    await user.click(screen.getByRole('button', { name: /^log duty$/i }));
    expect(api.logChoreDuty).toHaveBeenCalledWith('a-2', undefined);
    expect(await screen.findByText(/logged "kitchen trash & recycling"/i)).toBeInTheDocument();
  });

  it('opens log duty modal via Log with note and submits trimmed note', async () => {
    const user = userEvent.setup();
    vi.mocked(api.logChoreDuty).mockResolvedValueOnce({
      id: 'log-1',
      assignment_id: 'a-2',
      actor_member_id: 'm-1',
      log_type: 'duty_instance',
      note: 'Emptied recycling and trash',
      logged_at: new Date().toISOString(),
    });

    renderView();

    await user.click(screen.getByRole('button', { name: /log with note/i }));
    expect(screen.getByRole('dialog', { name: /log duty instance/i })).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText(/optional note/i), 'Emptied recycling and trash');
    await user.click(screen.getByRole('button', { name: /^submit log$/i }));

    expect(api.logChoreDuty).toHaveBeenCalledWith('a-2', 'Emptied recycling and trash');
  });

  it('opens Add Chore modal and successfully creates a new chore', async () => {
    const user = userEvent.setup();
    vi.mocked(api.createChore).mockResolvedValueOnce(mockAssignments[0].chore);

    renderView();

    await user.click(screen.getByRole('button', { name: /add chore/i }));
    expect(screen.getByRole('dialog', { name: /add new chore/i })).toBeInTheDocument();

    await user.type(screen.getByLabelText(/chore title/i), 'Water Houseplants');
    await user.type(screen.getByLabelText(/description/i), 'Water ferns and succulents');
    await user.click(screen.getByRole('button', { name: /increment number/i }));
    await user.click(screen.getByRole('radio', { name: /continuous duty/i }));
    await user.click(screen.getByRole('button', { name: /save chore/i }));

    expect(api.createChore).toHaveBeenCalledWith({
      title: 'Water Houseplants',
      description: 'Water ferns and succulents',
      effort_weight: 3,
      completion_type: 'continuous_duty',
    });
  });

  it('undoes a completed chore via Undo button', async () => {
    const user = userEvent.setup();
    vi.mocked(api.uncompleteChore).mockResolvedValueOnce({
      ...mockAssignments[0],
      status: 'pending',
    });

    renderView({
      assignments: [
        {
          ...mockAssignments[0],
          status: 'completed',
          completed_at: new Date().toISOString(),
        },
      ],
    });

    await user.click(screen.getByRole('button', { name: /^undo$/i }));
    expect(api.uncompleteChore).toHaveBeenCalledWith('a-1');
  });

  it('reassigns a chore via OverflowMenu and ChoreReassignModal', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    vi.mocked(api.reassignChore).mockResolvedValueOnce({
      ...mockAssignments[0],
      member_id: 'm-2',
    });

    renderView();

    await user.click(
      screen.getByRole('button', { name: /actions for deep clean bathroom/i })
    );
    await user.click(screen.getByText(/reassign…/i));
    expect(screen.getByRole('dialog', { name: /reassign chore/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^reassign$/i }));
    expect(api.reassignChore).toHaveBeenCalledWith('a-1', 'm-2');
  });

  it('renders single paused rotation notice and activates rotation on Start Rotation click', async () => {
    const user = userEvent.setup();
    vi.mocked(api.activateRotation).mockResolvedValueOnce(mockAssignments);

    renderView({ household: { ...baseHousehold, chore_rotation_active: false } });

    expect(screen.getAllByText(/rotation paused/i)).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: /^start rotation$/i }));
    expect(api.activateRotation).toHaveBeenCalledTimes(1);
  });

  it('requires confirmation modal before Re-shuffle executes and supports Pause Rotation', async () => {
    const user = userEvent.setup();
    vi.mocked(api.reshuffleRotation).mockResolvedValueOnce(mockAssignments);
    vi.mocked(api.deactivateRotation).mockResolvedValueOnce(mockAssignments);

    renderView({ household: { ...baseHousehold, chore_rotation_active: true } });

    await user.click(screen.getByRole('button', { name: /^re-shuffle$/i }));
    expect(api.reshuffleRotation).not.toHaveBeenCalled();
    expect(
      screen.getByRole('dialog', { name: /re-shuffle weekly assignments/i })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /confirm re-shuffle/i }));
    expect(api.reshuffleRotation).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /^pause rotation$/i }));
    expect(api.deactivateRotation).toHaveBeenCalledTimes(1);
  });
});
