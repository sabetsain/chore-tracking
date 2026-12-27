import { useState } from 'react';
import {
  Button,
  CodeSnippet,
  Column,
  Grid,
  InlineNotification,
  Layer,
  Modal,
  Tag,
  Tile,
  Toggle,
} from '@carbon/react';
import {
  Home,
  Logout,
  Renew,
  Settings,
  Share,
  Time,
  TrashCan,
  User,
  UserMultiple,
} from '@carbon/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { Household, Member } from '../types';
import { api } from '../api/client';
import { useToast } from './ui/Toast';
import { useAudio } from '../context/AudioContext';
import { useTheme } from '../context/ThemeContext';
import { useCopyToClipboard } from '../hooks/useCopyToClipboard';
import { useWakeLock } from '../hooks/useWakeLock';
import { useMembers } from '../hooks/useMembers';
import '../styles/settings.scss';

export interface SettingsViewProps {
  household: Household;
  member: Member;
  onRegenerateCode: () => Promise<string>;
  onLogout: () => void;
  onToggleAway: (status: 'active' | 'away') => Promise<void>;
  pushEnabled?: boolean;
  pushSupported?: boolean;
  pushLoading?: boolean;
  pushError?: string | null;
  onTogglePush?: () => Promise<unknown>;
}

export function SettingsView({
  household,
  member,
  onRegenerateCode,
  onLogout,
  onToggleAway,
  pushEnabled = false,
  pushSupported = true,
  pushLoading = false,
  pushError = null,
  onTogglePush,
}: SettingsViewProps) {
  const [regenerating, setRegenerating] = useState(false);
  const [confirmRegenOpen, setConfirmRegenOpen] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState<Member | null>(null);
  const [removingMember, setRemovingMember] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [togglingAway, setTogglingAway] = useState(false);

  const queryClient = useQueryClient();
  const { members } = useMembers();
  const { enabled: soundEnabled, toggle: toggleAudio, playStamp } = useAudio();
  const { isDark, toggleTheme } = useTheme();
  const { copy } = useCopyToClipboard(2000);
  const { showToast } = useToast();
  const wakeLock = useWakeLock();

  const isAdmin = member.role === 'admin';
  const isAway = member.status === 'away';
  const inviteCode = household.invite_code;
  const adminCount = members.filter((m) => m.role === 'admin').length;

  const handleShare = async () => {
    const shareData = {
      title: `Join ${household.name} on Household Coordination`,
      text: `Join our household using invite code: ${inviteCode}`,
      url: typeof window !== 'undefined' ? window.location.origin : '',
    };
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(shareData);
      } catch {
        // User cancelled or fallback
      }
    } else {
      await copy(inviteCode);
      showToast('Invite code copied', 'success');
    }
  };

  const handleConfirmRegenerate = async () => {
    setRegenerating(true);
    setError(null);
    try {
      await onRegenerateCode();
      setConfirmRegenOpen(false);
      showToast('Invite code regenerated', 'success');
    } catch (err: unknown) {
      setConfirmRegenOpen(false);
      setError(err instanceof Error ? err.message : 'Failed to regenerate invite code');
    } finally {
      setRegenerating(false);
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!memberToRemove) return;
    setRemovingMember(true);
    setError(null);
    try {
      await api.deleteMember(memberToRemove.id);
      queryClient.invalidateQueries({ queryKey: ['members'] });
      queryClient.invalidateQueries({ queryKey: ['chores'] });
      showToast(`Removed ${memberToRemove.nickname} from household`, 'success');
      setMemberToRemove(null);
    } catch (err: unknown) {
      setMemberToRemove(null);
      setError(err instanceof Error ? err.message : 'Failed to remove member');
    } finally {
      setRemovingMember(false);
    }
  };

  const handleToggleAway = async () => {
    setTogglingAway(true);
    try {
      await onToggleAway(isAway ? 'active' : 'away');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to update away mode', 'error');
    } finally {
      setTogglingAway(false);
    }
  };

  const handleToggleSound = () => {
    const next = toggleAudio();
    if (next) {
      playStamp();
    }
  };

  const handleTogglePush = () => {
    if (onTogglePush) {
      void onTogglePush();
    }
  };

  return (
    <Grid>
      <Column sm={4} md={8} lg={16}>
        <div className="chores-settings">
          <header className="chores-settings__header">
            <h2 className="chores-settings__title">Household Settings</h2>
            <p className="chores-settings__subtitle">
              Manage your household, invite codes, roommates, theme, and notification preferences.
            </p>
          </header>

          {error && (
            <InlineNotification
              kind="error"
              lowContrast
              role="alert"
              title={error}
              onClose={() => {
                setError(null);
                return true;
              }}
            />
          )}

          {/* 1. Household Info */}
          <Tile className="chores-settings__tile">
            <h3 className="chores-settings__section-heading">
              <Home size={20} aria-hidden="true" />
              <span>Household Info</span>
            </h3>

            <Layer>
              <div className="chores-settings__info-grid">
                <div className="chores-settings__subpanel">
                  <span className="chores-settings__meta-label">House Name</span>
                  <span className="chores-settings__meta-value">{household.name}</span>
                </div>

                <div className="chores-settings__subpanel">
                  <span className="chores-settings__meta-label">Timezone</span>
                  <span className="chores-settings__meta-value">
                    <Time size={16} aria-hidden="true" />
                    <span>{household.timezone}</span>
                  </span>
                </div>
              </div>
            </Layer>

            <Layer>
              <div className="chores-settings__subpanel">
                <div className="chores-settings__invite-row">
                  <div className="chores-settings__toggle-copy">
                    <span className="chores-settings__toggle-title">Roommate Invite Code</span>
                    <p className="chores-settings__toggle-desc">
                      Share this 6-character code with new roommates to let them join.
                    </p>
                  </div>

                  <div className="chores-settings__invite-actions">
                    <CodeSnippet
                      type="inline"
                      feedback="Copied!"
                      copyButtonDescription="Copy Invite Code"
                      onClick={() => void copy(inviteCode)}
                      className="chores-settings__invite-code"
                    >
                      {inviteCode}
                    </CodeSnippet>
                    <Button
                      kind="ghost"
                      size="md"
                      renderIcon={Share}
                      aria-label="Share Invite Code"
                      onClick={() => void handleShare()}
                    >
                      Share
                    </Button>
                  </div>
                </div>

                {isAdmin && (
                  <div className="chores-settings__invite-footer">
                    <Button
                      kind="tertiary"
                      size="md"
                      renderIcon={Renew}
                      disabled={regenerating}
                      onClick={() => setConfirmRegenOpen(true)}
                    >
                      Regenerate Code
                    </Button>
                  </div>
                )}
              </div>
            </Layer>
          </Tile>

          {/* 2. Household Members */}
          <Tile className="chores-settings__tile">
            <h3 className="chores-settings__section-heading">
              <UserMultiple size={20} aria-hidden="true" />
              <span>Household Members ({members.length})</span>
            </h3>

            {members.length === 0 ? (
              <p className="chores-settings__empty-copy">No household members loaded.</p>
            ) : (
              <Layer>
                <ul className="chores-settings__member-list">
                  {members.map((m) => {
                    const isSelf = m.id === member.id;
                    const isLastAdmin = m.role === 'admin' && adminCount <= 1;
                    const canRemove = isAdmin && !isSelf && !isLastAdmin;

                    return (
                      <li key={m.id} className="chores-settings__member-row">
                        <div className="chores-settings__member-info">
                          <span className="chores-settings__member-name">
                            {m.nickname}
                            {isSelf && (
                              <span className="chores-settings__member-self">(You)</span>
                            )}
                          </span>
                          <div className="chores-settings__tag-row">
                            <Tag
                              type={m.role === 'admin' ? 'blue' : 'cool-gray'}
                              size="sm"
                            >
                              {m.role === 'admin' ? 'Admin' : 'Member'}
                            </Tag>
                            {m.status === 'away' && (
                              <Tag type="purple" size="sm">
                                Away
                              </Tag>
                            )}
                          </div>
                        </div>

                        {isAdmin && (
                          <Button
                            kind="danger--ghost"
                            size="md"
                            renderIcon={TrashCan}
                            disabled={!canRemove || removingMember}
                            aria-label={`Remove ${m.nickname}`}
                            title={
                              isSelf
                                ? 'You cannot remove yourself'
                                : isLastAdmin
                                  ? 'Cannot remove the last household admin'
                                  : `Remove ${m.nickname}`
                            }
                            onClick={() => setMemberToRemove(m)}
                          >
                            Remove
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Layer>
            )}
          </Tile>

          {/* 3. My Profile & Presence */}
          <Tile className="chores-settings__tile">
            <h3 className="chores-settings__section-heading">
              <User size={20} aria-hidden="true" />
              <span>My Profile &amp; Presence</span>
            </h3>

            <Layer>
              <div className="chores-settings__profile-row">
                <div className="chores-settings__toggle-copy">
                  <span className="chores-settings__meta-label">Nickname</span>
                  <span className="chores-settings__meta-value">{member.nickname}</span>
                </div>
                <div className="chores-settings__tag-row">
                  <Tag type={member.role === 'admin' ? 'blue' : 'cool-gray'} size="sm">
                    {member.role === 'admin' ? 'Admin' : 'Member'}
                  </Tag>
                  {isAway && (
                    <Tag type="purple" size="sm">
                      Away
                    </Tag>
                  )}
                </div>
              </div>
            </Layer>

            <Layer>
              <div className="chores-settings__toggle-row">
                <div className="chores-settings__toggle-copy">
                  <span id="settings-away-label" className="chores-settings__toggle-title">
                    Away Mode
                  </span>
                  <p className="chores-settings__toggle-desc">
                    Temporarily skip chore rotations and make your duties available to roommates.
                  </p>
                </div>
                <div className="chores-settings__toggle-control">
                  <Toggle
                    id="settings-away-toggle"
                    aria-labelledby="settings-away-label"
                    hideLabel
                    labelA="Active"
                    labelB="Away"
                    toggled={isAway}
                    disabled={togglingAway}
                    onToggle={() => void handleToggleAway()}
                  />
                </div>
              </div>
            </Layer>
          </Tile>

          {/* 4. App Preferences */}
          <Tile className="chores-settings__tile">
            <h3 className="chores-settings__section-heading">
              <Settings size={20} aria-hidden="true" />
              <span>App Preferences</span>
            </h3>

            <Layer>
              <div className="chores-settings__toggle-list">
                <div className="chores-settings__toggle-row">
                  <div className="chores-settings__toggle-copy">
                    <span id="settings-theme-label" className="chores-settings__toggle-title">
                      Dark Mode
                    </span>
                    <p className="chores-settings__toggle-desc">
                      {isDark ? 'Carbon Gray 100 (g100) dark theme' : 'Carbon Gray 10 (g10) light theme'}
                    </p>
                  </div>
                  <div className="chores-settings__toggle-control">
                    <Toggle
                      id="settings-theme-toggle"
                      aria-labelledby="settings-theme-label"
                      hideLabel
                      labelA="Light"
                      labelB="Dark"
                      toggled={isDark}
                      onToggle={toggleTheme}
                    />
                  </div>
                </div>

                <div className="chores-settings__toggle-row">
                  <div className="chores-settings__toggle-copy">
                    <span id="settings-audio-label" className="chores-settings__toggle-title">
                      Audio &amp; Haptics
                    </span>
                    <p className="chores-settings__toggle-desc">
                      {soundEnabled
                        ? 'Subtle audio and haptic clicks active'
                        : 'Audio effects muted'}
                    </p>
                  </div>
                  <div className="chores-settings__toggle-control">
                    <Toggle
                      id="settings-audio-toggle"
                      aria-labelledby="settings-audio-label"
                      hideLabel
                      labelA="Muted"
                      labelB="On"
                      toggled={soundEnabled}
                      onToggle={handleToggleSound}
                    />
                  </div>
                </div>

                <div className="chores-settings__toggle-row">
                  <div className="chores-settings__toggle-copy">
                    <div className="chores-settings__toggle-title-row">
                      <span id="settings-kiosk-label" className="chores-settings__toggle-title">
                        Countertop Kiosk Mode
                      </span>
                      {wakeLock.isActive && (
                        <Tag type="green" size="sm">
                          Always On
                        </Tag>
                      )}
                    </div>
                    <p className="chores-settings__toggle-desc">
                      {wakeLock.isSupported
                        ? wakeLock.isActive
                          ? 'Screen will stay awake for wall-mounted tablet or fridge display.'
                          : 'Keep screen awake without dimming when mounted on a fridge or counter.'
                        : 'Screen wake lock is not available on this device.'}
                    </p>
                  </div>
                  <div className="chores-settings__toggle-control">
                    <Toggle
                      id="settings-kiosk-toggle"
                      aria-labelledby="settings-kiosk-label"
                      hideLabel
                      labelA="Off"
                      labelB="On"
                      toggled={wakeLock.isActive}
                      disabled={!wakeLock.isSupported}
                      onToggle={() => void wakeLock.toggleWakeLock()}
                    />
                  </div>
                </div>

                {!pushSupported ? (
                  <InlineNotification
                    kind="info"
                    lowContrast
                    hideCloseButton
                    title="Push notifications not supported in this browser"
                    subtitle="Web Push requires a modern browser or adding this app to your iOS Home Screen."
                  />
                ) : (
                  <div className="chores-settings__toggle-row">
                    <div className="chores-settings__toggle-copy">
                      <span id="settings-push-label" className="chores-settings__toggle-title">
                        Push Notifications
                      </span>
                      <p className="chores-settings__toggle-desc">
                        {pushEnabled
                          ? 'Instant alerts enabled for appliance cycle completions and chore duties.'
                          : 'Get alerted when laundry/dishes finish and new chore shifts start.'}
                      </p>
                    </div>
                    <div className="chores-settings__toggle-control">
                      <Toggle
                        id="settings-push-toggle"
                        aria-labelledby="settings-push-label"
                        hideLabel
                        labelA="Off"
                        labelB="On"
                        toggled={pushEnabled}
                        disabled={pushLoading || !onTogglePush}
                        onToggle={handleTogglePush}
                      />
                    </div>
                  </div>
                )}

                {pushSupported && pushError && (
                  <InlineNotification
                    kind="error"
                    lowContrast
                    hideCloseButton
                    role="alert"
                    title={pushError}
                  />
                )}
              </div>
            </Layer>
          </Tile>

          {/* 5. Session */}
          <div className="chores-settings__session">
            <Button
              kind="danger--tertiary"
              size="lg"
              renderIcon={Logout}
              className="chores-btn-full"
              onClick={onLogout}
            >
              Log Out
            </Button>
          </div>
        </div>
      </Column>

      {/* Confirm Regenerate Invite Code */}
      {confirmRegenOpen && (
        <Modal
          open
          danger
          modalHeading="Regenerate Invite Code"
          primaryButtonText="Regenerate"
          secondaryButtonText="Cancel"
          primaryButtonDisabled={regenerating}
          onRequestClose={() => setConfirmRegenOpen(false)}
          onRequestSubmit={() => void handleConfirmRegenerate()}
        >
          <p>
            Are you sure you want to regenerate the invite code? The old code will stop working
            immediately.
          </p>
        </Modal>
      )}

      {/* Confirm Remove Member */}
      {memberToRemove && (
        <Modal
          open
          danger
          modalHeading="Remove Household Member"
          primaryButtonText="Remove Member"
          secondaryButtonText="Cancel"
          primaryButtonDisabled={removingMember}
          onRequestClose={() => setMemberToRemove(null)}
          onRequestSubmit={() => void handleConfirmRemoveMember()}
        >
          <p>
            {`Remove ${memberToRemove.nickname} from ${household.name}? Their pending chores will move to Up for Grabs and history will be preserved.`}
          </p>
        </Modal>
      )}
    </Grid>
  );
}
