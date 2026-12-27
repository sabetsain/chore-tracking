import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChoreCard } from './ChoreCard';
import { ChoreAssignment, Member } from '../types';

describe('ChoreCard Component', () => {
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

  const singleWeeklyChoreAssignment: ChoreAssignment = {
    id: 'asg-1',
    chore_id: 'ch-1',
    member_id: 'm-1',
    week_start_date: '2026-08-24',
    status: 'pending',
    chore: {
      id: 'ch-1',
      household_id: 'h-1',
      title: 'Deep Clean Bathroom',
      description: 'Scrub tub, sink, and tiles',
      effort_weight: 3,
      completion_type: 'single_weekly',
      is_active: true,
      created_at: new Date().toISOString(),
    },
    member: currentMember,
  };

  const continuousChoreAssignment: ChoreAssignment = {
    id: 'asg-2',
    chore_id: 'ch-2',
    member_id: 'm-1',
    week_start_date: '2026-08-24',
    status: 'pending',
    chore: {
      id: 'ch-2',
      household_id: 'h-1',
      title: 'Kitchen Trash & Recycling',
      description: 'Take out bins and replace bags',
      effort_weight: 1,
      completion_type: 'continuous_duty',
      is_active: true,
      created_at: new Date().toISOString(),
    },
    member: currentMember,
    duty_instances_count: 1,
  };

  const mockOnComplete = vi.fn();
  const mockOnUncomplete = vi.fn();
  const mockOnQuickLogDuty = vi.fn();
  const mockOnLogDuty = vi.fn();
  const mockOnUnclaim = vi.fn();
  const mockOnClaim = vi.fn();
  const mockOnSwap = vi.fn();
  const mockOnReassign = vi.fn();
  const mockOnEdit = vi.fn();
  const mockOnDelete = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('mine variant', () => {
    it('renders Carbon tile with title, description, plural pts tag, member tag, and no checkbox', () => {
      render(
        <ChoreCard
          variant="mine"
          assignment={singleWeeklyChoreAssignment}
          currentMember={currentMember}
          allMembers={[currentMember, otherMember]}
          onComplete={mockOnComplete}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
        />
      );

      expect(screen.getByText('Deep Clean Bathroom')).toBeInTheDocument();
      expect(screen.getByText('Scrub tub, sink, and tiles')).toBeInTheDocument();
      expect(screen.getByText('3 pts')).toBeInTheDocument();
      expect(screen.getByText('Alex')).toBeInTheDocument();
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    });

    it('renders singular "1 pt" for effort weight 1', () => {
      render(
        <ChoreCard
          variant="mine"
          assignment={continuousChoreAssignment}
          currentMember={currentMember}
          onQuickLogDuty={mockOnQuickLogDuty}
          onLogDuty={mockOnLogDuty}
        />
      );

      expect(screen.getByText('1 pt')).toBeInTheDocument();
      expect(screen.queryByText('1 pts')).not.toBeInTheDocument();
    });

    it('handles Mark Done and Undo with Completed tag on single_weekly chores', async () => {
      const user = userEvent.setup();
      mockOnComplete.mockResolvedValueOnce(undefined);
      mockOnUncomplete.mockResolvedValueOnce(undefined);

      const { rerender } = render(
        <ChoreCard
          variant="mine"
          assignment={singleWeeklyChoreAssignment}
          currentMember={currentMember}
          onComplete={mockOnComplete}
          onUncomplete={mockOnUncomplete}
        />
      );

      const markDoneBtn = screen.getByRole('button', { name: /mark done/i });
      expect(markDoneBtn.className).toContain('chores-btn-full');
      await user.click(markDoneBtn);
      expect(mockOnComplete).toHaveBeenCalledWith('asg-1');

      rerender(
        <ChoreCard
          variant="mine"
          assignment={{
            ...singleWeeklyChoreAssignment,
            status: 'completed',
            completed_at: new Date().toISOString(),
          }}
          currentMember={currentMember}
          onComplete={mockOnComplete}
          onUncomplete={mockOnUncomplete}
        />
      );

      expect(screen.getByText('Completed')).toBeInTheDocument();
      const title = screen.getByText('Deep Clean Bathroom');
      expect(title.className).toContain('chores-tile__title--completed');

      const undoBtn = screen.getByRole('button', { name: /^undo$/i });
      await user.click(undoBtn);
      expect(mockOnUncomplete).toHaveBeenCalledWith('asg-1');
    });

    it('renders continuous_duty with geometric tally, no checkbox, 1-tap Log Duty and Log with note', async () => {
      const user = userEvent.setup();
      mockOnQuickLogDuty.mockResolvedValueOnce(undefined);

      render(
        <ChoreCard
          variant="mine"
          assignment={continuousChoreAssignment}
          currentMember={currentMember}
          onQuickLogDuty={mockOnQuickLogDuty}
          onLogDuty={mockOnLogDuty}
        />
      );

      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
      expect(screen.getByText('Continuous duty')).toBeInTheDocument();
      expect(screen.getByText('1 instance')).toBeInTheDocument();

      const quickLogBtn = screen.getByRole('button', { name: /^log duty$/i });
      await user.click(quickLogBtn);
      expect(mockOnQuickLogDuty).toHaveBeenCalledWith('asg-2');

      const logNoteBtn = screen.getByRole('button', { name: /log with note/i });
      await user.click(logNoteBtn);
      expect(mockOnLogDuty).toHaveBeenCalledWith(continuousChoreAssignment);
    });

    it('exposes Swap, Reassign…, Release to pool, Edit chore, and Delete chore inside OverflowMenu', async () => {
      const user = userEvent.setup({ pointerEventsCheck: 0 });
      mockOnUnclaim.mockResolvedValueOnce(undefined);

      render(
        <ChoreCard
          variant="mine"
          assignment={singleWeeklyChoreAssignment}
          currentMember={currentMember}
          allMembers={[currentMember, otherMember]}
          isRotationActive={false}
          onSwap={mockOnSwap}
          onReassign={mockOnReassign}
          onUnclaim={mockOnUnclaim}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
        />
      );

      await user.click(
        screen.getByRole('button', { name: /actions for deep clean bathroom/i })
      );
      await user.click(screen.getByText(/^swap$/i));
      expect(mockOnSwap).toHaveBeenCalledWith(singleWeeklyChoreAssignment);

      await user.click(
        screen.getByRole('button', { name: /actions for deep clean bathroom/i })
      );
      await user.click(screen.getByText(/reassign…/i));
      expect(mockOnReassign).toHaveBeenCalledWith(singleWeeklyChoreAssignment);

      await user.click(
        screen.getByRole('button', { name: /actions for deep clean bathroom/i })
      );
      await user.click(screen.getByText(/release to pool/i));
      expect(mockOnUnclaim).toHaveBeenCalledWith('asg-1');

      await user.click(
        screen.getByRole('button', { name: /actions for deep clean bathroom/i })
      );
      await user.click(screen.getByText(/edit chore/i));
      expect(mockOnEdit).toHaveBeenCalledWith(singleWeeklyChoreAssignment.chore);

      await user.click(
        screen.getByRole('button', { name: /actions for deep clean bathroom/i })
      );
      await user.click(screen.getByText(/delete chore/i));
      expect(mockOnDelete).toHaveBeenCalledWith(singleWeeklyChoreAssignment.chore);
    });

    it('hides Release to pool when rotation is active and hides Reassign… when no other active member exists', async () => {
      const user = userEvent.setup();

      render(
        <ChoreCard
          variant="mine"
          assignment={singleWeeklyChoreAssignment}
          currentMember={currentMember}
          allMembers={[currentMember]}
          isRotationActive={true}
          onReassign={mockOnReassign}
          onUnclaim={mockOnUnclaim}
          onEdit={mockOnEdit}
        />
      );

      await user.click(
        screen.getByRole('button', { name: /actions for deep clean bathroom/i })
      );
      expect(
        screen.queryByRole('menuitem', { name: /release to pool/i })
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('menuitem', { name: /reassign/i })
      ).not.toBeInTheDocument();
    });
  });

  describe('roommate variant', () => {
    const roommateAssignment: ChoreAssignment = {
      ...singleWeeklyChoreAssignment,
      id: 'asg-roommate',
      member_id: 'm-2',
      member: otherMember,
    };

    it('renders passive weekly roommate tile without checkbox or primary button', () => {
      render(
        <ChoreCard
          variant="roommate"
          assignment={roommateAssignment}
          currentMember={currentMember}
          allMembers={[currentMember, otherMember]}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
        />
      );

      expect(screen.getByText('Sam')).toBeInTheDocument();
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /mark done/i })).not.toBeInTheDocument();
    });

    it('renders identical Log Duty and Log with note buttons on continuous_duty roommate tile', async () => {
      const user = userEvent.setup();
      mockOnQuickLogDuty.mockResolvedValueOnce(undefined);

      const roommateContinuous: ChoreAssignment = {
        ...continuousChoreAssignment,
        id: 'asg-rc',
        member_id: 'm-2',
        member: otherMember,
        duty_instances_count: 3,
      };

      render(
        <ChoreCard
          variant="roommate"
          assignment={roommateContinuous}
          currentMember={currentMember}
          onQuickLogDuty={mockOnQuickLogDuty}
          onLogDuty={mockOnLogDuty}
        />
      );

      expect(screen.getByText('3 instances')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: /^log duty$/i }));
      expect(mockOnQuickLogDuty).toHaveBeenCalledWith('asg-rc');

      await user.click(screen.getByRole('button', { name: /log with note/i }));
      expect(mockOnLogDuty).toHaveBeenCalledWith(roommateContinuous);
    });
  });

  describe('pool variant', () => {
    const poolAssignment: ChoreAssignment = {
      id: 'asg-pool-1',
      chore_id: 'ch-pool-1',
      member_id: null,
      week_start_date: '2026-08-24',
      status: 'pending',
      chore: {
        id: 'ch-pool-1',
        household_id: 'h-1',
        title: 'Mow Front Lawn',
        description: 'Mow grass and edge the sidewalk',
        effort_weight: 4,
        completion_type: 'single_weekly',
        is_active: true,
        created_at: new Date().toISOString(),
      },
      member: null,
    };

    it('renders Unassigned tag and Claim Chore button', async () => {
      const user = userEvent.setup();
      mockOnClaim.mockResolvedValueOnce(undefined);

      render(
        <ChoreCard
          variant="pool"
          assignment={poolAssignment}
          onClaim={mockOnClaim}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
        />
      );

      expect(screen.getByText('Mow Front Lawn')).toBeInTheDocument();
      expect(screen.getByText('Unassigned')).toBeInTheDocument();

      const claimBtn = screen.getByRole('button', { name: /claim chore/i });
      expect(claimBtn.className).toContain('chores-btn-full');

      await user.click(claimBtn);
      expect(mockOnClaim).toHaveBeenCalledWith('asg-pool-1');
    });

    it('renders Away tag when chore belongs to an away roommate', () => {
      render(
        <ChoreCard
          variant="pool"
          assignment={{
            ...poolAssignment,
            member_id: 'm-2',
            member: { ...otherMember, status: 'away' },
          }}
          onClaim={mockOnClaim}
        />
      );

      expect(screen.getByText('Sam (Away)')).toBeInTheDocument();
    });
  });
});
