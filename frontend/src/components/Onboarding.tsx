import { useState } from 'react';
import {
  Button,
  InlineNotification,
  Layer,
  PasswordInput,
  Tab,
  TabList,
  Tabs,
  Tag,
  TextInput,
  Tile,
} from '@carbon/react';
import { ArrowRight, Asleep, Flash, Home, Light } from '@carbon/icons-react';
import { useTheme } from '../context/ThemeContext';
import { AppMode } from '../types';
import '../styles/shell.scss';

type TabKey = 'join' | 'create' | 'login';

const TAB_KEYS: TabKey[] = ['join', 'create', 'login'];

interface OnboardingProps {
  onLogin: (data: { nickname: string; pin?: string; invite_code?: string }) => Promise<void>;
  onJoin: (data: { invite_code: string; nickname: string; pin?: string }) => Promise<void>;
  onCreate: (data: { name: string; timezone?: string; nickname: string; pin?: string }) => Promise<void>;
  appMode?: AppMode;
  gitRef?: string | null;
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return 'Something went wrong while signing in. Please try again.';
}

export function Onboarding({ onLogin, onJoin, onCreate, appMode, gitRef }: OnboardingProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const { isDark, toggleTheme } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [inviteCode, setInviteCode] = useState('');
  const [householdName, setHouseholdName] = useState('');
  const [nickname, setNickname] = useState('');
  const [pin, setPin] = useState('');
  const [timezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  );

  const tab: TabKey = TAB_KEYS[selectedIndex] ?? 'join';

  const handleTabChange = (data: { selectedIndex: number }) => {
    setSelectedIndex(data.selectedIndex);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (tab === 'join') {
        if (!inviteCode.trim() || !nickname.trim()) {
          throw new Error('Please provide both invite code and your nickname.');
        }
        await onJoin({
          invite_code: inviteCode.trim().toUpperCase(),
          nickname: nickname.trim(),
          pin: pin.trim() || undefined,
        });
      } else if (tab === 'create') {
        if (!householdName.trim() || !nickname.trim()) {
          throw new Error('Please provide both household name and your nickname.');
        }
        await onCreate({
          name: householdName.trim(),
          nickname: nickname.trim(),
          pin: pin.trim() || undefined,
          timezone,
        });
      } else {
        if (!inviteCode.trim() || !nickname.trim()) {
          throw new Error('Please provide both invite code and your nickname.');
        }
        await onLogin({
          nickname: nickname.trim(),
          pin: pin.trim() || undefined,
          invite_code: inviteCode.trim().toUpperCase(),
        });
      }
    } catch (err: unknown) {
      setError(formatErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="chores-onboarding">
      <div className="chores-onboarding__shell">
        <div className="chores-onboarding__toolbar">
          <Button
            hasIconOnly
            kind="ghost"
            size="lg"
            renderIcon={isDark ? Light : Asleep}
            iconDescription="Toggle dark mode"
            aria-label="Toggle dark mode"
            tooltipPosition="left"
            onClick={toggleTheme}
          />
        </div>

        <div className="chores-onboarding__hero">
          <div className="chores-onboarding__icon" aria-hidden="true">
            <Home size={24} />
          </div>
          {appMode === 'test' && (
            <span
              className="chores-test-env-badge"
              title={gitRef ? `Test env (${gitRef})` : 'Test env'}
            >
              <Tag type="magenta" size="sm">
                Test env
              </Tag>
            </span>
          )}
          <h1 className="chores-onboarding__title">Household Coordination</h1>
          <p className="chores-onboarding__subtitle">
            Calm, equitable chores &amp; shared appliance status for your home.
          </p>
        </div>

        <Tile className="chores-onboarding__tile">
          <div className="chores-onboarding__tabs">
            <Tabs selectedIndex={selectedIndex} onChange={handleTabChange}>
              <TabList contained aria-label="Onboarding options">
                <Tab>Join House</Tab>
                <Tab>Create House</Tab>
                <Tab>Log In</Tab>
              </TabList>
            </Tabs>
          </div>

          {error && (
            <InlineNotification
              kind="error"
              lowContrast
              hideCloseButton
              title="Authentication error"
              subtitle={error}
              className="chores-onboarding__notification"
            />
          )}

          <Layer>
            <form onSubmit={handleSubmit} className="chores-onboarding__form">
              {tab === 'create' && (
                <TextInput
                  id="onboarding-household-name"
                  labelText="Household Name"
                  placeholder="e.g. Maple Grove"
                  size="lg"
                  required
                  value={householdName}
                  onChange={(e) => setHouseholdName(e.target.value)}
                />
              )}

              {(tab === 'join' || tab === 'login') && (
                <div className="chores-onboarding__code-input">
                  <TextInput
                    id="onboarding-invite-code"
                    labelText="Invite Code"
                    helperText="Required to identify your household."
                    placeholder="6-character code (e.g. ABC123)"
                    size="lg"
                    required
                    maxLength={6}
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  />
                </div>
              )}

              <TextInput
                id="onboarding-nickname"
                labelText="Your Nickname"
                placeholder="Your nickname (e.g. Alex, Sam)"
                size="lg"
                required
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
              />

              <PasswordInput
                id="onboarding-pin"
                labelText="4-Digit PIN (optional)"
                placeholder="4-digit PIN (optional)"
                size="lg"
                maxLength={4}
                pattern="[0-9]*"
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
              />

              <Button
                type="submit"
                kind="primary"
                size="lg"
                disabled={loading}
                renderIcon={tab === 'create' ? Flash : ArrowRight}
                className="chores-btn-full"
              >
                {loading
                  ? 'Loading...'
                  : tab === 'join'
                    ? 'Join Household'
                    : tab === 'create'
                      ? 'Create Household'
                      : 'Log In to Household'}
              </Button>
            </form>
          </Layer>
        </Tile>
      </div>
    </div>
  );
}
