import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ApplianceDashboard } from './ApplianceDashboard';
import { ToastProvider } from './ui';
import { api } from '../api/client';
import { Appliance, ApplianceStateLog } from '../types';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      listAppliances: vi.fn(),
      updateApplianceState: vi.fn(),
      getApplianceHistory: vi.fn(),
      createAppliance: vi.fn(),
      updateAppliance: vi.fn(),
      resetAppliance: vi.fn(),
    },
  };
});

describe('ApplianceDashboard Component', () => {
  const mockAppliances: Appliance[] = [
    {
      id: 'app-1',
      household_id: 'h-1',
      name: 'Kitchen Dishwasher',
      type: 'dishwasher',
      current_state: 'dirty',
      state_step_1: 'dirty',
      state_step_2: 'running',
      state_step_3: 'needs_attention',
      timer_enabled: false,
      state_updated_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      updated_by_member: {
        id: 'm-1',
        household_id: 'h-1',
        nickname: 'Sam',
        role: 'member',
        status: 'active',
        created_at: new Date().toISOString(),
      },
    },
    {
      id: 'app-2',
      household_id: 'h-1',
      name: 'Main Washing Machine',
      type: 'washer',
      current_state: 'needs_attention',
      state_step_1: 'empty',
      state_step_2: 'running',
      state_step_3: 'needs_attention',
      timer_enabled: false,
      state_updated_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
      updated_by_member: {
        id: 'm-2',
        household_id: 'h-1',
        nickname: 'Alex',
        role: 'admin',
        status: 'active',
        created_at: new Date().toISOString(),
      },
    },
  ];

  const mockLogs: ApplianceStateLog[] = [
    {
      id: 'log-1',
      appliance_id: 'app-1',
      from_state: 'empty',
      to_state: 'dirty',
      trigger_source: 'manual',
      created_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      actor_member: {
        id: 'm-1',
        household_id: 'h-1',
        nickname: 'Sam',
        role: 'member',
        status: 'active',
        created_at: new Date().toISOString(),
      },
    },
  ];

  const renderDashboard = (appliances: Appliance[] = mockAppliances) => {
    vi.mocked(api.listAppliances).mockResolvedValue(appliances);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(['appliances'], appliances);
    return render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <ApplianceDashboard />
        </ToastProvider>
      </QueryClientProvider>
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders appliance cards with status badges and actor info', () => {
    renderDashboard();

    expect(screen.getByText('Kitchen Dishwasher')).toBeInTheDocument();
    expect(screen.getByText('Main Washing Machine')).toBeInTheDocument();
    expect(screen.getByText(/dirty/i)).toBeInTheDocument();
    expect(screen.getByText(/needs attention/i)).toBeInTheDocument();
    expect(screen.getByText(/Sam/i)).toBeInTheDocument();
    expect(screen.getByText(/Alex/i)).toBeInTheDocument();
  });

  it('triggers 1-tap state transition when action button is clicked', async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateApplianceState).mockResolvedValueOnce({
      ...mockAppliances[0],
      current_state: 'running',
    });

    renderDashboard();

    const startCycleBtn = screen.getByRole('button', { name: /start cycle|running/i });
    await user.click(startCycleBtn);

    expect(api.updateApplianceState).toHaveBeenCalledWith('app-1', 'running', {
      timerDurationMinutes: undefined,
    });
  });

  it('opens history modal when History button is clicked', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getApplianceHistory).mockResolvedValueOnce(mockLogs);

    renderDashboard();

    const historyBtns = screen.getAllByRole('button', { name: /history/i });
    await user.click(historyBtns[0]);

    expect(api.getApplianceHistory).toHaveBeenCalledWith('app-1');
    await waitFor(() => {
      expect(screen.getByRole('dialog', { name: /Activity History/i })).toBeInTheDocument();
      expect(screen.getByText(/empty → dirty/i)).toBeInTheDocument();
    });
  });

  it('opens guided add appliance modal and creates custom appliance', async () => {
    const user = userEvent.setup();
    vi.mocked(api.createAppliance).mockResolvedValueOnce({
      ...mockAppliances[0],
      id: 'app-3',
      name: 'Balcony Dryer',
    });

    renderDashboard();

    await user.click(screen.getByRole('button', { name: /add appliance/i }));

    expect(screen.getByPlaceholderText(/appliance name/i)).toBeInTheDocument();
    await user.type(screen.getByPlaceholderText(/appliance name/i), 'Balcony Dryer');

    await user.click(screen.getByRole('button', { name: /save appliance|create/i }));

    expect(api.createAppliance).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Balcony Dryer',
      })
    );
  });

  it('opens edit modal from appliance card and updates appliance', async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateAppliance).mockResolvedValueOnce({
      ...mockAppliances[0],
      name: 'Modern Kitchen Dishwasher',
    });

    renderDashboard();

    const editBtns = screen.getAllByRole('button', { name: /edit appliance/i });
    await user.click(editBtns[0]);

    expect(screen.getByRole('dialog', { name: /Edit Appliance/i })).toBeInTheDocument();
    const nameInput = screen.getByPlaceholderText(/appliance name/i);
    expect(nameInput).toHaveValue('Kitchen Dishwasher');

    await user.clear(nameInput);
    await user.type(nameInput, 'Modern Kitchen Dishwasher');

    await user.click(screen.getByRole('button', { name: /update appliance/i }));

    expect(api.updateAppliance).toHaveBeenCalledWith(
      'app-1',
      expect.objectContaining({
        name: 'Modern Kitchen Dishwasher',
      })
    );
  });

  it('triggers reset action on an appliance', async () => {
    const user = userEvent.setup();
    vi.mocked(api.resetAppliance).mockResolvedValueOnce(mockAppliances[0]);

    renderDashboard();

    const resetBtns = screen.getAllByRole('button', { name: /abort \/ reset cycle/i });
    await user.click(resetBtns[0]);

    expect(api.resetAppliance).toHaveBeenCalledWith('app-1');
  });

  it('renders "Start Cycle" directly for empty appliances and "Mark Emptied" for clean dishwasher', async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateApplianceState).mockResolvedValue(mockAppliances[0]);

    const testAppliances: Appliance[] = [
      {
        id: 'washer-1',
        household_id: 'h-1',
        name: 'Main Washing Machine',
        type: 'washer',
        current_state: 'empty',
        state_step_1: 'empty',
        state_step_2: 'running',
        state_step_3: 'needs_attention',
        timer_enabled: false,
        state_updated_at: new Date().toISOString(),
      },
      {
        id: 'dryer-1',
        household_id: 'h-1',
        name: 'Main Clothes Dryer',
        type: 'dryer',
        current_state: 'empty',
        state_step_1: 'empty',
        state_step_2: 'running',
        state_step_3: 'needs_attention',
        timer_enabled: false,
        state_updated_at: new Date().toISOString(),
      },
      {
        id: 'dw-1',
        household_id: 'h-1',
        name: 'Kitchen Dishwasher',
        type: 'dishwasher',
        current_state: 'needs_attention',
        state_step_1: 'dirty',
        state_step_2: 'running',
        state_step_3: 'needs_attention',
        timer_enabled: false,
        state_updated_at: new Date().toISOString(),
      },
    ];

    renderDashboard(testAppliances);

    const startCycleBtns = screen.getAllByRole('button', { name: /start cycle/i });
    expect(startCycleBtns.length).toBe(2);

    await user.click(startCycleBtns[0]);
    expect(api.updateApplianceState).toHaveBeenCalledWith('washer-1', 'running', {
      timerDurationMinutes: undefined,
    });

    const markEmptiedBtn = screen.getByRole('button', { name: /mark emptied/i });
    await user.click(markEmptiedBtn);
    expect(api.updateApplianceState).toHaveBeenCalledWith('dw-1', 'dirty', {
      timerDurationMinutes: undefined,
    });
  });

  it('shows "Former Member" for deleted actors on manual/reset/config_reset logs and "System" for non-manual logs', async () => {
    const user = userEvent.setup();
    const deletedActorLogs: ApplianceStateLog[] = [
      {
        id: 'log-manual',
        appliance_id: 'app-1',
        from_state: 'empty',
        to_state: 'dirty',
        trigger_source: 'manual',
        actor_member_id: null,
        actor_member: null,
        created_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      },
      {
        id: 'log-reset',
        appliance_id: 'app-1',
        from_state: 'running',
        to_state: 'empty',
        trigger_source: 'reset',
        actor_member_id: null,
        actor_member: null,
        created_at: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
      },
      {
        id: 'log-config-reset',
        appliance_id: 'app-1',
        from_state: 'dirty',
        to_state: 'empty',
        trigger_source: 'config_reset',
        actor_member_id: null,
        actor_member: null,
        created_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
      },
      {
        id: 'log-legacy-sensor',
        appliance_id: 'app-1',
        from_state: 'empty',
        to_state: 'running',
        trigger_source: 'sensor_webhook',
        actor_member_id: null,
        actor_member: null,
        created_at: new Date(Date.now() - 40 * 60 * 1000).toISOString(),
      },
      {
        id: 'log-system',
        appliance_id: 'app-1',
        from_state: 'running',
        to_state: 'running',
        trigger_source: 'timer',
        actor_member_id: null,
        actor_member: null,
        created_at: new Date(Date.now() - 50 * 60 * 1000).toISOString(),
      },
    ];
    vi.mocked(api.getApplianceHistory).mockResolvedValueOnce(deletedActorLogs);

    renderDashboard();

    const historyBtns = screen.getAllByRole('button', { name: /history/i });
    await user.click(historyBtns[0]);

    await waitFor(() => {
      expect(screen.getAllByText('Former Member')).toHaveLength(3);
      expect(screen.getAllByText('System')).toHaveLength(2);
      expect(screen.queryByText('IoT Sensor')).not.toBeInTheDocument();
    });
  });
});
