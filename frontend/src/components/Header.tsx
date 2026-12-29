import { useEffect, useState } from 'react';
import {
  Button,
  CodeSnippet,
  Header as CarbonHeader,
  HeaderGlobalAction,
  HeaderGlobalBar,
  HeaderMenuItem,
  HeaderName,
  HeaderNavigation,
  HeaderPanel,
  Layer,
  Tag,
  Toggle,
} from '@carbon/react';
import {
  Asleep,
  Cube,
  Light,
  Logout,
  Settings as SettingsIcon,
  TaskComplete,
  UserAvatar,
  VolumeMute,
  VolumeUp,
} from '@carbon/icons-react';
import { AppMode, Household, Member } from '../types';
import { useAudio } from '../context/AudioContext';
import { useTheme } from '../context/ThemeContext';
import { useCopyToClipboard } from '../hooks/useCopyToClipboard';
import '../styles/shell.scss';

export type NavTab = 'appliances' | 'chores' | 'settings';

export interface HeaderProps {
  household: Household;
  member: Member;
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  onToggleAway?: (status: 'active' | 'away') => Promise<void> | void;
  onLogout?: () => void;
  kioskActive?: boolean;
  appMode?: AppMode;
  gitRef?: string | null;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; Icon: typeof Cube }> = [
  { id: 'appliances', label: 'Appliances', Icon: Cube },
  { id: 'chores', label: 'Chores', Icon: TaskComplete },
  { id: 'settings', label: 'Settings', Icon: SettingsIcon },
];

export function Header({
  household,
  member,
  activeTab,
  onTabChange,
  onToggleAway,
  onLogout,
  kioskActive = false,
  appMode,
  gitRef,
}: HeaderProps) {
  const { copy } = useCopyToClipboard(2000);
  const { enabled: audioEnabled, toggle: toggleAudio } = useAudio();
  const { isDark, toggleTheme } = useTheme();
  const [panelOpen, setPanelOpen] = useState(false);
  const [togglingAway, setTogglingAway] = useState(false);

  const isMuted = !audioEnabled;
  const isAway = member.status === 'away';

  useEffect(() => {
    if (!panelOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPanelOpen(false);
      }
    };

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        !target.closest('.chores-account-panel') &&
        !target.closest('.chores-account-action')
      ) {
        setPanelOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [panelOpen]);

  const handleToggleAway = async (checked: boolean) => {
    if (!onToggleAway || togglingAway) return;
    setTogglingAway(true);
    try {
      await onToggleAway(checked ? 'away' : 'active');
    } finally {
      setTogglingAway(false);
    }
  };

  const handleLogout = () => {
    setPanelOpen(false);
    onLogout?.();
  };

  return (
    <>
      <CarbonHeader aria-label={household.name} className="chores-header cds--g100">
        <HeaderName
          href="#appliances"
          prefix=""
          onClick={(e) => {
            e.preventDefault();
            onTabChange('appliances');
          }}
        >
          {household.name}
        </HeaderName>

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

        <HeaderNavigation aria-label="Header navigation" className="chores-header-nav">
          {NAV_ITEMS.map(({ id, label }) => (
            <HeaderMenuItem
              key={id}
              href={`#${id}`}
              isActive={activeTab === id}
              onClick={(e) => {
                e.preventDefault();
                onTabChange(id);
              }}
            >
              {label}
            </HeaderMenuItem>
          ))}
        </HeaderNavigation>

        <HeaderGlobalBar>
          <HeaderGlobalAction
            aria-label={isMuted ? 'Unmute audio feedback' : 'Mute audio feedback'}
            tooltipAlignment="end"
            className="chores-desktop-audio"
            onClick={toggleAudio}
          >
            {isMuted ? <VolumeMute size={20} /> : <VolumeUp size={20} />}
          </HeaderGlobalAction>

          <HeaderGlobalAction
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            tooltipAlignment="end"
            onClick={toggleTheme}
          >
            {isDark ? <Light size={20} /> : <Asleep size={20} />}
          </HeaderGlobalAction>

          <HeaderGlobalAction
            aria-label="Account and household"
            aria-expanded={panelOpen}
            isActive={panelOpen}
            tooltipAlignment="end"
            className="chores-account-action"
            onClick={() => setPanelOpen((prev) => !prev)}
          >
            <UserAvatar size={20} />
          </HeaderGlobalAction>
        </HeaderGlobalBar>

        <HeaderPanel
          aria-label="Account and household menu"
          expanded={panelOpen}
          className={`chores-account-panel ${isDark ? 'cds--g100' : 'cds--g10'}`}
        >
          <div className="chores-account-panel__body">
            <div className="chores-account-panel__identity">
              <p className="chores-account-panel__name">{member.nickname}</p>
              <div className="chores-account-panel__tags">
                {member.role === 'admin' && (
                  <Tag type="blue" size="sm">
                    Admin
                  </Tag>
                )}
                {isAway && (
                  <Tag type="purple" size="sm">
                    Away
                  </Tag>
                )}
                {kioskActive && (
                  <Tag type="teal" size="sm">
                    Kiosk active
                  </Tag>
                )}
              </div>
            </div>

            <div className="chores-account-panel__section">
              <span className="chores-account-panel__label">Invite code</span>
              <Layer>
                <CodeSnippet
                  type="inline"
                  feedback="Copied!"
                  aria-label={`Copy invite code ${household.invite_code}`}
                  onClick={() => void copy(household.invite_code)}
                >
                  {household.invite_code}
                </CodeSnippet>
              </Layer>
            </div>

            <div className="chores-account-panel__section">
              <Toggle
                id="header-away-toggle"
                labelText="Away mode"
                labelA="Active"
                labelB="Away"
                toggled={isAway}
                disabled={togglingAway || !onToggleAway}
                onToggle={(checked) => void handleToggleAway(checked)}
              />
            </div>

            <div className="chores-account-panel__footer">
              <Button
                kind="ghost"
                size="md"
                renderIcon={Logout}
                className="chores-btn-full"
                onClick={handleLogout}
              >
                Sign out
              </Button>
            </div>
          </div>
        </HeaderPanel>
      </CarbonHeader>

      <nav aria-label="Primary navigation" className="chores-mobile-nav">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              className="chores-mobile-nav__item"
              onClick={() => onTabChange(id)}
            >
              <Icon size={20} aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
