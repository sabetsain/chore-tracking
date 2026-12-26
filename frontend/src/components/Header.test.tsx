import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Header } from './Header';
import { AudioProvider } from '../context/AudioContext';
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
      <AudioProvider>
        <Header {...props} />
      </AudioProvider>
    );

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    audioService.setEnabled(false);
  });

  it('renders household name, member nickname, and navigation tabs', () => {
    renderHeader({
      household: mockHousehold,
      member: mockActiveMember,
      activeTab: 'appliances',
      onTabChange: vi.fn(),
    });

    expect(screen.getByText('Sunset Villa')).toBeInTheDocument();
    expect(screen.getByText('Alex')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /appliances/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /chores/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /settings/i })).toBeInTheDocument();
    expect(screen.queryByText(/away/i)).not.toBeInTheDocument();
  });

  it('displays away indicator when member status is away', () => {
    renderHeader({
      household: mockHousehold,
      member: mockAwayMember,
      activeTab: 'chores',
      onTabChange: vi.fn(),
    });

    expect(screen.getByText('Sam')).toBeInTheDocument();
    expect(screen.getByText(/away/i)).toBeInTheDocument();
  });

  it('calls onTabChange when navigation tabs are clicked', async () => {
    const user = userEvent.setup();
    const onTabChange = vi.fn();
    renderHeader({
      household: mockHousehold,
      member: mockActiveMember,
      activeTab: 'appliances',
      onTabChange,
    });

    await user.click(screen.getByRole('tab', { name: /chores/i }));
    expect(onTabChange).toHaveBeenCalledWith('chores');

    await user.click(screen.getByRole('tab', { name: /settings/i }));
    expect(onTabChange).toHaveBeenCalledWith('settings');
  });

  it('copies invite code to clipboard when invite code button is clicked', async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
      writable: true,
    });

    renderHeader({
      household: mockHousehold,
      member: mockActiveMember,
      activeTab: 'appliances',
      onTabChange: vi.fn(),
    });

    const inviteBtn = screen.getByRole('button', { name: /ABC123|invite/i });
    await user.click(inviteBtn);

    expect(writeTextMock).toHaveBeenCalledWith('ABC123');
    await waitFor(() => {
      expect(screen.getByText(/copied/i)).toBeInTheDocument();
    });
  });

  it('renders audio mute toggle button and toggles unified audioService on click', async () => {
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

  it('does not render SpiralSpine component', () => {
    const { container } = renderHeader({
      household: mockHousehold,
      member: mockActiveMember,
      activeTab: 'appliances',
      onTabChange: vi.fn(),
    });

    expect(container.querySelector('[aria-label="Spiral binding"]')).toBeNull();
    expect(container.querySelector('svg[data-testid="spiral-loop"]')).toBeNull();
  });
});
