import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CycleDurationModal } from './CycleDurationModal';

describe('CycleDurationModal', () => {
  const onClose = vi.fn();
  const onConfirm = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders preset chips including custom defaultMinutes and confirms selected chip', async () => {
    const user = userEvent.setup();
    render(
      <CycleDurationModal
        isOpen={true}
        applianceName="Washer"
        defaultMinutes={50}
        onClose={onClose}
        onConfirm={onConfirm}
      />
    );

    expect(screen.getByRole('dialog', { name: /set cycle duration/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '50m' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '30m' }));
    await user.click(screen.getByRole('button', { name: /start cycle/i }));

    expect(onConfirm).toHaveBeenCalledWith(30);
  });

  it('ignores out-of-range custom duration (>720) and accepts valid custom duration', async () => {
    const user = userEvent.setup();
    render(
      <CycleDurationModal
        isOpen={true}
        applianceName="Dryer"
        defaultMinutes={45}
        onClose={onClose}
        onConfirm={onConfirm}
      />
    );

    const input = screen.getByLabelText(/custom duration/i);
    await user.type(input, '900');
    await user.click(screen.getByRole('button', { name: /start cycle/i }));
    expect(onConfirm).not.toHaveBeenCalled();

    await user.clear(input);
    await user.type(input, '90');
    await user.click(screen.getByRole('button', { name: /start cycle/i }));
    expect(onConfirm).toHaveBeenCalledWith(90);
  });
});
