import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChoreReassignModal } from './ChoreReassignModal';
import { makeAssignment, makeChore, makeMember } from '../test/factories';

describe('ChoreReassignModal', () => {
  const onClose = vi.fn();
  const onReassign = vi.fn();

  const alex = makeMember({ id: 'm-1', nickname: 'Alex', status: 'active' });
  const sam = makeMember({ id: 'm-2', nickname: 'Sam', status: 'active' });
  const awayTaylor = makeMember({ id: 'm-3', nickname: 'Taylor', status: 'away' });

  const assignment = makeAssignment({
    id: 'asg-1',
    member_id: 'm-1',
    member: alex,
    chore: makeChore({ title: 'Scrub Kitchen Sink', effort_weight: 1 }),
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists only other active members and submits reassignment', async () => {
    const user = userEvent.setup();
    onReassign.mockResolvedValueOnce(undefined);

    render(
      <ChoreReassignModal
        isOpen={true}
        assignment={assignment}
        allMembers={[alex, sam, awayTaylor]}
        onClose={onClose}
        onReassign={onReassign}
      />
    );

    const select = screen.getByLabelText(/assign to/i);
    expect(screen.getByRole('option', { name: 'Sam' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Alex' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Taylor' })).not.toBeInTheDocument();
    expect(screen.getByText('1 pt')).toBeInTheDocument();

    await user.selectOptions(select, 'm-2');
    await user.click(screen.getByRole('button', { name: /^reassign$/i }));

    expect(onReassign).toHaveBeenCalledWith('asg-1', 'm-2');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('disables submit when no other active members exist', () => {
    render(
      <ChoreReassignModal
        isOpen={true}
        assignment={assignment}
        allMembers={[alex, awayTaylor]}
        onClose={onClose}
        onReassign={onReassign}
      />
    );

    expect(screen.getByText(/no other active members/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^reassign$/i })).toBeDisabled();
  });

  it('displays inline error notification when reassignment fails', async () => {
    const user = userEvent.setup();
    onReassign.mockRejectedValueOnce(new Error('Member unavailable'));

    render(
      <ChoreReassignModal
        isOpen={true}
        assignment={assignment}
        allMembers={[alex, sam]}
        onClose={onClose}
        onReassign={onReassign}
      />
    );

    await user.click(screen.getByRole('button', { name: /^reassign$/i }));

    await waitFor(() => {
      expect(screen.getByText('Member unavailable')).toBeInTheDocument();
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});
