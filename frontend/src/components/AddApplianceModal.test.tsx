import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AddApplianceModal } from './AddApplianceModal';
import { Appliance } from '../types';

vi.mock('../utils/soundEffects', () => ({
  soundEffects: {
    playWoodClick: vi.fn(),
    getMuted: vi.fn().mockReturnValue(false),
    setMuted: vi.fn(),
    toggleMuted: vi.fn(),
  },
}));

describe('AddApplianceModal (Iteration 1 lockstep checks)', () => {
  const mockOnClose = vi.fn();
  const mockOnSave = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockOnSave.mockResolvedValue(undefined);
  });

  it('adds a non-duplicate canonical state when clicking Add Step', async () => {
    const user = userEvent.setup();
    render(<AddApplianceModal isOpen={true} onClose={mockOnClose} onSave={mockOnSave} />);

    // Default steps are ['dirty', 'running', 'needs_attention']
    const addStepBtn = screen.getByRole('button', { name: /add step/i });
    await user.click(addStepBtn);

    const step4Select = screen.getByLabelText('Cycle Step 4') as HTMLSelectElement;
    expect(step4Select.value).toBe('empty');

    await user.click(addStepBtn);
    const step5Select = screen.getByLabelText('Cycle Step 5') as HTMLSelectElement;
    expect(step5Select.value).toBe('clean');
  });

  it('rejects duplicate cycle steps on submit without calling onSave', async () => {
    const user = userEvent.setup();
    render(<AddApplianceModal isOpen={true} onClose={mockOnClose} onSave={mockOnSave} />);

    await user.type(screen.getByPlaceholderText(/appliance name/i), 'Test Machine');

    // Change Step 3 from 'needs_attention' to 'dirty' to create duplicate
    const step3Select = screen.getByLabelText('Cycle Step 3');
    await user.selectOptions(step3Select, 'dirty');

    await user.click(screen.getByRole('button', { name: /save appliance/i }));

    expect(
      screen.getByText(/cycle steps must be unique/i)
    ).toBeInTheDocument();
    expect(mockOnSave).not.toHaveBeenCalled();
  });

  it('prefers type over deprecated icon alias when editing an appliance', async () => {
    const user = userEvent.setup();
    const existing: Appliance = {
      id: 'app-1',
      household_id: 'h-1',
      name: 'Espresso Maker',
      type: 'coffee',
      icon: 'zap',
      current_state: 'empty',
      state_step_1: 'empty',
      state_step_2: 'running',
      state_step_3: 'needs_attention',
      timer_enabled: false,
      state_updated_at: new Date().toISOString(),
    };

    render(
      <AddApplianceModal
        isOpen={true}
        onClose={mockOnClose}
        onSave={mockOnSave}
        appliance={existing}
      />
    );

    await user.click(screen.getByRole('button', { name: /update appliance/i }));

    expect(mockOnSave).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'coffee',
        icon: 'coffee',
      })
    );
  });

  it('clears empty/NaN timer input safely and clamps values to 1..720', async () => {
    const user = userEvent.setup();
    render(<AddApplianceModal isOpen={true} onClose={mockOnClose} onSave={mockOnSave} />);

    const durationInput = screen.getByLabelText(/default duration/i) as HTMLInputElement;
    await user.clear(durationInput);
    expect(durationInput.value).toBe('');

    await user.type(durationInput, '999');
    expect(durationInput.value).toBe('720');
  });
});
