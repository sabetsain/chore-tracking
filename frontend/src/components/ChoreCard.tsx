import React, { useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  Button,
  OverflowMenu,
  OverflowMenuItem,
  Tag,
  Tile,
} from '@carbon/react';
import { Add, Checkmark, Undo } from '@carbon/icons-react';
import { Chore, ChoreAssignment, Member } from '../types';
import { TallyCounter } from './stationery/TallyCounter';
import { triggerPaperDustCelebration } from '../utils/confetti';
import '../styles/chores.scss';

export type ChoreCardVariant = 'mine' | 'roommate' | 'pool';

export interface ChoreCardProps {
  assignment: ChoreAssignment;
  variant: ChoreCardVariant;
  currentMember?: Member | null;
  allMembers?: Member[];
  isRotationActive?: boolean;
  onComplete?: (assignmentId: string) => Promise<void>;
  onUncomplete?: (assignmentId: string) => Promise<void>;
  onQuickLogDuty?: (assignmentId: string) => Promise<void>;
  onLogDuty?: (assignment: ChoreAssignment) => void;
  onUnclaim?: (assignmentId: string) => Promise<void>;
  onClaim?: (assignmentId: string) => Promise<void>;
  onSwap?: (assignment: ChoreAssignment) => void;
  onReassign?: (assignment: ChoreAssignment) => void;
  onEdit?: (chore: Chore) => void;
  onDelete?: (chore: Chore) => void;
  onError?: (message: string) => void;
  className?: string;
}

export function formatChorePoints(weight: number): string {
  return `${weight} ${weight === 1 ? 'pt' : 'pts'}`;
}

