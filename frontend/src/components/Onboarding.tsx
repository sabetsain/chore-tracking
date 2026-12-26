import { useState } from 'react';
import { Home, Sparkles, ArrowRight, Sun, Moon } from 'lucide-react';
import { PaperCard } from './stationery/PaperCard';
import { Button, ErrorBanner, FormField } from './ui';
import { useTheme } from '../context/ThemeContext';

type Tab = 'join' | 'create' | 'login';

interface OnboardingProps {
  onLogin: (data: { nickname: string; pin?: string; invite_code?: string }) => Promise<void>;
  onJoin: (data: { invite_code: string; nickname: string; pin?: string }) => Promise<void>;
  onCreate: (data: { name: string; timezone?: string; nickname: string; pin?: string }) => Promise<void>;
}

export function Onboarding({ onLogin, onJoin, onCreate }: OnboardingProps) {
  const [tab, setTab] = useState<Tab>('join');
  const { isDark, toggleTheme } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const [inviteCode, setInviteCode] = useState('');
  const [householdName, setHouseholdName] = useState('');
  const [nickname, setNickname] = useState('');
  const [pin, setPin] = useState('');
  const [timezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  );

  const handleTabChange = (nextTab: Tab) => {
    setTab(nextTab);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (tab === 'join') {
        if (!inviteCode || !nickname) {
          throw new Error('Please provide both invite code and your nickname');
        }
        await onJoin({
          invite_code: inviteCode.trim().toUpperCase(),
          nickname: nickname.trim(),
          pin: pin.trim() || undefined,
        });
      } else if (tab === 'create') {
        if (!householdName || !nickname) {
          throw new Error('Please provide both household name and your nickname');
        }
        await onCreate({
          name: householdName.trim(),
          nickname: nickname.trim(),
          pin: pin.trim() || undefined,
          timezone,
        });
      } else if (tab === 'login') {
        if (!nickname) {
          throw new Error('Please provide your nickname');
        }
        await onLogin({
          nickname: nickname.trim(),
          pin: pin.trim() || undefined,
          invite_code: inviteCode.trim().toUpperCase() || undefined,
        });
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An error occurred during authentication');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas-bg text-ink-primary flex flex-col justify-center items-center px-4 sm:px-6 py-8 transition-colors duration-200">
      {/* Top Toolbar: Theme Toggle */}
      <div className="max-w-md w-full flex items-center justify-end mb-4">
        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex items-center gap-2 px-3 py-1.5 bg-canvas-card hover:bg-stone-100 dark:hover:bg-stone-800 border border-border-stone rounded-lg text-xs font-sans font-semibold text-ink-primary shadow-paper-sm transition-all active:scale-95"
          title="Toggle Theme"
          aria-label="Toggle Theme"
        >
          {isDark ? (
            <>
              <Sun className="w-4 h-4 text-accent-slate" />
              <span>Light Mode</span>
            </>
          ) : (
            <>
              <Moon className="w-4 h-4 text-accent-slate" />
              <span>Dark Mode</span>
            </>
          )}
        </button>
      </div>

      {/* Warm Minimalist Container */}
      <div className="max-w-md w-full space-y-6">
        <div className="text-center select-none">
          <div className="w-14 h-14 rounded-2xl bg-accent-slate text-white flex items-center justify-center mx-auto mb-3 shadow-paper-sm">
            <Home className="w-7 h-7" />
          </div>
          <h1 className="text-3xl font-sans font-bold tracking-tight text-ink-primary">
            Household Coordination
          </h1>
          <p className="text-sm font-sans text-ink-secondary mt-1">
            Calm, equitable chores &amp; shared appliance status for your home.
          </p>
        </div>

        <PaperCard
          variant="card"
          className="p-6 shadow-paper-md border border-border-stone rounded-2xl"
        >
          {/* Tab Selector */}
          <div
            role="tablist"
            aria-label="Onboarding Options"
            className="flex p-1 bg-stone-100 dark:bg-stone-900/60 rounded-xl mb-6 text-xs font-sans font-bold border border-border-stone"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'join'}
              onClick={() => handleTabChange('join')}
              className={`flex-1 py-2 text-sm rounded-lg transition-all ${
                tab === 'join'
                  ? 'bg-canvas-card text-ink-primary shadow-paper-sm'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Join House
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'create'}
              onClick={() => handleTabChange('create')}
              className={`flex-1 py-2 text-sm rounded-lg transition-all ${
                tab === 'create'
                  ? 'bg-canvas-card text-ink-primary shadow-paper-sm'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Create House
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'login'}
              onClick={() => handleTabChange('login')}
              className={`flex-1 py-2 text-sm rounded-lg transition-all ${
                tab === 'login'
                  ? 'bg-canvas-card text-ink-primary shadow-paper-sm'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Log In
            </button>
          </div>

          <ErrorBanner message={error} className="mb-4" />

          <form onSubmit={handleSubmit} className="space-y-4">
            {tab === 'create' && (
              <FormField id="onboarding-household-name" label="Household Name" required>
                <input
                  type="text"
                  required
                  placeholder="House or apartment name (e.g. Maple Grove)"
                  value={householdName}
                  onChange={(e) => setHouseholdName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-canvas-bg dark:bg-[#141312] border border-border-stone rounded-lg text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent-slate transition font-sans"
                />
              </FormField>
            )}

            {(tab === 'join' || tab === 'login') && (
              <FormField
                id="onboarding-invite-code"
                label={tab === 'login' ? 'Invite Code (optional)' : 'Invite Code'}
                required={tab === 'join'}
              >
                <input
                  type="text"
                  required={tab === 'join'}
                  maxLength={6}
                  placeholder="6-letter code (e.g. ABC123)"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  className="w-full px-3.5 py-2.5 bg-canvas-bg dark:bg-[#141312] border border-border-stone rounded-lg text-sm font-mono tracking-wider uppercase text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent-slate transition"
                />
              </FormField>
            )}

            <FormField id="onboarding-nickname" label="Your Nickname" required>
              <input
                type="text"
                required
                placeholder="Your nickname (e.g. Alex, Sam)"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-canvas-bg dark:bg-[#141312] border border-border-stone rounded-lg text-sm text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent-slate transition font-sans"
              />
            </FormField>

            <FormField id="onboarding-pin" label="4-Digit PIN (optional)">
              <input
                type="password"
                maxLength={4}
                pattern="[0-9]*"
                placeholder="4-digit PIN (optional)"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-canvas-bg dark:bg-[#141312] border border-border-stone rounded-lg text-sm font-mono text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent-slate transition"
              />
            </FormField>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={loading}
              className="mt-2"
            >
              {loading ? (
                'Loading...'
              ) : tab === 'join' ? (
                <span className="inline-flex items-center gap-2">
                  <span>Join Household</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              ) : tab === 'create' ? (
                <span className="inline-flex items-center gap-2">
                  <span>Create Household</span>
                  <Sparkles className="w-4 h-4" />
                </span>
              ) : (
                <span className="inline-flex items-center gap-2">
                  <span>Log In to Household</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              )}
            </Button>
          </form>
        </PaperCard>
      </div>
    </div>
  );
}
