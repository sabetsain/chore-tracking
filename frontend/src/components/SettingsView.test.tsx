import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SettingsView } from './SettingsView';
import { ThemeProvider } from '../context/ThemeContext';
import { AudioProvider } from '../context/AudioContext';
import { ToastProvider } from './ui/Toast';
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

describe('SettingsView Component (Carbon v11)', () => {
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
    document.documentElement.classList.remove('cds--g10', 'cds--g100', 'dark');
  });

  it('renders household info, CodeSnippet invite code, and lets admin regenerate via danger Modal', async () => {
    const user = userEvent.setup();
    mockOnRegenerateCode.mockResolvedValueOnce('NEW789');

    renderSettings();

    expect(screen.getByText('Sunset Villa')).toBeInTheDocument();
    expect(screen.getByText('America/New_York')).toBeInTheDocument();
    expect(screen.getByText('ABC123')).toBeInTheDocument();

    // CodeSnippet inline button is wrapped in Layer inside Tile
    expect(screen.getByText('ABC123').closest('.cds--snippet--inline')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /regenerate code/i }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/regenerate invite code/i);

    await user.click(screen.getByRole('button', { name: /^regenerate$/i }));
    await waitFor(() => {
      expect(mockOnRegenerateCode).toHaveBeenCalledTimes(1);
    });
  });

  it('hides regenerate code and remove member buttons for regular member', () => {
    renderSettings({ member: regularMember });

    expect(screen.queryByRole('button', { name: /regenerate code/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /remove alex/i })).not.toBeInTheDocument();
  });

  it('lists household members with role tags and lets admin remove another member via danger Modal while disabling self/last-admin', async () => {
    const user = userEvent.setup();
    vi.mocked(api.deleteMember).mockResolvedValueOnce(undefined);

    renderSettings({ member: adminMember }, [adminMember, regularMember]);

    expect(screen.getByText('Household Members (2)')).toBeInTheDocument();
    expect(screen.getAllByText('Admin').length).toBeGreaterThanOrEqual(1);

    const removeSelfBtn = screen.getByRole('button', { name: /remove alex/i });
    expect(removeSelfBtn).toBeDisabled();

    const removeSamBtn = screen.getByRole('button', { name: /remove sam/i });
    expect(removeSamBtn).not.toBeDisabled();

    await user.click(removeSamBtn);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent(/remove household member/i);
    expect(dialog).toHaveTextContent('Sam');

    await user.click(screen.getByRole('button', { name: /^remove member$/i }));
    await waitFor(() => {
      expect(api.deleteMember).toHaveBeenCalledWith('m-2');
    });
  });

  it('toggles Away Mode using Carbon Toggle', async () => {
    const user = userEvent.setup();
    mockOnToggleAway.mockResolvedValueOnce(undefined);

    renderSettings({ member: adminMember });

    const awayToggle = screen.getByRole('switch', { name: /away mode/i });
    expect(awayToggle).not.toBeChecked();

    await user.click(awayToggle);
    expect(mockOnToggleAway).toHaveBeenCalledWith('away');
  });

  it('toggles Dark Mode using Carbon Toggle', async () => {
    const user = userEvent.setup();
    renderSettings();

    const themeToggle = screen.getByRole('switch', { name: /dark mode/i });
    await user.click(themeToggle);

    expect(document.documentElement.classList.contains('cds--g100')).toBe(true);
  });

  it('toggles unified audioService when Audio & Haptics Carbon Toggle is clicked', async () => {
    const user = userEvent.setup();
    const toggleSpy = vi.spyOn(audioService, 'toggle');

    renderSettings();

    const audioToggle = screen.getByRole('switch', { name: /audio & haptics/i });
    expect(audioToggle).not.toBeChecked();

    await user.click(audioToggle);

    expect(toggleSpy).toHaveBeenCalledTimes(1);
    expect(audioService.isEnabled()).toBe(true);
  });

  it('renders Countertop Kiosk Mode Carbon Toggle', () => {
    renderSettings();
    expect(screen.getByRole('switch', { name: /countertop kiosk mode/i })).toBeInTheDocument();
  });

  it('renders Push Notifications Carbon Toggle and toggles ON/OFF', async () => {
    const user = userEvent.setup();
    const mockOnTogglePush = vi.fn().mockResolvedValue(true);

    const { rerender, qc } = renderSettings({
      pushEnabled: false,
      pushSupported: true,
      onTogglePush: mockOnTogglePush,
    });

    const pushToggle = screen.getByRole('switch', { name: /push notifications/i });
    expect(pushToggle).not.toBeChecked();

    await user.click(pushToggle);
    expect(mockOnTogglePush).toHaveBeenCalledTimes(1);

    rerender(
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
                pushEnabled={true}
                pushSupported={true}
                onTogglePush={mockOnTogglePush}
              />
            </QueryClientProvider>
          </ToastProvider>
        </AudioProvider>
      </ThemeProvider>
    );

    expect(screen.getByRole('switch', { name: /push notifications/i })).toBeChecked();
  });

  it('shows unsupported message when push notifications are not supported', () => {
    renderSettings({ pushSupported: false });
    expect(screen.getByText(/not supported in this browser/i)).toBeInTheDocument();
  });

  it('renders pushError alert in Push Notifications section', () => {
    renderSettings({
      pushSupported: true,
      pushEnabled: false,
      pushError: 'Permission denied by browser',
    });

    expect(screen.getByRole('alert')).toHaveTextContent('Permission denied by browser');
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

  it('calls onLogout when Log Out button is clicked', async () => {
    const user = userEvent.setup();
    renderSettings();

    await user.click(screen.getByRole('button', { name: /log out/i }));
    expect(mockOnLogout).toHaveBeenCalled();
  });
});
