import { useEffect, useMemo, useState } from 'react';
import {
  InlineNotification,
  Modal,
  Select,
  SelectItem,
  Tag,
} from '@carbon/react';
import { ChoreAssignment, Member } from '../types';
import { formatChorePoints } from './ChoreCard';
import '../styles/chores.scss';

export interface ChoreReassignModalProps {
  isOpen?: boolean;
  assignment: ChoreAssignment | null;
  allMembers: Member[];
  onClose: () => void;
  onReassign: (assignmentId: string, memberId: string) => Promise<void>;
}

export function ChoreReassignModal({
  isOpen = true,
  assignment,
  allMembers,
  onClose,
  onReassign,
}: ChoreReassignModalProps) {
  const eligibleMembers = useMemo(() => {
    if (!assignment) return [];
    return allMembers.filter(
      (m) => m.status === 'active' && m.id !== assignment.member_id
    );
  }, [allMembers, assignment]);

  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && assignment) {
      setSelectedMemberId(eligibleMembers[0]?.id || '');
      setError(null);
    }
  }, [isOpen, assignment, eligibleMembers]);

  const handleSubmit = async () => {
    if (!assignment || !selectedMemberId) return;
    setLoading(true);
    setError(null);
    try {
      await onReassign(assignment.id, selectedMemberId);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to reassign chore');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={Boolean(isOpen && assignment)}
      modalHeading="Reassign Chore"
      aria-label="Reassign Chore"
      primaryButtonText={loading ? 'Reassigning…' : 'Reassign'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={loading || eligibleMembers.length === 0 || !selectedMemberId}
      onRequestClose={onClose}
      onRequestSubmit={() => void handleSubmit()}
      size="sm"
    >
      {assignment && (
        <div className="chores-modal-form">
          {error && (
            <InlineNotification
              kind="error"
              lowContrast
              title="Reassignment failed"
              subtitle={error}
              onCloseButtonClick={() => setError(null)}
            />
          )}

          <div className="chores-modal-summary">
            <div>
              <div className="chores-modal-summary__title">
                {assignment.chore.title}
              </div>
              <div className="chores-modal-summary__meta">
                Currently assigned to: {assignment.member?.nickname || 'Unassigned'}
              </div>
            </div>
            <Tag type="cool-gray" size="sm" className="chores-tabular">
              {formatChorePoints(assignment.chore.effort_weight)}
            </Tag>
          </div>

          {eligibleMembers.length === 0 ? (
            <InlineNotification
              kind="info"
              lowContrast
              hideCloseButton
              title="No other active members"
              subtitle="Add another active roommate before reassigning this chore."
            />
          ) : (
            <Select
              id={`reassign-select-${assignment.id}`}
              labelText="Assign to"
              size="lg"
              value={selectedMemberId}
              onChange={(e) => setSelectedMemberId(e.target.value)}
            >
              {eligibleMembers.map((member) => (
                <SelectItem
                  key={member.id}
                  value={member.id}
                  text={member.nickname}
                />
              ))}
            </Select>
          )}
        </div>
      )}
    </Modal>
  );
}

export default ChoreReassignModal;
