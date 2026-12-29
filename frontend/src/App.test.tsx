import { StrictMode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { App } from './App';
import { api, ApiError, getStoredToken } from './api/client';
import * as pushUtils from './utils/pushNotifications';

vi.mock('./api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api/client')>();
  return {
    ...actual,
    api: {
      getAppMeta: vi.fn(),
      subscribePush: vi.fn(),
      getMe: vi.fn(),
      listMembers: vi.fn(),
      createWsTicket: vi.fn(() => new Promise(() => {})),
      login: vi.fn(),
      logout: vi.fn(),
      joinHousehold: vi.fn(),
      createHousehold: vi.fn(),
      updateMyStatus: vi.fn(),
      regenerateInviteCode: vi.fn(),
      listAppliances: vi.fn(),
      createAppliance: vi.fn(),
      updateApplianceState: vi.fn(),
      getApplianceHistory: vi.fn(),
      listAssignments: vi.fn(),
      listUpForGrabs: vi.fn(),
      claimChore: vi.fn(),
      completeChore: vi.fn(),
      logChoreDuty: vi.fn(),
      swapChores: vi.fn(),
      listChores: vi.fn(),
    },
  };
});

describe('App Integration', () => {
  const mockHousehold = {
    id: 'h-100',
    name: 'Pine Creek House',
    invite_code: 'PCK123',
    timezone: 'UTC',
    chore_rotation_active: false,
    created_at: new Date().toISOString(),
  };

  const mockMember = {
    id: 'm-100',
    household_id: 'h-100',
    nickname: 'Robin',
    role: 'admin' as const,
    status: 'active' as const,
    created_at: new Date().toISOString(),
  };

  const zeroChoreMember = {
    id: 'm-200',
    household_id: 'h-100',
    nickname: 'Casey',
    role: 'member' as const,
    status: 'active' as const,
    created_at: new Date().toISOString(),
  };

  const mockAppliances = [
    {
      id: 'app-1',
      household_id: 'h-100',
      name: 'Kitchen Dishwasher',
      type: 'dishwasher' as const,
      current_state: 'empty' as const,
      state_step_1: 'dirty',
      state_step_2: 'running',
      state_step_3: 'needs_attention',
      timer_enabled: true,
      state_updated_at: new Date().toISOString(),
      updated_by_member: mockMember,
    },
  ];

  const mockAssignments = [
    {
      id: 'asg-1',
      chore_id: 'ch-1',
      member_id: 'm-100',
      week_start_date: '2026-08-24',
      status: 'pending' as const,
      chore: {
        id: 'ch-1',
        household_id: 'h-100',
        title: 'Clean Kitchen Counters',
        effort_weight: 1,
        completion_type: 'single_weekly' as const,
        is_active: true,
        created_at: new Date().toISOString(),
      },
      member: mockMember,
    },
  ];

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    vi.mocked(api.getAppMeta).mockResolvedValue({
      app_mode: 'production',
      git_ref: null,
      boot_id: 'boot-prod-1',
    });
    vi.mocked(api.subscribePush).mockResolvedValue({
      id: 'sub-1',
      endpoint: 'https://push.example/sub-1',
    });
  });

  it('renders onboarding when unauthenticated', async () => {
    vi.mocked(api.getMe).mockRejectedValueOnce(new ApiError(401, 'Unauthorized'));
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Household Coordination')).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: /join/i })).toBeInTheDocument();
    });
  });

  it('completes join -> reload persistence -> logout full user flow without localStorage token', async () => {
    vi.mocked(api.getMe).mockRejectedValueOnce(new ApiError(401, 'Unauthorized'));
    vi.mocked(api.joinHousehold).mockResolvedValueOnce({
      access_token: 'cookie-issued-token',
      token_type: 'bearer',
      member: mockMember,
      household: mockHousehold,
    });
    vi.mocked(api.listMembers).mockResolvedValue([mockMember]);
    vi.mocked(api.listAppliances).mockResolvedValue(mockAppliances);
    vi.mocked(api.listAssignments).mockResolvedValue(mockAssignments);
    vi.mocked(api.listUpForGrabs).mockResolvedValue([]);
    vi.mocked(api.logout).mockResolvedValueOnce(undefined);

    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const firstRender = render(<App />);

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /join house/i })).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/invite code/i), 'PCK123');
    await user.type(screen.getByLabelText(/your nickname/i), 'Robin');
    await user.click(screen.getByRole('button', { name: /join household/i }));

    await waitFor(() => {
      expect(screen.getByText('Pine Creek House')).toBeInTheDocument();
    });
    expect(getStoredToken()).toBeNull();

    // Simulate full browser reload: unmount and remount with empty localStorage; cookie session persists.
    firstRender.unmount();
    vi.mocked(api.getMe).mockResolvedValueOnce({
      ...mockMember,
      household: mockHousehold,
    });

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Pine Creek House')).toBeInTheDocument();
    });

    // Navigate to Settings and sign out
    await user.click(screen.getAllByRole('button', { name: /settings/i })[0]);
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /log out|sign out/i }).length).toBeGreaterThan(0);
    });
    await user.click(screen.getAllByRole('button', { name: /log out|sign out/i })[0]);

    await waitFor(() => {
      expect(api.logout).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Household Coordination')).toBeInTheDocument();
    });
  });

  it('renders main application, lists 0-chore member in reassign dropdown, and navigates tabs', async () => {
    vi.mocked(api.getMe).mockResolvedValueOnce({
      ...mockMember,
      household: mockHousehold,
    });
    vi.mocked(api.listMembers).mockResolvedValue([mockMember, zeroChoreMember]);
    vi.mocked(api.listAppliances).mockResolvedValue(mockAppliances);
    vi.mocked(api.listAssignments).mockResolvedValue(mockAssignments);
    vi.mocked(api.listUpForGrabs).mockResolvedValue([]);

    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Pine Creek House')).toBeInTheDocument();
      expect(screen.getByText('Kitchen Dishwasher')).toBeInTheDocument();
    });

    // Navigate to Chores via mobile/desktop navigation and verify 0-chore member Casey is selectable in Reassign modal
    await user.click(screen.getAllByRole('button', { name: /chores/i })[0]);
    await waitFor(() => {
      expect(screen.getByText('Clean Kitchen Counters')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: /actions for clean kitchen counters/i }));
    await user.click(await screen.findByText(/reassign…/i));
    const reassignDialog = await screen.findByRole('dialog', { name: /reassign chore/i });
    const reassignSelect = within(reassignDialog).getByRole('combobox');
    expect(reassignSelect).toBeInTheDocument();
    expect(within(reassignDialog).getByRole('option', { name: 'Casey' })).toBeInTheDocument();
    await user.click(within(reassignDialog).getByRole('button', { name: /cancel/i }));

    // Navigate to Settings
    await user.click(screen.getAllByRole('button', { name: /settings/i })[0]);
    await waitFor(() => {
      expect(screen.getByText('Household Info')).toBeInTheDocument();
    });
  });

  it('refreshes household after regenerating invite code', async () => {
    vi.mocked(api.getMe)
      .mockResolvedValueOnce({ ...mockMember, household: mockHousehold })
      .mockResolvedValueOnce({
        ...mockMember,
        household: { ...mockHousehold, invite_code: 'NEW789' },
      });
    vi.mocked(api.regenerateInviteCode).mockResolvedValueOnce({ invite_code: 'NEW789' });
    vi.mocked(api.listMembers).mockResolvedValue([mockMember]);
    vi.mocked(api.listAppliances).mockResolvedValue(mockAppliances);
    vi.mocked(api.listAssignments).mockResolvedValue(mockAssignments);
    vi.mocked(api.listUpForGrabs).mockResolvedValue([]);

    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Pine Creek House')).toBeInTheDocument();
    });

    await user.click(screen.getAllByRole('button', { name: /settings/i })[0]);
    await waitFor(() => {
      expect(screen.getAllByText('PCK123').length).toBeGreaterThanOrEqual(1);
    });

    await user.click(screen.getByRole('button', { name: /regenerate code/i }));
    await user.click(screen.getByRole('button', { name: /^regenerate$/i }));

    await waitFor(() => {
      expect(screen.getAllByText('NEW789').length).toBeGreaterThanOrEqual(1);
    });
    expect(api.getMe).toHaveBeenCalledTimes(2);
  });

  it('renders Test env badge in Onboarding and Header when getAppMeta returns test mode, and omits it in production', async () => {
    vi.mocked(api.getAppMeta).mockResolvedValue({
      app_mode: 'test',
      git_ref: 'feat/test-env@1a2b3c4',
      boot_id: 'boot-test-1',
    });
    vi.mocked(api.getMe).mockRejectedValueOnce(new ApiError(401, 'Unauthorized'));

    const first = render(<App />);

    await waitFor(() => {
      expect(screen.getByTitle('Test env (feat/test-env@1a2b3c4)')).toBeInTheDocument();
      expect(screen.getByText('Test env')).toBeInTheDocument();
    });
    first.unmount();

    vi.mocked(api.getMe).mockResolvedValueOnce({
      ...mockMember,
      household: mockHousehold,
    });
    vi.mocked(api.listMembers).mockResolvedValue([mockMember]);
    vi.mocked(api.listAppliances).mockResolvedValue(mockAppliances);
    vi.mocked(api.listAssignments).mockResolvedValue(mockAssignments);
    vi.mocked(api.listUpForGrabs).mockResolvedValue([]);

    const second = render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Pine Creek House')).toBeInTheDocument();
      expect(screen.getByTitle('Test env (feat/test-env@1a2b3c4)')).toBeInTheDocument();
      expect(screen.getByText('Test env')).toBeInTheDocument();
    });
    second.unmount();

    vi.mocked(api.getAppMeta).mockResolvedValue({
      app_mode: 'production',
      git_ref: null,
      boot_id: 'boot-prod-2',
    });
    vi.mocked(api.getMe).mockResolvedValueOnce({
      ...mockMember,
      household: mockHousehold,
    });
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Pine Creek House')).toBeInTheDocument();
    });
    expect(screen.queryByText('Test env')).not.toBeInTheDocument();
  });

  it('re-syncs active browser PushSubscription once per session in production mode and never in test mode', async () => {
    const fakeSub = {
      endpoint: 'https://push.example/rotated-endpoint',
      toJSON: () => ({
        endpoint: 'https://push.example/rotated-endpoint',
        keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
      }),
    } as unknown as PushSubscription;

    const getSubSpy = vi.spyOn(pushUtils, 'getPushSubscription').mockResolvedValue(fakeSub);

    try {
      // Production mode -> calls subscribePush once with active subscription
      vi.mocked(api.getAppMeta).mockResolvedValue({
        app_mode: 'production',
        git_ref: null,
        boot_id: 'boot-prod-push',
      });
      vi.mocked(api.getMe).mockResolvedValueOnce({
        ...mockMember,
        household: mockHousehold,
      });
      vi.mocked(api.listMembers).mockResolvedValue([mockMember]);
      vi.mocked(api.listAppliances).mockResolvedValue(mockAppliances);
      vi.mocked(api.listAssignments).mockResolvedValue(mockAssignments);
      vi.mocked(api.listUpForGrabs).mockResolvedValue([]);

      const prodRender = render(<App />);

      await waitFor(() => {
        expect(api.subscribePush).toHaveBeenCalledTimes(1);
      });
      expect(api.subscribePush).toHaveBeenCalledWith({
        endpoint: 'https://push.example/rotated-endpoint',
        keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
      });
      prodRender.unmount();

      // Test mode -> never calls subscribePush
      vi.clearAllMocks();
      getSubSpy.mockResolvedValue(fakeSub);
      vi.mocked(api.getAppMeta).mockResolvedValue({
        app_mode: 'test',
        git_ref: 'feat/test-env@1a2b3c4',
        boot_id: 'boot-test-push',
      });
      vi.mocked(api.getMe).mockResolvedValueOnce({
        ...mockMember,
        household: mockHousehold,
      });
      vi.mocked(api.listMembers).mockResolvedValue([mockMember]);
      vi.mocked(api.listAppliances).mockResolvedValue(mockAppliances);
      vi.mocked(api.listAssignments).mockResolvedValue(mockAssignments);
      vi.mocked(api.listUpForGrabs).mockResolvedValue([]);

      const testRender = render(<App />);
      await waitFor(() => {
        expect(screen.getByText('Test env')).toBeInTheDocument();
      });
      // Allow any microtasks to flush
      await new Promise((r) => setTimeout(r, 20));
      expect(api.subscribePush).not.toHaveBeenCalled();
      testRender.unmount();
    } finally {
      getSubSpy.mockRestore();
    }
  });

  it('re-syncs active browser PushSubscription strictly once under React.StrictMode with async getPushSubscription', async () => {
    const fakeSub = {
      endpoint: 'https://push.example/strict-mode-endpoint',
      toJSON: () => ({
        endpoint: 'https://push.example/strict-mode-endpoint',
        keys: { p256dh: 'p256dh-strict', auth: 'auth-strict' },
      }),
    } as unknown as PushSubscription;

    const getSubSpy = vi.spyOn(pushUtils, 'getPushSubscription').mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(fakeSub), 25)),
    );

    try {
      vi.mocked(api.getAppMeta).mockResolvedValue({
        app_mode: 'production',
        git_ref: null,
        boot_id: 'boot-prod-strict',
      });
      vi.mocked(api.getMe).mockResolvedValue({
        ...mockMember,
        household: mockHousehold,
      });
      vi.mocked(api.listMembers).mockResolvedValue([mockMember]);
      vi.mocked(api.listAppliances).mockResolvedValue(mockAppliances);
      vi.mocked(api.listAssignments).mockResolvedValue(mockAssignments);
      vi.mocked(api.listUpForGrabs).mockResolvedValue([]);

      const rendered = render(
        <StrictMode>
          <App />
        </StrictMode>,
      );

      await waitFor(() => {
        expect(api.subscribePush).toHaveBeenCalledTimes(1);
      });
      await new Promise((r) => setTimeout(r, 40));
      expect(api.subscribePush).toHaveBeenCalledTimes(1);
      expect(api.subscribePush).toHaveBeenCalledWith({
        endpoint: 'https://push.example/strict-mode-endpoint',
        keys: { p256dh: 'p256dh-strict', auth: 'auth-strict' },
      });
      rendered.unmount();
    } finally {
      getSubSpy.mockRestore();
    }
  });

  it('re-syncs active browser PushSubscription strictly once when member updates while getPushSubscription is pending', async () => {
    const fakeSub = {
      endpoint: 'https://push.example/inflight-member-endpoint',
      toJSON: () => ({
        endpoint: 'https://push.example/inflight-member-endpoint',
        keys: { p256dh: 'p256dh-inflight', auth: 'auth-inflight' },
      }),
    } as unknown as PushSubscription;

    let resolveSub!: (sub: PushSubscription | null) => void;
    const subPromise = new Promise<PushSubscription | null>((resolve) => {
      resolveSub = resolve;
    });
    const getSubSpy = vi.spyOn(pushUtils, 'getPushSubscription').mockReturnValueOnce(subPromise);

    try {
      vi.mocked(api.getAppMeta).mockResolvedValue({
        app_mode: 'production',
        git_ref: null,
        boot_id: 'boot-prod-inflight',
      });
      vi.mocked(api.getMe).mockResolvedValueOnce({
        ...mockMember,
        household: mockHousehold,
      });
      vi.mocked(api.listMembers).mockResolvedValue([mockMember]);
      vi.mocked(api.listAppliances).mockResolvedValue(mockAppliances);
      vi.mocked(api.listAssignments).mockResolvedValue(mockAssignments);
      vi.mocked(api.listUpForGrabs).mockResolvedValue([]);
      vi.mocked(api.updateMyStatus).mockResolvedValueOnce({
        ...mockMember,
        status: 'away',
      });

      const user = userEvent.setup({ pointerEventsCheck: 0 });
      const rendered = render(<App />);

      await waitFor(() => {
        expect(getSubSpy).toHaveBeenCalledTimes(1);
      });

      // Trigger member object-reference update via Away toggle while getPushSubscription is still pending
      await user.click(screen.getByRole('button', { name: /account and household/i }));
      await user.click(screen.getByRole('switch', { name: /away mode/i }));

      await waitFor(() => {
        expect(api.updateMyStatus).toHaveBeenCalledWith(expect.objectContaining({ status: 'away' }));
      });

      // Now resolve the pending getPushSubscription call
      resolveSub(fakeSub);

      await waitFor(() => {
        expect(api.subscribePush).toHaveBeenCalledTimes(1);
      });
      expect(api.subscribePush).toHaveBeenCalledWith({
        endpoint: 'https://push.example/inflight-member-endpoint',
        keys: { p256dh: 'p256dh-inflight', auth: 'auth-inflight' },
      });
      rendered.unmount();
    } finally {
      getSubSpy.mockRestore();
    }
  });
});
