import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import {
  Button,
  ConfirmDialog,
  ErrorBanner,
  FormField,
  Modal,
  ToastProvider,
  useToast,
} from './index';

describe('components/ui primitives', () => {
  it('Button enforces loading and disabled states with aria-busy', () => {
    render(
      <Button loading fullWidth>
        Saving
      </Button>
    );

    const btn = screen.getByRole('button', { name: /saving/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('aria-busy', 'true');
    expect(btn.className).toContain('w-full');
  });

  it('ErrorBanner renders alert role when message is present and nothing when empty', () => {
    const { rerender } = render(<ErrorBanner message={null} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    rerender(<ErrorBanner message="Something went wrong" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
  });

  it('FormField associates label, helperText, and error with its input', () => {
    render(
      <FormField id="chore-title" label="Chore Title" required error="Title required">
        <input type="text" />
      </FormField>
    );

    const input = screen.getByLabelText(/chore title/i);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'chore-title-error');
    expect(screen.getByRole('alert')).toHaveTextContent('Title required');
  });

  it('Modal renders accessible dialog, closes on Escape, and restores previous focus', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    const { rerender } = render(
      <>
        <button type="button">Opener</button>
        <Modal isOpen={false} onClose={onClose} title="Edit Chore">
          <input aria-label="Name" />
        </Modal>
      </>
    );

    const opener = screen.getByRole('button', { name: 'Opener' });
    opener.focus();

    rerender(
      <>
        <button type="button">Opener</button>
        <Modal isOpen={true} onClose={onClose} title="Edit Chore">
          <input aria-label="Name" />
        </Modal>
      </>
    );

    const dialog = screen.getByRole('dialog', { name: 'Edit Chore' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);

    rerender(
      <>
        <button type="button">Opener</button>
        <Modal isOpen={false} onClose={onClose} title="Edit Chore">
          <input aria-label="Name" />
        </Modal>
      </>
    );

    await waitFor(() => {
      expect(document.activeElement).toBe(opener);
    });
  });

  it('ConfirmDialog invokes onConfirm and onClose', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onConfirm = vi.fn();

    render(
      <ConfirmDialog
        isOpen={true}
        onClose={onClose}
        onConfirm={onConfirm}
        title="Remove Member"
        description="Are you sure?"
        confirmLabel="Remove"
        destructive
      />
    );

    expect(screen.getByRole('dialog', { name: 'Remove Member' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ToastProvider shows and dismisses toast notifications', async () => {
    const user = userEvent.setup();

    function Trigger() {
      const { showToast } = useToast();
      return (
        <button type="button" onClick={() => showToast('Failed to update', 'error', 0)}>
          Fire
        </button>
      );
    }

    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>
    );

    await user.click(screen.getByRole('button', { name: 'Fire' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Failed to update');

    await user.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });
});
