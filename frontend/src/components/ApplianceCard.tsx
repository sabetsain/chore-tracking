import { useState, useEffect, useRef } from 'react';
import {
  Clock,
  User,
  History,
  RotateCcw,
  Pencil,
  AlertTriangle,
} from 'lucide-react';
import { Appliance, ApplianceState } from '../types';
import { formatElapsedTime } from '../utils/time';
import { audioService } from '../utils/audioService';
import {
  computeNextState,
  formatStateLabel,
  getActionStyle,
  getApplianceIcon,
} from '../utils/applianceState';
import { PaperCard } from './stationery/PaperCard';
import { StatusStamp } from './stationery/StatusStamp';
import { IdentitySticker } from './stationery/IdentitySticker';
import { Button } from './ui';
import { CycleDurationModal } from './CycleDurationModal';

export { computeNextState, getApplianceIcon };

export interface ApplianceCardProps {
  appliance: Appliance;
  onUpdateState: (
    applianceId: string,
    toState: ApplianceState,
    timerDurationMinutes?: number
  ) => Promise<void>;
  onViewHistory: (appliance: Appliance) => void;
  onEdit?: (appliance: Appliance) => void;
  onReset?: (applianceId: string) => Promise<void>;
  onError?: (message: string) => void;
}

export function ApplianceCard({
  appliance,
  onUpdateState,
  onViewHistory,
  onEdit,
  onReset,
  onError,
}: ApplianceCardProps) {
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [showDurationPicker, setShowDurationPicker] = useState(false);

  // Clock ticker for active countdown
  const [currentTime, setCurrentTime] = useState(Date.now());
  const hasChimedRef = useRef(false);

  const nextState = computeNextState(appliance);
  const actionConfig = getActionStyle(nextState);
  const Icon = getApplianceIcon(appliance.type || appliance.icon);
  const ActionIcon = actionConfig.icon;
  const tilt = appliance.id.charCodeAt(appliance.id.length - 1) % 2 === 0 ? 'left' : 'right';

  const isRunning = appliance.current_state === 'running';
  const hasTimer = Boolean(isRunning && appliance.timer_ends_at);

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

  if (hasTimer && appliance.timer_ends_at) {
    const endMs = new Date(appliance.timer_ends_at).getTime();
    const diffSeconds = Math.floor((endMs - currentTime) / 1000);
    remainingSeconds = Math.max(0, diffSeconds);
    isTimerExpired = diffSeconds <= 0;
  }

  // Subtle audio chime when countdown hits 00:00
  useEffect(() => {
    if (hasTimer && isTimerExpired && !hasChimedRef.current) {
      hasChimedRef.current = true;
      audioService.playClick();
    }
  }, [hasTimer, isTimerExpired]);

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

  const handleReset = async () => {
    if (!onReset) return;
    setResetting(true);
    try {
      await onReset(appliance.id);
    } catch (err: unknown) {
      onError?.(err instanceof Error ? err.message : 'Failed to reset appliance cycle');
    } finally {
      setResetting(false);
    }
  };

  let buttonLabel = formatStateLabel(nextState);
  let isButtonDisabled = loading;

  if (isRunning && hasTimer) {
    if (isTimerExpired) {
      buttonLabel = `Confirm & Mark ${formatStateLabel(nextState).replace('Mark ', '')}`;
      isButtonDisabled = loading;
    } else {
      const mins = Math.floor(remainingSeconds / 60);
      buttonLabel = `Running (${mins}m remaining)`;
      isButtonDisabled = true;
    }
  }

  return (
    <PaperCard
      variant="card"
      tilt={tilt}
      layoutId={`appliance-${appliance.id}`}
      className="p-5 flex flex-col justify-between min-h-[270px] border border-stone-200/80 dark:border-slate-700/80 shadow-paper-sm relative"
    >
      {/* Top section: Title, Icon, History & Edit */}
      <div>
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-stone-100 dark:bg-[#2C3952] border border-border-stone dark:border-slate-600 flex items-center justify-center text-accent-slate dark:text-slate-200 shadow-sm shrink-0">
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-sans font-bold text-xl text-ink-navy dark:text-slate-100 leading-tight">
                {appliance.name}
              </h3>
              <span className="font-mono text-[11px] text-ink-muted dark:text-slate-400 capitalize tracking-wider">
                {appliance.type || appliance.icon}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(appliance)}
                className="p-1.5 text-ink-graphite hover:text-ink-navy dark:text-slate-400 dark:hover:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-700 rounded-lg transition"
                title="Edit Appliance Settings"
                aria-label="Edit Appliance"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onViewHistory(appliance)}
              className="p-1.5 text-ink-graphite hover:text-ink-navy dark:text-slate-400 dark:hover:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-700 rounded-lg transition"
              title="View Activity History"
              aria-label="History"
            >
              <History className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* StatusStamp Badge & Duration */}
        <div className="flex items-center justify-between gap-3 my-3">
          <StatusStamp
            status={appliance.current_state}
            size="md"
            animated={true}
          />

          <div className="flex items-center gap-1.5 text-xs text-ink-graphite dark:text-slate-400 font-mono font-medium tabular-nums shrink-0">
            <Clock className="w-3.5 h-3.5 opacity-70" />
            <span className="tabular-nums">{formatElapsedTime(appliance.state_updated_at)}</span>
          </div>
        </div>

        {/* Live Timer Countdown & Awaiting Confirmation Badge */}
        {isRunning && hasTimer && (
          <div className="my-2.5 p-2 rounded-lg bg-stone-100/80 dark:bg-slate-800/80 border border-stone-200 dark:border-slate-700 space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-sans font-semibold text-ink-navy dark:text-slate-200 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-accent-slate animate-pulse" />
                <span>Timer Countdown</span>
              </span>

              {isTimerExpired ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-mono font-bold bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200 border border-amber-300 dark:border-amber-700">
                  AWAITING CONFIRMATION
                </span>
              ) : (
                <span className="text-xs font-mono font-bold tabular-nums text-accent-slate dark:text-slate-200">
                  {Math.floor(remainingSeconds / 60)}m remaining
                </span>
              )}
            </div>

            {isTimerExpired ? (
              <p className="text-[11px] text-amber-800 dark:text-amber-300 font-sans font-medium flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>Timer complete (00:00) — Confirmation needed</span>
              </p>
            ) : (
              <div className="text-[11px] text-ink-muted dark:text-slate-400 font-mono tabular-nums">
                {Math.floor(remainingSeconds / 60)}m {String(remainingSeconds % 60).padStart(2, '0')}s remaining
              </div>
            )}
          </div>
        )}

        {/* Actor Info with IdentitySticker */}
        <div className="flex items-center gap-1.5 text-xs text-ink-graphite dark:text-slate-400 mb-3 font-sans">
          {appliance.updated_by_member ? (
            <>
              <IdentitySticker name={appliance.updated_by_member.nickname} size="sm" />
              <span>
                by{' '}
                <strong className="font-sans font-semibold text-xs text-ink-navy dark:text-slate-200">
                  {appliance.updated_by_member.nickname}
                </strong>
              </span>
            </>
          ) : (
            <>
              <User className="w-3.5 h-3.5 text-ink-muted" />
              <span>
                by{' '}
                <strong className="font-sans font-semibold text-xs text-ink-navy dark:text-slate-200">
                  System/Sensor
                </strong>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Actions: Primary Next-State Button + Secondary Abort/Reset Button */}
      <div className="space-y-2 mt-2">
        <Button
          variant={isTimerExpired ? 'sage' : actionConfig.variant}
          size="lg"
          fullWidth
          loading={loading}
          disabled={isButtonDisabled}
          leftIcon={<ActionIcon className="w-4 h-4" />}
          onClick={handlePrimaryAction}
        >
          {loading ? 'Updating...' : buttonLabel}
        </Button>

        {onReset && (
          <button
            type="button"
            disabled={resetting}
            onClick={handleReset}
            className="w-full py-1.5 px-3 rounded text-xs font-sans font-medium text-accent-crimson hover:text-[#852E35] dark:text-rose-400 dark:hover:text-rose-300 hover:bg-rose-50/50 dark:hover:bg-rose-950/20 active:translate-y-[1px] transition flex items-center justify-center gap-1.5 disabled:opacity-50"
            title="Abort and reset cycle back to initial step"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
            <span>{resetting ? 'Resetting...' : 'Abort / Reset Cycle'}</span>
          </button>
        )}
      </div>

      <CycleDurationModal
        isOpen={showDurationPicker}
        applianceName={appliance.name}
        defaultMinutes={appliance.default_timer_minutes}
        loading={loading}
        onClose={() => setShowDurationPicker(false)}
        onConfirm={handleConfirmDuration}
      />
    </PaperCard>
  );
}

export default ApplianceCard;
