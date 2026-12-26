import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SettingsView } from './SettingsView';
import { ThemeProvider } from '../context/ThemeContext';
import { AudioProvider } from '../context/AudioContext';
import { ToastProvider } from './ui';
import { audioService } from '../utils/audioService';
import { api } from '../api/client';
import { Household, Member } from '../types';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      listMembers: vi.fn(),
      deleteMember: vi.fn(),
    },
  };
});

describe('SettingsView Component', () => {
  const adminMember: Member = {
    id: 'm-1',
    household_id: 'h-1',
    nickname: 'Alex',
    role: 'admin',
    status: 'active',
    created_at: new Date().toISOString(),
  };

  const regularMember: Member = {
    id: 'm-2',
    household_id: 'h-1',
    nickname: 'Sam',
    role: 'member',
    status: 'active',
    created_at: new Date().toISOString(),
  };

  const mockHousehold: Household = {
    id: 'h-1',
    name: 'Sunset Villa',
    invite_code: 'ABC123',
    timezone: 'America/New_York',
    chore_rotation_active: false,
    created_at: new Date().toISOString(),
  };

  const mockOnRegenerateCode = vi.fn();
  const mockOnLogout = vi.fn();
  const mockOnToggleAway = vi.fn();

  const renderSettings = (
    props: Partial<React.ComponentProps<typeof SettingsView>> = {},
    members: Member[] = [adminMember, regularMember]
  ) => {
    vi.mocked(api.listMembers).mockResolvedValue(members);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(['members'], members);
    return {
      qc,
      ...render(
        <ThemeProvider>
          <AudioProvider>
            <ToastProvider>
              <QueryClientProvider client={qc}>
                <SettingsView
                  household={mockHousehold}
                  member={adminMember}
                  onRegenerateCode={mockOnRegenerateCode}
                  onLogout={mockOnLogout}
                  onToggleAway={mockOnToggleAway}
                  {...props}
                />
              </QueryClientProvider>
            </ToastProvider>
          </AudioProvider>
        </ThemeProvider>
      ),
    };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    audioService.setEnabled(false);
  });

  it('renders settings details and allows admin to regenerate code via ConfirmDialog', async () => {
    const user = userEvent.setup();
    mockOnRegenerateCode.mockResolvedValueOnce('NEW789');

    renderSettings();

    expect(screen.getByText('Sunset Villa')).toBeInTheDocument();
    expect(screen.getByText('America/New_York')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /regenerate code/i }));
    expect(screen.getByRole('dialog', { name: /regenerate invite code/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^regenerate$/i }));
    expect(mockOnRegenerateCode).toHaveBeenCalled();
  });

  it('hides regenerate code and remove member buttons for regular member', () => {
    renderSettings({ member: regularMember });

    expect(screen.queryByRole('button', { name: /regenerate code/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /remove alex/i })).not.toBeInTheDocument();
  });

  it('lists household members and lets admin remove another member while disabling self/last-admin', async () => {
    const user = userEvent.setup();
    vi.mocked(api.deleteMember).mockResolvedValueOnce(undefined);

    renderSettings({ member: adminMember }, [adminMember, regularMember]);

    expect(screen.getByText('Household Members (2)')).toBeInTheDocument();

    const removeSelfBtn = screen.getByRole('button', { name: /remove alex/i });
    expect(removeSelfBtn).toBeDisabled();

    const removeSamBtn = screen.getByRole('button', { name: /remove sam/i });
    expect(removeSamBtn).not.toBeDisabled();

    await user.click(removeSamBtn);
    expect(screen.getByRole('dialog', { name: /remove household member/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^remove member$/i }));
    await waitFor(() => {
      expect(api.deleteMember).toHaveBeenCalledWith('m-2');
    });
  });

  it('calls onLogout when Log Out button is clicked', async () => {
    const user = userEvent.setup();
    renderSettings();

    await user.click(screen.getByRole('button', { name: /log out/i }));
    expect(mockOnLogout).toHaveBeenCalled();
  });

  it('renders push notification section and allows toggling push notifications ON', async () => {
    const user = userEvent.setup();
    const mockOnSubscribe = vi.fn().mockResolvedValue(true);

    renderSettings({
      pushEnabled: false,
      pushSupported: true,
      onTogglePush: mockOnSubscribe,
    });

    expect(screen.getByRole('heading', { name: /push notifications/i })).toBeInTheDocument();
    expect(screen.getByText('Push Notifications Disabled')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /enable push/i }));
    expect(mockOnSubscribe).toHaveBeenCalled();
  });

  it('allows disabling push notifications when already enabled', async () => {
    const user = userEvent.setup();
    const mockOnTogglePush = vi.fn().mockResolvedValue(true);

    renderSettings({
      pushEnabled: true,
      pushSupported: true,
      onTogglePush: mockOnTogglePush,
    });

    expect(screen.getByText(/Active - Receiving Alerts/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /disable push/i }));
    expect(mockOnTogglePush).toHaveBeenCalled();
  });

  it('shows unsupported message when push notifications are not supported', () => {
    renderSettings({ pushSupported: false });
    expect(screen.getByText(/Not supported in this browser/i)).toBeInTheDocument();
  });

  it('shares invite code using navigator.share when supported', async () => {
    const user = userEvent.setup();
    const shareMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', {
      writable: true,
      configurable: true,
      value: shareMock,
    });

    renderSettings();

    await user.click(screen.getByRole('button', { name: /share invite code/i }));

    expect(shareMock).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringContaining('Sunset Villa'),
        text: expect.stringContaining('ABC123'),
      })
    );
  });

  it('renders Countertop Fridge Kiosk Mode section', () => {
    renderSettings();
    expect(screen.getByText('Countertop Fridge Kiosk Mode')).toBeInTheDocument();
  });

  it('toggles unified audioService when sound setting is clicked', async () => {
    const user = userEvent.setup();
    const toggleSpy = vi.spyOn(audioService, 'toggle');

    renderSettings();

    const soundBtn = screen.getByRole('button', { name: /toggle sound effects/i });
    await user.click(soundBtn);

    expect(toggleSpy).toHaveBeenCalledTimes(1);
    expect(audioService.isEnabled()).toBe(true);
  });

  it('updates displayed invite code when household prop changes (no stale state)', () => {
    const { rerender, qc } = renderSettings();

    expect(screen.getByText('ABC123')).toBeInTheDocument();

    rerender(
      <ThemeProvider>
        <AudioProvider>
          <ToastProvider>
            <QueryClientProvider client={qc}>
              <SettingsView
                household={{ ...mockHousehold, invite_code: 'XYZ999' }}
                member={adminMember}
                onRegenerateCode={mockOnRegenerateCode}
                onLogout={mockOnLogout}
                onToggleAway={mockOnToggleAway}
              />
            </QueryClientProvider>
          </ToastProvider>
        </AudioProvider>
      </ThemeProvider>
    );

    expect(screen.getByText('XYZ999')).toBeInTheDocument();
    expect(screen.queryByText('ABC123')).not.toBeInTheDocument();
  });

  it('renders pushError alert in Push Notifications section', () => {
    renderSettings({
      pushSupported: true,
      pushEnabled: false,
      pushError: 'Permission denied by browser',
    });

    expect(screen.getByRole('alert')).toHaveTextContent('Permission denied by browser');
  });
});
