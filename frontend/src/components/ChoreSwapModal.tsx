import { useEffect, useState } from 'react';
import {
  InlineNotification,
  Modal,
  RadioButton,
  RadioButtonGroup,
  Tag,
} from '@carbon/react';
import { ChoreAssignment } from '../types';
import { formatChorePoints } from './ChoreCard';
import '../styles/chores.scss';

export interface ChoreSwapModalProps {
  isOpen?: boolean;
  sourceAssignment: ChoreAssignment | null;
  availableTargets: ChoreAssignment[];
  onClose: () => void;
  onSwap: (sourceAssignmentId: string, targetAssignmentId: string) => Promise<void>;
}

export function ChoreSwapModal({
  isOpen = true,
  sourceAssignment,
  availableTargets,
  onClose,
  onSwap,
}: ChoreSwapModalProps) {
  const [selectedTargetId, setSelectedTargetId] = useState<string>(
    availableTargets[0]?.id || ''
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && sourceAssignment) {
      setSelectedTargetId(availableTargets[0]?.id || '');
      setError(null);
    }
  }, [isOpen, sourceAssignment, availableTargets]);

  const handleSubmit = async () => {
    if (!sourceAssignment || !selectedTargetId) return;
    setLoading(true);
    setError(null);
    try {
      await onSwap(sourceAssignment.id, selectedTargetId);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to swap chores');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={Boolean(isOpen && sourceAssignment)}
      hasScrollingContent
      modalHeading="Swap Chore Assignment"
      primaryButtonText={loading ? 'Swapping…' : 'Confirm Swap'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={loading || availableTargets.length === 0 || !selectedTargetId}
      onRequestClose={onClose}
      onRequestSubmit={() => void handleSubmit()}
      size="sm"
    >
      {sourceAssignment && (
        <div className="chores-modal-form">
          {error && (
            <InlineNotification
              kind="error"
              lowContrast
              title="Swap failed"
              subtitle={error}
              onCloseButtonClick={() => setError(null)}
            />
          )}

          <div>
            <span className="chores-modal-label">Your Current Chore</span>
            <div className="chores-modal-summary">
              <div className="chores-modal-summary__title">
                {sourceAssignment.chore.title}
              </div>
              <Tag type="cool-gray" size="sm" className="chores-tabular">
                {formatChorePoints(sourceAssignment.chore.effort_weight)}
              </Tag>
            </div>
          </div>

          <div>
            {availableTargets.length === 0 ? (
              <InlineNotification
                kind="info"
                lowContrast
                hideCloseButton
                title="No pending chores to swap"
                subtitle="No other pending chores available to swap with this week."
              />
            ) : (
              <RadioButtonGroup
                legendText="Select Roommate's Chore to Swap With"
                name="chore-swap-target"
                orientation="vertical"
                valueSelected={selectedTargetId}
                onChange={(value) => setSelectedTargetId(String(value))}
              >
                {availableTargets.map((target) => {
                  const assignee = target.member?.nickname || 'Unassigned';
                  const pts = formatChorePoints(target.chore.effort_weight);
                  return (
                    <RadioButton
                      key={target.id}
                      id={`swap-target-${target.id}`}
                      value={target.id}
                      labelText={`${target.chore.title} — ${assignee} (${pts})`}
                    />
                  );
                })}
              </RadioButtonGroup>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

export default ChoreSwapModal;
