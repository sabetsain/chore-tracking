import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ApplianceCard } from './ApplianceCard';
import { Appliance } from '../types';
import { audioService } from '../utils/audioService';

describe('ApplianceCard Component (Carbon v11)', () => {
  const mockOnUpdateState = vi.fn();
  const mockOnViewHistory = vi.fn();
  const mockOnEdit = vi.fn();
  const mockOnRequestReset = vi.fn();
  const mockOnRequestDelete = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const baseAppliance: Appliance = {
    id: 'app-washer-1',
    household_id: 'h-1',
    name: 'Smart Laundry Washer',
    type: 'washer',
    icon: 'washing machine',
    current_state: 'empty',
    state_step_1: 'empty',
    state_step_2: 'running',
    state_step_3: 'needs_attention',
    timer_enabled: true,
    default_timer_minutes: 45,
    state_updated_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
    updated_by_member: {
      id: 'm-1',
      household_id: 'h-1',
      nickname: 'Alex',
      role: 'admin',
      status: 'active',
      created_at: new Date().toISOString(),
    },
  };

  it('renders calm Sentence-case status Tag and elapsed timestamp', () => {
    render(
      <ApplianceCard
        appliance={baseAppliance}
        onUpdateState={mockOnUpdateState}
        onViewHistory={mockOnViewHistory}
        onEdit={mockOnEdit}
        onRequestReset={mockOnRequestReset}
        onRequestDelete={mockOnRequestDelete}
      />
    );

    const statusEl = screen.getByRole('status');
    expect(statusEl).toHaveTextContent('Empty');
    expect(screen.getByText('Updated 10m ago')).toBeInTheDocument();
  });

  it('maps dirty, needs_attention, and clean states to calm Sentence-case labels', () => {
    const { rerender } = render(
      <ApplianceCard
        appliance={{ ...baseAppliance, current_state: 'dirty', state_step_1: 'dirty' }}
        onUpdateState={mockOnUpdateState}
        onViewHistory={mockOnViewHistory}
      />
    );
    expect(screen.getByRole('status')).toHaveTextContent('Dirty');

    rerender(
      <ApplianceCard
        appliance={{ ...baseAppliance, current_state: 'needs_attention' }}
        onUpdateState={mockOnUpdateState}
        onViewHistory={mockOnViewHistory}
      />
    );
    expect(screen.getByRole('status')).toHaveTextContent('Ready to empty');

    rerender(
      <ApplianceCard
        appliance={{ ...baseAppliance, current_state: 'clean' }}
        onUpdateState={mockOnUpdateState}
        onViewHistory={mockOnViewHistory}
      />
    );
    expect(screen.getByRole('status')).toHaveTextContent('Clean');
  });

  it('shows attribution when updated_by_member exists and omits System/Sensor when missing', () => {
    const { rerender } = render(
      <ApplianceCard
        appliance={baseAppliance}
        onUpdateState={mockOnUpdateState}
        onViewHistory={mockOnViewHistory}
      />
    );
    expect(screen.getByText('Updated by Alex')).toBeInTheDocument();

    rerender(
      <ApplianceCard
        appliance={{ ...baseAppliance, updated_by_member: undefined }}
        onUpdateState={mockOnUpdateState}
        onViewHistory={mockOnViewHistory}
      />
    );
    expect(screen.queryByText(/System\/Sensor/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Updated by/i)).not.toBeInTheDocument();
  });

  it('omits duplicate type subtitle on the tile', () => {
    render(
      <ApplianceCard
        appliance={baseAppliance}
        onUpdateState={mockOnUpdateState}
        onViewHistory={mockOnViewHistory}
      />
    );
    expect(screen.queryByText(/^washer$/i)).not.toBeInTheDocument();
  });

  it('renders full-width primary CTA button and triggers 1-tap transition when timer disabled', async () => {
    const user = userEvent.setup();
    mockOnUpdateState.mockResolvedValueOnce(undefined);

    render(
      <ApplianceCard
        appliance={{ ...baseAppliance, timer_enabled: false }}
        onUpdateState={mockOnUpdateState}
        onViewHistory={mockOnViewHistory}
      />
    );

    const actionBtn = screen.getByRole('button', { name: /Start Cycle/i });
    expect(actionBtn.className).toContain('chores-btn-full');

    await user.click(actionBtn);
    expect(mockOnUpdateState).toHaveBeenCalledWith('app-washer-1', 'running');
  });

  it('opens duration picker modal when starting a timed cycle', async () => {
    const user = userEvent.setup();
    render(
      <ApplianceCard
        appliance={baseAppliance}
        onUpdateState={mockOnUpdateState}
        onViewHistory={mockOnViewHistory}
      />
    );

    await user.click(screen.getByRole('button', { name: /start cycle/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '30m' }));

    const startButtons = screen.getAllByRole('button', { name: /start cycle/i });
    await user.click(startButtons[startButtons.length - 1]);
    expect(mockOnUpdateState).toHaveBeenCalledWith('app-washer-1', 'running', 30);
  });

  it('renders live countdown and ProgressBar when running with active UTC timer', () => {
    const runningAppliance: Appliance = {
      ...baseAppliance,
      current_state: 'running',
      timer_started_at: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
      timer_ends_at: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
    };

    render(
      <ApplianceCard
        appliance={runningAppliance}
        onUpdateState={mockOnUpdateState}
        onViewHistory={mockOnViewHistory}
      />
    );

    expect(screen.getByRole('status')).toHaveTextContent('Running');
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.getAllByText(/20m|19m/i).length).toBeGreaterThan(0);

    const actionBtn = screen.getByRole('button', { name: /running/i });
    expect(actionBtn).toBeDisabled();
  });

  it('shows Cycle complete Tag, warning notification, and confirm button when timer elapses', async () => {
    const user = userEvent.setup();
    const clickSpy = vi.spyOn(audioService, 'playClick').mockImplementation(() => {});
    const finishedAppliance: Appliance = {
      ...baseAppliance,
      current_state: 'running',
      timer_ends_at: new Date(Date.now() - 60 * 1000).toISOString(),
    };

    render(
      <ApplianceCard
        appliance={finishedAppliance}
        onUpdateState={mockOnUpdateState}
        onViewHistory={mockOnViewHistory}
      />
    );

    expect(screen.getAllByText('Cycle complete').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Confirm when unloaded/i)).toBeInTheDocument();
    expect(clickSpy).toHaveBeenCalled();

    const confirmBtn = screen.getByRole('button', { name: /confirm & mark ready/i });
    expect(confirmBtn).not.toBeDisabled();
    await user.click(confirmBtn);
    expect(mockOnUpdateState).toHaveBeenCalledWith('app-washer-1', 'needs_attention');
    clickSpy.mockRestore();
  });

  const findMenuItem = (label: RegExp) => {
    const items = Array.from(document.querySelectorAll('[role="menuitem"]'));
    return items.find((el) => label.test(el.textContent || '')) as HTMLElement | undefined;
  };

  it('hides Abort / Reset cycle in OverflowMenu when idle and shows it when mid-cycle', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <ApplianceCard
        appliance={baseAppliance}
        onUpdateState={mockOnUpdateState}
        onViewHistory={mockOnViewHistory}
        onEdit={mockOnEdit}
        onRequestReset={mockOnRequestReset}
        onRequestDelete={mockOnRequestDelete}
      />
    );

    await user.click(screen.getByRole('button', { name: /Actions for Smart Laundry Washer/i }));
    expect(findMenuItem(/Edit appliance/i)).toBeInTheDocument();
    expect(findMenuItem(/View history/i)).toBeInTheDocument();
    expect(findMenuItem(/Delete appliance/i)).toBeInTheDocument();
    expect(findMenuItem(/Abort \/ Reset cycle/i)).toBeUndefined();

    rerender(
      <ApplianceCard
        appliance={{ ...baseAppliance, current_state: 'running' }}
        onUpdateState={mockOnUpdateState}
        onViewHistory={mockOnViewHistory}
        onEdit={mockOnEdit}
        onRequestReset={mockOnRequestReset}
        onRequestDelete={mockOnRequestDelete}
      />
    );

    const resetItem = findMenuItem(/Abort \/ Reset cycle/i);
    expect(resetItem).toBeInTheDocument();
    resetItem!.click();
    expect(mockOnRequestReset).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'app-washer-1', current_state: 'running' })
    );
  });

  it('invokes onEdit, onViewHistory, and onRequestDelete from OverflowMenu', async () => {
    const user = userEvent.setup();
    render(
      <ApplianceCard
        appliance={baseAppliance}
        onUpdateState={mockOnUpdateState}
        onViewHistory={mockOnViewHistory}
        onEdit={mockOnEdit}
        onRequestDelete={mockOnRequestDelete}
      />
    );

    await user.click(screen.getByRole('button', { name: /Actions for Smart Laundry Washer/i }));
    findMenuItem(/Edit appliance/i)!.click();
    expect(mockOnEdit).toHaveBeenCalledWith(baseAppliance);

    await user.click(screen.getByRole('button', { name: /Actions for Smart Laundry Washer/i }));
    findMenuItem(/View history/i)!.click();
    expect(mockOnViewHistory).toHaveBeenCalledWith(baseAppliance);

    await user.click(screen.getByRole('button', { name: /Actions for Smart Laundry Washer/i }));
    findMenuItem(/Delete appliance/i)!.click();
    expect(mockOnRequestDelete).toHaveBeenCalledWith(baseAppliance);
  });
});
