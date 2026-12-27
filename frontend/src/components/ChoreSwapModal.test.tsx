import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChoreSwapModal } from './ChoreSwapModal';
import { makeAssignment, makeChore, makeMember } from '../test/factories';

describe('ChoreSwapModal', () => {
  const onClose = vi.fn();
  const onSwap = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('disables Confirm Swap when no target chores are available', () => {
    const source = makeAssignment({
      chore: makeChore({ title: 'Dishes' }),
      member: makeMember({ nickname: 'Alex' }),
    });

    render(
      <ChoreSwapModal
        isOpen={true}
        sourceAssignment={source}
        availableTargets={[]}
        onClose={onClose}
        onSwap={onSwap}
      />
    );

    expect(screen.getByText(/no other pending chores available/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /confirm swap/i })).toBeDisabled();
  });

  it('allows selecting a second target radio option and submitting swap', async () => {
    const user = userEvent.setup();
    onSwap.mockResolvedValueOnce(undefined);

    const source = makeAssignment({
      id: 'src-1',
      chore: makeChore({ title: 'Dishes', effort_weight: 1 }),
      member: makeMember({ nickname: 'Alex' }),
    });
    const target1 = makeAssignment({
      id: 'tgt-1',
      chore: makeChore({ title: 'Sweep', effort_weight: 2 }),
      member: makeMember({ nickname: 'Sam' }),
    });
    const target2 = makeAssignment({
      id: 'tgt-2',
      chore: makeChore({ title: 'Mop', effort_weight: 1 }),
      member: makeMember({ nickname: 'Casey' }),
    });

    render(
      <ChoreSwapModal
        isOpen={true}
        sourceAssignment={source}
        availableTargets={[target1, target2]}
        onClose={onClose}
        onSwap={onSwap}
      />
    );

    expect(screen.getByText('1 pt')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /mop/i }));
    await user.click(screen.getByRole('button', { name: /confirm swap/i }));

    expect(onSwap).toHaveBeenCalledWith('src-1', 'tgt-2');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('surfaces inline error notification if swap fails', async () => {
    const user = userEvent.setup();
    onSwap.mockRejectedValueOnce(new Error('Target is already completed'));

    const source = makeAssignment({ id: 'src-1', chore: makeChore({ title: 'Dishes' }) });
    const target = makeAssignment({ id: 'tgt-1', chore: makeChore({ title: 'Sweep' }) });

    render(
      <ChoreSwapModal
        isOpen={true}
        sourceAssignment={source}
        availableTargets={[target]}
        onClose={onClose}
        onSwap={onSwap}
      />
    );

    await user.click(screen.getByRole('button', { name: /confirm swap/i }));

    await waitFor(() => {
      expect(screen.getByText('Target is already completed')).toBeInTheDocument();
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});
