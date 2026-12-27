import { useEffect, useRef, useState } from 'react';
import {
  Button,
  InlineNotification,
  OverflowMenu,
  OverflowMenuItem,
  ProgressBar,
  Tag,
  Tile,
} from '@carbon/react';
import { Appliance, ApplianceState } from '../types';
import { formatElapsedTime, parseUtcDate } from '../utils/time';
import { audioService } from '../utils/audioService';
import {
  computeNextApplianceState,
  formatApplianceActionLabel,
  getApplianceActionIcon,
  getApplianceIconComponent,
  getApplianceStatusTag,
} from './ApplianceIcon';
import { CycleDurationModal } from './CycleDurationModal';
import '../styles/appliances.scss';

export interface ApplianceCardProps {
  appliance: Appliance;
  onUpdateState: (
    applianceId: string,
    toState: ApplianceState,
    timerDurationMinutes?: number
  ) => Promise<void>;
  onViewHistory: (appliance: Appliance) => void;
  onEdit?: (appliance: Appliance) => void;
  onRequestReset?: (appliance: Appliance) => void;
  onRequestDelete?: (appliance: Appliance) => void;
  onError?: (message: string) => void;
  isBusy?: boolean;
}

function formatUpdatedLabel(isoDate: string): string {
  const elapsed = formatElapsedTime(isoDate);
  if (elapsed === 'just now' || elapsed === 'recently') {
    return `Updated ${elapsed}`;
  }
  return `Updated ${elapsed} ago`;
}

