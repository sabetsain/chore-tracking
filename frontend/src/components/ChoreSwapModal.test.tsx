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

  it('allows selecting a second target and submitting swap', async () => {
    const user = userEvent.setup();
    onSwap.mockResolvedValueOnce(undefined);

    const source = makeAssignment({
      id: 'src-1',
      chore: makeChore({ title: 'Dishes' }),
      member: makeMember({ nickname: 'Alex' }),
    });
    const target1 = makeAssignment({
      id: 'tgt-1',
      chore: makeChore({ title: 'Sweep' }),
      member: makeMember({ nickname: 'Sam' }),
    });
    const target2 = makeAssignment({
      id: 'tgt-2',
      chore: makeChore({ title: 'Mop' }),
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

    await user.click(screen.getByRole('button', { name: /mop/i }));
    await user.click(screen.getByRole('button', { name: /confirm swap/i }));

    expect(onSwap).toHaveBeenCalledWith('src-1', 'tgt-2');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('surfaces inline ErrorBanner if swap fails', async () => {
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
      expect(screen.getByRole('alert')).toHaveTextContent('Target is already completed');
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});
