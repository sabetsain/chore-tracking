import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChoreFormModal } from './ChoreFormModal';
import { makeChore } from '../test/factories';

describe('ChoreFormModal', () => {
  const onClose = vi.fn();
  const onSubmit = vi.fn();
  const onDelete = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a new chore in create mode and closes on success', async () => {
    const user = userEvent.setup();
    onSubmit.mockResolvedValueOnce(undefined);

    render(<ChoreFormModal isOpen={true} onClose={onClose} onSubmit={onSubmit} />);

    expect(screen.getByRole('dialog', { name: /add new chore/i })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/chore title/i), 'Vacuum Living Room');
    await user.click(screen.getByRole('button', { name: /increment number/i }));
    await user.click(screen.getByRole('button', { name: /save chore/i }));

    expect(onSubmit).toHaveBeenCalledWith({
      title: 'Vacuum Living Room',
      description: undefined,
      effort_weight: 3,
      completion_type: 'single_weekly',
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows inline error notification and preserves user input when submit rejects', async () => {
    const user = userEvent.setup();
    onSubmit.mockRejectedValueOnce(new Error('Server validation error'));

    render(<ChoreFormModal isOpen={true} onClose={onClose} onSubmit={onSubmit} />);

    const titleInput = screen.getByLabelText(/chore title/i);
    await user.type(titleInput, 'Mop Kitchen');
    await user.click(screen.getByRole('button', { name: /save chore/i }));

    await waitFor(() => {
      expect(screen.getByText('Server validation error')).toBeInTheDocument();
    });
    expect(titleInput).toHaveValue('Mop Kitchen');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('displays singular "1 pt" preview when effort weight is decremented to 1', async () => {
    const user = userEvent.setup();

    render(<ChoreFormModal isOpen={true} onClose={onClose} onSubmit={onSubmit} />);

    expect(screen.getByText('2 pts')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /decrement number/i }));
    expect(screen.getByText('1 pt')).toBeInTheDocument();
  });

  it('edits an existing chore and supports delete via Carbon danger Modal', async () => {
    const user = userEvent.setup();
    const chore = makeChore({ title: 'Clean Oven', effort_weight: 5 });
    onDelete.mockResolvedValueOnce(undefined);

    render(
      <ChoreFormModal
        isOpen={true}
        chore={chore}
        onClose={onClose}
        onSubmit={onSubmit}
        onDelete={onDelete}
      />
    );

    expect(screen.getByRole('dialog', { name: /edit chore/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/chore title/i)).toHaveValue('Clean Oven');

    await user.click(screen.getByRole('button', { name: /^delete chore$/i }));
    expect(screen.getByRole('dialog', { name: /^delete chore$/i })).toBeInTheDocument();

    const confirmButtons = screen.getAllByRole('button', { name: /^delete chore$/i });
    await user.click(confirmButtons[confirmButtons.length - 1]);

    expect(onDelete).toHaveBeenCalledWith(chore.id);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
