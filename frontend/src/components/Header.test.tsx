import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Header } from './Header';
import { AudioProvider } from '../context/AudioContext';
import { ThemeProvider } from '../context/ThemeContext';
import { audioService } from '../utils/audioService';
import { Member, Household } from '../types';

describe('Header Component', () => {
  const mockHousehold: Household = {
    id: 'h-123',
    name: 'Sunset Villa',
    invite_code: 'ABC123',
    timezone: 'UTC',
    chore_rotation_active: false,
    created_at: new Date().toISOString(),
  };

  const mockActiveMember: Member = {
    id: 'm-1',
    household_id: 'h-123',
    nickname: 'Alex',
    role: 'admin',
    status: 'active',
    created_at: new Date().toISOString(),
  };

  const mockAwayMember: Member = {
    ...mockActiveMember,
    nickname: 'Sam',
    status: 'away',
  };

  const renderHeader = (props: React.ComponentProps<typeof Header>) =>
    render(
      <ThemeProvider>
        <AudioProvider>
          <Header {...props} />
        </AudioProvider>
      </ThemeProvider>
    );

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    audioService.setEnabled(false);
    document.documentElement.classList.remove('dark', 'cds--g10', 'cds--g100');
  });

  it('renders household name, desktop navigation links, and mobile bottom nav', () => {
    renderHeader({
      household: mockHousehold,
      member: mockActiveMember,
      activeTab: 'appliances',
      onTabChange: vi.fn(),
    });

    expect(screen.getByText('Sunset Villa')).toBeInTheDocument();

    const mobileNav = screen.getByRole('navigation', { name: 'Primary navigation' });
    expect(mobileNav).toBeInTheDocument();
    expect(within(mobileNav).getByRole('button', { name: /appliances/i })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(within(mobileNav).getByRole('button', { name: /chores/i })).not.toHaveAttribute(
      'aria-current'
    );
    expect(within(mobileNav).getByRole('button', { name: /settings/i })).not.toHaveAttribute(
      'aria-current'
    );

    const desktopNav = screen.getByRole('navigation', { name: 'Header navigation' });
    expect(within(desktopNav).getByRole('link', { name: /appliances/i })).toBeInTheDocument();
    expect(within(desktopNav).getByRole('link', { name: /chores/i })).toBeInTheDocument();
    expect(within(desktopNav).getByRole('link', { name: /settings/i })).toBeInTheDocument();
  });

  it('calls onTabChange from both desktop HeaderNavigation and mobile bottom nav', async () => {
    const user = userEvent.setup();
    const onTabChange = vi.fn();
    renderHeader({
      household: mockHousehold,
      member: mockActiveMember,
      activeTab: 'appliances',
      onTabChange,
    });

    const desktopNav = screen.getByRole('navigation', { name: 'Header navigation' });
    await user.click(within(desktopNav).getByRole('link', { name: /chores/i }));
    expect(onTabChange).toHaveBeenCalledWith('chores');

    const mobileNav = screen.getByRole('navigation', { name: 'Primary navigation' });
    await user.click(within(mobileNav).getByRole('button', { name: /settings/i }));
    expect(onTabChange).toHaveBeenCalledWith('settings');
  });

  it('toggles theme from HeaderGlobalBar', async () => {
    const user = userEvent.setup();
    renderHeader({
      household: mockHousehold,
      member: mockActiveMember,
      activeTab: 'appliances',
      onTabChange: vi.fn(),
    });

    const themeBtn = screen.getByRole('button', { name: /switch to dark mode/i });
    const header = screen.getByRole('banner');
    expect(header).toHaveClass('cds--g100');
    expect(screen.getByLabelText('Account and household menu')).toHaveClass('cds--g10');

    await user.click(themeBtn);
    expect(document.documentElement.classList.contains('cds--g100')).toBe(true);
    expect(header).toHaveClass('cds--g100');
    expect(screen.getByLabelText('Account and household menu')).toHaveClass('cds--g100');
    expect(screen.getByRole('button', { name: /switch to light mode/i })).toBeInTheDocument();
  });

  it('renders audio mute toggle button and toggles audioService on click', async () => {
    const user = userEvent.setup();
    audioService.setEnabled(true);

    renderHeader({
      household: mockHousehold,
      member: mockActiveMember,
      activeTab: 'appliances',
      onTabChange: vi.fn(),
    });

    const muteBtn = screen.getByRole('button', { name: /^mute audio feedback$/i });
    expect(muteBtn).toBeInTheDocument();

    await user.click(muteBtn);

    expect(audioService.isEnabled()).toBe(false);
    expect(screen.getByRole('button', { name: /unmute audio feedback/i })).toBeInTheDocument();
  });

  it('opens Account HeaderPanel showing nickname, tags, kiosk indicator, invite code, away toggle, and sign out', async () => {
    const user = userEvent.setup();
    const onToggleAway = vi.fn().mockResolvedValue(undefined);
    const onLogout = vi.fn();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
      writable: true,
    });

    renderHeader({
      household: mockHousehold,
      member: mockAwayMember,
      activeTab: 'chores',
      onTabChange: vi.fn(),
      onToggleAway,
      onLogout,
      kioskActive: true,
    });

    const accountBtn = screen.getByRole('button', { name: /account and household/i });
    expect(accountBtn).toHaveAttribute('aria-expanded', 'false');

    await user.click(accountBtn);
    expect(accountBtn).toHaveAttribute('aria-expanded', 'true');

    const panel = screen.getByLabelText('Account and household menu');
    expect(within(panel).getByText('Sam')).toBeInTheDocument();
    expect(within(panel).getByTitle('Admin')).toBeInTheDocument();
    expect(within(panel).getByTitle('Away')).toBeInTheDocument();
    expect(within(panel).getByTitle('Kiosk active')).toBeInTheDocument();

    const codeBtn = within(panel).getByRole('button', { name: /copy invite code|ABC123/i });
    await user.click(codeBtn);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith('ABC123');
    });

    const awayToggle = within(panel).getByRole('switch', { name: /away mode/i });
    expect(awayToggle).toBeChecked();
    await user.click(awayToggle);
    expect(onToggleAway).toHaveBeenCalledWith('active');

    await user.click(within(panel).getByRole('button', { name: /sign out/i }));
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it('dismisses Account HeaderPanel on Escape key and click outside', async () => {
    const user = userEvent.setup();
    renderHeader({
      household: mockHousehold,
      member: mockActiveMember,
      activeTab: 'appliances',
      onTabChange: vi.fn(),
    });

    const accountBtn = screen.getByRole('button', { name: /account and household/i });

    // Dismiss via Escape
    await user.click(accountBtn);
    expect(accountBtn).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(accountBtn).toHaveAttribute('aria-expanded', 'false');

    // Dismiss via click outside
    await user.click(accountBtn);
    expect(accountBtn).toHaveAttribute('aria-expanded', 'true');
    await user.click(document.body);
    expect(accountBtn).toHaveAttribute('aria-expanded', 'false');
  });

  it('renders Test env badge outside HeaderName with gitRef tooltip when appMode="test" without Tag title deprecation warning', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      renderHeader({
        household: mockHousehold,
        member: mockActiveMember,
        activeTab: 'appliances',
        onTabChange: vi.fn(),
        appMode: 'test',
        gitRef: 'feat/x@abc1234',
      });

      const badgeWrapper = screen.getByTitle('Test env (feat/x@abc1234)');
      expect(badgeWrapper.tagName).toBe('SPAN');
      expect(badgeWrapper).toHaveClass('chores-test-env-badge');
      expect(within(badgeWrapper).getByText('Test env')).toBeInTheDocument();

      const headerNameLink = screen.getByRole('link', { name: 'Sunset Villa' });
      expect(headerNameLink).not.toContainElement(badgeWrapper);

      expect(warnSpy).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it('falls back to "Test env" tooltip when appMode="test" and gitRef is null', () => {
    renderHeader({
      household: mockHousehold,
      member: mockActiveMember,
      activeTab: 'appliances',
      onTabChange: vi.fn(),
      appMode: 'test',
      gitRef: null,
    });

    const badgeWrappers = document.querySelectorAll('span.chores-test-env-badge');
    expect(badgeWrappers).toHaveLength(1);
    expect(badgeWrappers[0]).toHaveAttribute('title', 'Test env');
    expect(within(badgeWrappers[0] as HTMLElement).getByText('Test env')).toBeInTheDocument();
  });

  it('omits Test env badge when appMode="production" or omitted', () => {
    const { rerender } = renderHeader({
      household: mockHousehold,
      member: mockActiveMember,
      activeTab: 'appliances',
      onTabChange: vi.fn(),
      appMode: 'production',
      gitRef: 'main@123',
    });

    expect(screen.queryByText('Test env')).not.toBeInTheDocument();

    rerender(
      <ThemeProvider>
        <AudioProvider>
          <Header
            household={mockHousehold}
            member={mockActiveMember}
            activeTab="appliances"
            onTabChange={vi.fn()}
          />
        </AudioProvider>
      </ThemeProvider>
    );

    expect(screen.queryByText('Test env')).not.toBeInTheDocument();
  });
});