export function ApplianceCard({
  appliance,
  onUpdateState,
  onViewHistory,
  onEdit,
  onRequestReset,
  onRequestDelete,
  onError,
  isBusy = false,
}: ApplianceCardProps) {
  const [loading, setLoading] = useState(false);
  const [showDurationPicker, setShowDurationPicker] = useState(false);
  const [currentTime, setCurrentTime] = useState(Date.now());
  const hasChimedRef = useRef(false);

  const nextState = computeNextApplianceState(appliance);
  const Icon = getApplianceIconComponent(appliance.type || appliance.icon);
  const ActionIcon = getApplianceActionIcon(nextState);

  const isRunning = appliance.current_state === 'running';
  const hasTimer = Boolean(isRunning && appliance.timer_ends_at);
  const isMidCycle = appliance.current_state !== appliance.state_step_1;

  useEffect(() => {
    if (!hasTimer) {
      hasChimedRef.current = false;
      return;
    }

    const interval = setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);

    return () => clearInterval(interval);
  }, [hasTimer]);

  let remainingSeconds = 0;
  let isTimerExpired = false;
  let progressPercent = 0;

  if (hasTimer && appliance.timer_ends_at) {
    const endMs = parseUtcDate(appliance.timer_ends_at).getTime();
    if (!Number.isNaN(endMs)) {
      const diffSeconds = Math.floor((endMs - currentTime) / 1000);
      remainingSeconds = Math.max(0, diffSeconds);
      isTimerExpired = diffSeconds <= 0;

      const startSource = appliance.timer_started_at || appliance.state_updated_at;
      const startMs = parseUtcDate(startSource).getTime();
      const totalMs =
        !Number.isNaN(startMs) && endMs > startMs
          ? endMs - startMs
          : (appliance.timer_duration_minutes || appliance.default_timer_minutes || 0) * 60 * 1000;

      if (totalMs > 0) {
        progressPercent = isTimerExpired
          ? 100
          : Math.min(100, Math.max(0, Math.round(((totalMs - (endMs - currentTime)) / totalMs) * 100)));
      }
    }
  }

  useEffect(() => {
    if (hasTimer && isTimerExpired && !hasChimedRef.current) {
      hasChimedRef.current = true;
      audioService.playClick();
    }
  }, [hasTimer, isTimerExpired]);

  const statusTag = getApplianceStatusTag(appliance.current_state, hasTimer && isTimerExpired);

  const handlePrimaryAction = async () => {
    if (nextState === 'running' && appliance.timer_enabled) {
      setShowDurationPicker(true);
      return;
    }

    setLoading(true);
    try {
      await onUpdateState(appliance.id, nextState);
    } catch (err: unknown) {
      onError?.(err instanceof Error ? err.message : 'Failed to update appliance state');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmDuration = async (duration: number) => {
    setLoading(true);
    try {
      setShowDurationPicker(false);
      await onUpdateState(appliance.id, 'running', duration);
    } catch (err: unknown) {
      onError?.(err instanceof Error ? err.message : 'Failed to start appliance cycle');
    } finally {
      setLoading(false);
    }
  };

  const isActionPending = loading || isBusy;
  let buttonLabel = formatApplianceActionLabel(nextState);
  let isButtonDisabled = isActionPending;

  if (isRunning && hasTimer) {
    if (isTimerExpired) {
      buttonLabel = `Confirm & ${formatApplianceActionLabel(nextState)}`;
      isButtonDisabled = isActionPending;
    } else {
      const mins = Math.floor(remainingSeconds / 60);
      buttonLabel = `Running (${mins}m remaining)`;
      isButtonDisabled = true;
    }
  }

  const remainingMins = Math.floor(remainingSeconds / 60);
  const remainingSecs = String(remainingSeconds % 60).padStart(2, '0');

  return (
    <Tile className="chores-appliance-tile">
      <div className="chores-appliance-tile__body">
        {/* Header row: Icon, Title, OverflowMenu */}
        <div className="chores-appliance-tile__header">
          <div className="chores-appliance-tile__identity">
            <div className="chores-appliance-tile__icon" aria-hidden="true">
              <Icon size={20} />
            </div>
            <h3 className="chores-appliance-tile__title">{appliance.name}</h3>
          </div>

          <OverflowMenu
            size="lg"
            flipped
            aria-label={`Actions for ${appliance.name}`}
            iconDescription={`Actions for ${appliance.name}`}
          >
            {onEdit && (
              <OverflowMenuItem
                itemText="Edit appliance"
                onClick={() => onEdit(appliance)}
              />
            )}
            <OverflowMenuItem
              itemText="View history"
              onClick={() => onViewHistory(appliance)}
            />
            {isMidCycle && onRequestReset && (
              <OverflowMenuItem
                itemText="Abort / Reset cycle"
                onClick={() => onRequestReset(appliance)}
              />
            )}
            {onRequestDelete && (
              <OverflowMenuItem
                itemText="Delete appliance"
                isDelete
                hasDivider
                onClick={() => onRequestDelete(appliance)}
              />
            )}
          </OverflowMenu>
        </div>

        {/* Status Tag & UTC-normalized elapsed time */}
        <div className="chores-appliance-tile__status-row">
          <Tag type={statusTag.type} size="md" role="status">
            {statusTag.label}
          </Tag>
          <span className="chores-appliance-tile__elapsed chores-tabular">
            {formatUpdatedLabel(appliance.state_updated_at)}
          </span>
        </div>

        {/* Active Timer ProgressBar & Countdown */}
        {isRunning && hasTimer && (
          <div className="chores-appliance-tile__timer">
            <ProgressBar
              label="Cycle progress"
              hideLabel
              value={progressPercent}
              max={100}
              status={isTimerExpired ? 'error' : 'active'}
            />
            {isTimerExpired ? (
              <InlineNotification
                kind="warning"
                lowContrast
                hideCloseButton
                title="Cycle complete"
                subtitle="Confirm when unloaded"
              />
            ) : (
              <span className="chores-appliance-tile__countdown chores-tabular">
                {remainingMins}m {remainingSecs}s remaining
              </span>
            )}
          </div>
        )}

        {/* Attribution line (only when a roommate triggered the state) */}
        {appliance.updated_by_member && (
          <p className="chores-appliance-tile__attribution">
            Updated by {appliance.updated_by_member.nickname}
          </p>
        )}
      </div>

      {/* Single full-width primary CTA */}
      <div className="chores-appliance-tile__footer">
        <Button
          kind="primary"
          size="lg"
          className="chores-btn-full"
          disabled={isButtonDisabled}
          renderIcon={ActionIcon}
          onClick={handlePrimaryAction}
        >
          {loading ? 'Updating...' : buttonLabel}
        </Button>
      </div>

      {showDurationPicker && (
        <CycleDurationModal
          isOpen={showDurationPicker}
          applianceName={appliance.name}
          defaultMinutes={appliance.default_timer_minutes}
          loading={loading}
          onClose={() => setShowDurationPicker(false)}
          onConfirm={handleConfirmDuration}
        />
      )}
    </Tile>
  );
}

export default ApplianceCard;