export const ChoreCard: React.FC<ChoreCardProps> = ({
  assignment,
  variant,
  currentMember,
  allMembers,
  isRotationActive = false,
  onComplete,
  onUncomplete,
  onQuickLogDuty,
  onLogDuty,
  onUnclaim,
  onClaim,
  onSwap,
  onReassign,
  onEdit,
  onDelete,
  onError,
  className,
}) => {
  const [isCompleting, setIsCompleting] = useState(false);
  const [isClaiming, setIsClaiming] = useState(false);
  const [isUnclaiming, setIsUnclaiming] = useState(false);
  const [isLoggingQuick, setIsLoggingQuick] = useState(false);

  const otherActiveMembers = useMemo(() => {
    if (!allMembers || allMembers.length === 0) return [];
    return allMembers.filter(
      (m) => m.status === 'active' && m.id !== assignment.member_id
    );
  }, [allMembers, assignment.member_id]);

  const handleComplete = async (e?: React.MouseEvent) => {
    if (!onComplete || isCompleting) return;
    setIsCompleting(true);
    try {
      await onComplete(assignment.id);
      triggerPaperDustCelebration(e);
    } catch (err: unknown) {
      onError?.(err instanceof Error ? err.message : 'Failed to complete chore');
    } finally {
      setIsCompleting(false);
    }
  };

  const handleUncomplete = async () => {
    if (!onUncomplete || isCompleting) return;
    setIsCompleting(true);
    try {
      await onUncomplete(assignment.id);
    } catch (err: unknown) {
      onError?.(err instanceof Error ? err.message : 'Failed to undo chore completion');
    } finally {
      setIsCompleting(false);
    }
  };

  const handleQuickLog = async () => {
    if (!onQuickLogDuty || isLoggingQuick) return;
    setIsLoggingQuick(true);
    try {
      await onQuickLogDuty(assignment.id);
    } catch (err: unknown) {
      onError?.(err instanceof Error ? err.message : 'Failed to log duty instance');
    } finally {
      setIsLoggingQuick(false);
    }
  };

  const handleClaim = async () => {
    if (!onClaim || isClaiming) return;
    setIsClaiming(true);
    try {
      await onClaim(assignment.id);
    } catch (err: unknown) {
      onError?.(err instanceof Error ? err.message : 'Failed to claim chore');
    } finally {
      setIsClaiming(false);
    }
  };

  const handleUnclaim = async () => {
    if (!onUnclaim || isUnclaiming) return;
    setIsUnclaiming(true);
    try {
      await onUnclaim(assignment.id);
    } catch (err: unknown) {
      onError?.(err instanceof Error ? err.message : 'Failed to release chore');
    } finally {
      setIsUnclaiming(false);
    }
  };

  const isCompleted = assignment.status === 'completed';
  const isContinuous = assignment.chore.completion_type === 'continuous_duty';
  const isAwayMember = Boolean(assignment.member && assignment.member.status === 'away');
  const memberNickname =
    variant === 'mine'
      ? currentMember?.nickname || 'Me'
      : assignment.member?.nickname || 'Roommate';
  const dutyCount = assignment.duty_instances_count || 0;

  const canSwap = variant === 'mine' && Boolean(onSwap) && assignment.status === 'pending';
  const canReassign =
    variant !== 'pool' && Boolean(onReassign) && otherActiveMembers.length > 0;
  const canRelease =
    variant === 'mine' &&
    !isRotationActive &&
    Boolean(onUnclaim) &&
    assignment.status === 'pending';
  const canEdit = Boolean(onEdit);
  const canDelete = Boolean(onDelete);
  const hasMenuItems = canSwap || canReassign || canRelease || canEdit || canDelete;

  return (
    <Tile className={clsx('chores-tile', className)}>
      <div className="chores-tile__body">
        {/* Header Row: Title + OverflowMenu */}
        <div className="chores-tile__header">
          <h4
            className={clsx(
              'chores-tile__title',
              isCompleted && 'chores-tile__title--completed'
            )}
          >
            {assignment.chore.title}
          </h4>

          {hasMenuItems && (
            <div className="chores-tile__menu">
              <OverflowMenu
                size="lg"
                flipped
                iconDescription={`Actions for ${assignment.chore.title}`}
                aria-label={`Actions for ${assignment.chore.title}`}
              >
                {canSwap && (
                  <OverflowMenuItem
                    itemText="Swap"
                    onClick={() => onSwap?.(assignment)}
                  />
                )}
                {canReassign && (
                  <OverflowMenuItem
                    itemText="Reassign…"
                    onClick={() => onReassign?.(assignment)}
                  />
                )}
                {canRelease && (
                  <OverflowMenuItem
                    itemText={isUnclaiming ? 'Releasing…' : 'Release to pool'}
                    disabled={isUnclaiming}
                    onClick={() => void handleUnclaim()}
                  />
                )}
                {canEdit && (
                  <OverflowMenuItem
                    itemText="Edit chore"
                    onClick={() => onEdit?.(assignment.chore)}
                  />
                )}
                {canDelete && (
                  <OverflowMenuItem
                    itemText="Delete chore"
                    isDelete
                    hasDivider={canSwap || canReassign || canRelease || canEdit}
                    onClick={() => onDelete?.(assignment.chore)}
                  />
                )}
              </OverflowMenu>
            </div>
          )}
        </div>

        {/* Tags Row: Effort + Assignee/Pool + Duty Type / Completed */}
        <div className="chores-tile__tags">
          <Tag type="cool-gray" size="sm" className="chores-tabular">
            {formatChorePoints(assignment.chore.effort_weight)}
          </Tag>

          {variant !== 'pool' && (
            <Tag type="gray" size="sm">
              {memberNickname}
            </Tag>
          )}

          {variant === 'pool' && isAwayMember && (
            <Tag type="purple" size="sm">
              {assignment.member!.nickname} (Away)
            </Tag>
          )}

          {variant === 'pool' && !isAwayMember && (
            <Tag type="cool-gray" size="sm">
              Unassigned
            </Tag>
          )}

          {isContinuous && (
            <Tag type="cyan" size="sm">
              Continuous duty
            </Tag>
          )}

          {!isContinuous && isCompleted && (
            <Tag type="green" size="sm">
              Completed
            </Tag>
          )}
        </div>

        {/* Description */}
        {assignment.chore.description && (
          <p className="chores-tile__description">
            {assignment.chore.description}
          </p>
        )}

        {/* Geometric Tally Counter for Continuous Duty */}
        {variant !== 'pool' && isContinuous && (
          <div className="chores-tile__tally-box">
            <TallyCounter
              count={dutyCount}
              label={dutyCount === 1 ? 'instance' : 'instances'}
              size="md"
            />
          </div>
        )}
      </div>

      {/* Footer Primary Action */}
      {variant === 'mine' && !isContinuous && (
        <div className="chores-tile__footer">
          {isCompleted ? (
            <Button
              kind="tertiary"
              size="lg"
              className="chores-btn-full"
              disabled={isCompleting}
              renderIcon={Undo}
              onClick={() => void handleUncomplete()}
            >
              {isCompleting ? 'Undoing…' : 'Undo'}
            </Button>
          ) : (
            <Button
              kind="primary"
              size="lg"
              className="chores-btn-full"
              disabled={isCompleting}
              renderIcon={Checkmark}
              onClick={(e: React.MouseEvent<HTMLButtonElement>) => void handleComplete(e)}
            >
              {isCompleting ? 'Marking…' : 'Mark Done'}
            </Button>
          )}
        </div>
      )}

      {variant !== 'pool' && isContinuous && (
        <div className="chores-tile__footer">
          <div className="chores-tile__continuous-row">
            <Button
              kind="primary"
              size="lg"
              className="chores-tile__continuous-primary"
              disabled={isLoggingQuick}
              renderIcon={Add}
              onClick={() => void handleQuickLog()}
            >
              {isLoggingQuick ? 'Logging…' : 'Log Duty'}
            </Button>
            {onLogDuty && (
              <Button
                kind="ghost"
                size="lg"
                className="chores-tile__continuous-secondary"
                onClick={() => onLogDuty(assignment)}
              >
                Log with note
              </Button>
            )}
          </div>
        </div>
      )}

      {variant === 'pool' && onClaim && (
        <div className="chores-tile__footer">
          <Button
            kind="primary"
            size="lg"
            className="chores-btn-full"
            disabled={isClaiming}
            onClick={() => void handleClaim()}
          >
            {isClaiming ? 'Claiming…' : 'Claim Chore'}
          </Button>
        </div>
      )}
    </Tile>
  );
};

export default ChoreCard;
