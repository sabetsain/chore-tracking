import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { ToastProvider, useToast } from './Toast';

function Trigger({
  message,
  variant = 'info',
  durationMs = 0,
}: {
  message: string;
  variant?: 'info' | 'success' | 'error';
  durationMs?: number;
}) {
  const { showToast } = useToast();
  return (
    <button type="button" onClick={() => showToast(message, variant, durationMs)}>
      Fire
    </button>
  );
}

describe('ToastProvider (Carbon ToastNotification)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders info/success toasts with role="status" inside .chores-toast-container using low-contrast Carbon ToastNotification', async () => {
    const user = userEvent.setup();

    const { container } = render(
      <ToastProvider>
        <Trigger message="Saved changes" variant="success" durationMs={0} />
      </ToastProvider>
    );

    const toastRegion = container.querySelector('.chores-toast-container');
    expect(toastRegion).toBeInTheDocument();
    expect(toastRegion).toHaveAttribute('aria-live', 'polite');

    await user.click(screen.getByRole('button', { name: 'Fire' }));

    const toast = screen.getByRole('status');
    expect(toast).toHaveTextContent('Saved changes');
    expect(toast).toHaveClass('cds--toast-notification');
    expect(toast).toHaveClass('cds--toast-notification--low-contrast');
    expect(toast).toHaveClass('cds--toast-notification--success');
  });

  it('renders error toasts with role="alert" and dismisses on close button click', async () => {
    const user = userEvent.setup();

    render(
      <ToastProvider>
        <Trigger message="Failed to update" variant="error" durationMs={0} />
      </ToastProvider>
    );

    await user.click(screen.getByRole('button', { name: 'Fire' }));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Failed to update');
    expect(alert).toHaveClass('cds--toast-notification--error');

    await user.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('auto-dismisses toast after durationMs', () => {
    vi.useFakeTimers();

    render(
      <ToastProvider>
        <Trigger message="Auto bye" variant="info" durationMs={3000} />
      </ToastProvider>
    );

    const fireBtn = screen.getByRole('button', { name: 'Fire' });
    act(() => {
      fireBtn.click();
    });

    expect(screen.getByRole('status')).toHaveTextContent('Auto bye');

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('throws when useToast is used outside ToastProvider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    function BadConsumer() {
      useToast();
      return null;
    }

    expect(() => render(<BadConsumer />)).toThrow(
      'useToast must be used within a ToastProvider'
    );
    spy.mockRestore();
  });
});
