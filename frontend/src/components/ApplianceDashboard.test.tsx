import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
      deleteAppliance: vi.fn(),
    },
  };
});

describe('ApplianceDashboard Component (Carbon v11)', () => {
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

  const findMenuItem = (label: RegExp) => {
    const items = Array.from(document.querySelectorAll('[role="menuitem"]'));
    const el = items.find((item) => label.test(item.textContent || '')) as HTMLElement | undefined;
    if (!el) throw new Error(`Menu item matching ${label} not found`);
    return el;
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders appliance tiles with calm Sentence-case status Tags and actor attribution', () => {
    renderDashboard();

    expect(screen.getByText('Kitchen Dishwasher')).toBeInTheDocument();
    expect(screen.getByText('Main Washing Machine')).toBeInTheDocument();
    expect(screen.getByText('Dirty')).toBeInTheDocument();
    expect(screen.getByText('Ready to empty')).toBeInTheDocument();
    expect(screen.getByText('Updated by Sam')).toBeInTheDocument();
    expect(screen.getByText('Updated by Alex')).toBeInTheDocument();
  });

  it('renders empty state Tile with Add Appliance CTA when zero appliances exist', () => {
    renderDashboard([]);
    expect(screen.getByText('No appliances tracked yet')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /add appliance/i }).length).toBeGreaterThanOrEqual(2);
  });

  it('renders loading skeletons while fetching', () => {
    vi.mocked(api.listAppliances).mockImplementation(() => new Promise(() => {}));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <ApplianceDashboard />
        </ToastProvider>
      </QueryClientProvider>
    );
    expect(screen.getByLabelText('Loading appliances')).toBeInTheDocument();
  });

  it('renders error InlineNotification with Retry button when fetch fails', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listAppliances)
      .mockRejectedValueOnce(new Error('Network offline'))
      .mockResolvedValueOnce(mockAppliances);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <ApplianceDashboard />
        </ToastProvider>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Failed to load appliances/i)).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /retry/i }));
    await waitFor(() => {
      expect(screen.getByText('Kitchen Dishwasher')).toBeInTheDocument();
    });
  });

  it('triggers 1-tap state transition when action button is clicked', async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateApplianceState).mockResolvedValueOnce({
      ...mockAppliances[0],
      current_state: 'running',
    });

    renderDashboard();

    await user.click(screen.getByRole('button', { name: /start cycle/i }));
    expect(api.updateApplianceState).toHaveBeenCalledWith('app-1', 'running', {
      timerDurationMinutes: undefined,
    });
  });

  it('opens passive Activity History modal from OverflowMenu', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getApplianceHistory).mockResolvedValueOnce(mockLogs);

    renderDashboard();

    await user.click(screen.getByRole('button', { name: /Actions for Kitchen Dishwasher/i }));
    fireEvent.click(findMenuItem(/View history/i));

    expect(api.getApplianceHistory).toHaveBeenCalledWith('app-1');
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(screen.getByText(/empty → dirty/i)).toBeInTheDocument();
    });

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('opens Add Appliance modal and creates custom appliance', async () => {
    const user = userEvent.setup();
    vi.mocked(api.createAppliance).mockResolvedValueOnce({
      ...mockAppliances[0],
      id: 'app-3',
      name: 'Balcony Dryer',
    });

    renderDashboard();

    await user.click(screen.getByRole('button', { name: /add appliance/i }));
    const nameInput = screen.getByLabelText(/appliance name/i);
    await user.type(nameInput, 'Balcony Dryer');
    await user.click(screen.getByRole('button', { name: /save appliance/i }));

    expect(api.createAppliance).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Balcony Dryer',
      })
    );
  });

  it('opens Edit Appliance modal from OverflowMenu and updates appliance', async () => {
    const user = userEvent.setup();
    vi.mocked(api.updateAppliance).mockResolvedValueOnce({
      ...mockAppliances[0],
      name: 'Modern Kitchen Dishwasher',
    });

    renderDashboard();

    await user.click(screen.getByRole('button', { name: /Actions for Kitchen Dishwasher/i }));
    fireEvent.click(findMenuItem(/Edit appliance/i));

    const nameInput = screen.getByLabelText(/appliance name/i);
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

  it('confirms Abort / Reset cycle via lifted danger Modal for mid-cycle appliance', async () => {
    const user = userEvent.setup();
    vi.mocked(api.resetAppliance).mockResolvedValueOnce(mockAppliances[1]);

    renderDashboard();

    await user.click(screen.getByRole('button', { name: /Actions for Main Washing Machine/i }));
    fireEvent.click(findMenuItem(/Abort \/ Reset cycle/i));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(api.resetAppliance).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Abort & Reset/i }));
    expect(api.resetAppliance).toHaveBeenCalledWith('app-2');
  });

  it('confirms Delete appliance via lifted danger Modal', async () => {
    const user = userEvent.setup();
    vi.mocked(api.deleteAppliance).mockResolvedValueOnce(undefined);

    renderDashboard();

    await user.click(screen.getByRole('button', { name: /Actions for Kitchen Dishwasher/i }));
    fireEvent.click(findMenuItem(/Delete appliance/i));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(api.deleteAppliance).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Delete appliance/i }));
    expect(api.deleteAppliance).toHaveBeenCalledWith('app-1');
  });

  it('shows "Former Member" for deleted actors on manual/reset/config_reset logs and "System" otherwise', async () => {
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

    await user.click(screen.getByRole('button', { name: /Actions for Kitchen Dishwasher/i }));
    fireEvent.click(findMenuItem(/View history/i));

    await waitFor(() => {
      expect(screen.getAllByText('Former Member')).toHaveLength(3);
      expect(screen.getAllByText('System')).toHaveLength(1);
    });
  });
});
