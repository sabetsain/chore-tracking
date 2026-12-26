import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChoreLogModal } from './ChoreLogModal';
import { makeAssignment, makeChore } from '../test/factories';

describe('ChoreLogModal', () => {
  const onClose = vi.fn();
  const onSubmitLog = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('submits duty log with trimmed note and closes on success', async () => {
    const user = userEvent.setup();
    onSubmitLog.mockResolvedValueOnce(undefined);
    const assignment = makeAssignment({
      id: 'asg-trash',
      chore: makeChore({ title: 'Take Out Trash', completion_type: 'continuous_duty' }),
    });

    render(
      <ChoreLogModal
        isOpen={true}
        assignment={assignment}
        onClose={onClose}
        onSubmitLog={onSubmitLog}
      />
    );

    expect(screen.getByRole('dialog', { name: /log duty instance/i })).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText(/optional note/i), '  Compost & recycling  ');
    await user.click(screen.getByRole('button', { name: /submit log/i }));

    expect(onSubmitLog).toHaveBeenCalledWith('asg-trash', 'Compost & recycling');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('surfaces inline ErrorBanner and stays open when submission rejects', async () => {
    const user = userEvent.setup();
    onSubmitLog.mockRejectedValueOnce(new Error('Duty already completed'));
    const assignment = makeAssignment({ id: 'asg-trash' });

    render(
      <ChoreLogModal
        isOpen={true}
        assignment={assignment}
        onClose={onClose}
        onSubmitLog={onSubmitLog}
      />
    );

    await user.click(screen.getByRole('button', { name: /submit log/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Duty already completed');
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});
