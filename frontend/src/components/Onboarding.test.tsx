import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Onboarding } from './Onboarding';
import { ThemeProvider } from '../context/ThemeContext';

describe('Onboarding Component', () => {
  const mockOnLogin = vi.fn();
  const mockOnJoin = vi.fn();
  const mockOnCreate = vi.fn();

  const renderOnboarding = (props?: Partial<React.ComponentProps<typeof Onboarding>>) =>
    render(
      <ThemeProvider>
        <Onboarding
          onLogin={mockOnLogin}
          onJoin={mockOnJoin}
          onCreate={mockOnCreate}
          {...props}
        />
      </ThemeProvider>
    );

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    document.documentElement.classList.remove('dark', 'cds--g10', 'cds--g100');
  });

  it('renders Join House tab by default with 6-character code placeholder and submits join form', async () => {
    const user = userEvent.setup();
    mockOnJoin.mockResolvedValueOnce(undefined);

    renderOnboarding();

    expect(screen.getByRole('tab', { name: /join house/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('6-character code (e.g. ABC123)')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(/6-letter/i)).not.toBeInTheDocument();

    await user.type(screen.getByPlaceholderText('6-character code (e.g. ABC123)'), 'abc123');
    await user.type(screen.getByLabelText(/your nickname/i), 'Jordan');
    await user.type(screen.getByLabelText(/4-digit pin/i), '1234');

    await user.click(screen.getByRole('button', { name: /join household/i }));

    expect(mockOnJoin).toHaveBeenCalledWith({
      invite_code: 'ABC123',
      nickname: 'Jordan',
      pin: '1234',
    });
  });

  it('switches to Create House tab and submits creation form', async () => {
    const user = userEvent.setup();
    mockOnCreate.mockResolvedValueOnce(undefined);

    renderOnboarding();

    await user.click(screen.getByRole('tab', { name: /create house/i }));

    await user.type(screen.getByLabelText(/household name/i), 'Maple Grove');
    await user.type(screen.getByLabelText(/your nickname/i), 'Morgan');
    await user.type(screen.getByLabelText(/4-digit pin/i), '5678');

    await user.click(screen.getByRole('button', { name: /create household/i }));

    expect(mockOnCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Maple Grove',
        nickname: 'Morgan',
        pin: '5678',
      })
    );
  });

  it('switches to Log In tab with Invite Code ALWAYS required and submits login form', async () => {
    const user = userEvent.setup();
    mockOnLogin.mockResolvedValueOnce(undefined);

    renderOnboarding();

    await user.click(screen.getByRole('tab', { name: /log in/i }));

    const inviteInput = screen.getByPlaceholderText('6-character code (e.g. ABC123)');
    expect(inviteInput).toBeRequired();
    expect(screen.queryByText(/invite code \(optional\)/i)).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(/your nickname/i), 'Jordan');
    await user.type(screen.getByLabelText(/4-digit pin/i), '1234');
    await user.type(inviteInput, 'ABC123');

    await user.click(screen.getByRole('button', { name: /log in to household/i }));

    expect(mockOnLogin).toHaveBeenCalledWith({
      nickname: 'Jordan',
      pin: '1234',
      invite_code: 'ABC123',
    });
  });

  it('toggles theme via icon-only ghost Button', async () => {
    const user = userEvent.setup();
    renderOnboarding();

    const themeBtn = screen.getByRole('button', { name: /toggle dark mode/i });
    await user.click(themeBtn);
    expect(document.documentElement.classList.contains('cds--g100')).toBe(true);
  });

  it('displays error message via Carbon InlineNotification when join fails', async () => {
    const user = userEvent.setup();
    mockOnJoin.mockRejectedValueOnce(new Error('Invalid invite code'));

    renderOnboarding();

    await user.type(screen.getByPlaceholderText('6-character code (e.g. ABC123)'), 'BAD123');
    await user.type(screen.getByLabelText(/your nickname/i), 'Jordan');
    await user.click(screen.getByRole('button', { name: /join household/i }));

    await waitFor(() => {
      expect(screen.getByText(/invalid invite code/i)).toBeInTheDocument();
    });
  });

  it('renders Test env badge wrapped in span title when appMode="test" (with and without gitRef)', () => {
    const { rerender } = renderOnboarding({
      appMode: 'test',
      gitRef: 'feat/x@abc1234',
    });

    const badgeWrapper = screen.getByTitle('Test env (feat/x@abc1234)');
    expect(badgeWrapper.tagName).toBe('SPAN');
    expect(badgeWrapper).toHaveClass('chores-test-env-badge');
    expect(within(badgeWrapper).getByText('Test env')).toBeInTheDocument();

    rerender(
      <ThemeProvider>
        <Onboarding
          onLogin={mockOnLogin}
          onJoin={mockOnJoin}
          onCreate={mockOnCreate}
          appMode="test"
          gitRef={null}
        />
      </ThemeProvider>
    );

    const fallbackWrappers = document.querySelectorAll('span.chores-test-env-badge');
    expect(fallbackWrappers).toHaveLength(1);
    expect(fallbackWrappers[0]).toHaveAttribute('title', 'Test env');
  });

  it('omits Test env badge when appMode="production" or omitted', () => {
    const { rerender } = renderOnboarding({
      appMode: 'production',
      gitRef: 'main@123',
    });
    expect(screen.queryByText('Test env')).not.toBeInTheDocument();

    rerender(
      <ThemeProvider>
        <Onboarding
          onLogin={mockOnLogin}
          onJoin={mockOnJoin}
          onCreate={mockOnCreate}
        />
      </ThemeProvider>
    );
    expect(screen.queryByText('Test env')).not.toBeInTheDocument();
  });
});
