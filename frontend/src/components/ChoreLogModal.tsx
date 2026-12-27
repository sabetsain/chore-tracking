import { useEffect, useState } from 'react';
import { InlineNotification, Modal, TextArea } from '@carbon/react';
import { ChoreAssignment } from '../types';
import '../styles/chores.scss';

export interface ChoreLogModalProps {
  isOpen?: boolean;
  assignment: ChoreAssignment | null;
  onClose: () => void;
  onSubmitLog: (assignmentId: string, note?: string) => Promise<void>;
}

export function ChoreLogModal({
  isOpen = true,
  assignment,
  onClose,
  onSubmitLog,
}: ChoreLogModalProps) {
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && assignment) {
      setNote('');
      setError(null);
    }
  }, [isOpen, assignment]);

  const handleSubmit = async () => {
    if (!assignment) return;
    setLoading(true);
    setError(null);
    try {
      await onSubmitLog(assignment.id, note.trim() || undefined);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to log chore duty');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={Boolean(isOpen && assignment)}
      hasScrollingContent
      modalHeading="Log Duty Instance"
      aria-label="Log Duty Instance"
      primaryButtonText={loading ? 'Logging…' : 'Submit Log'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={loading}
      onRequestClose={onClose}
      onRequestSubmit={() => void handleSubmit()}
      size="sm"
    >
      <div className="chores-modal-form">
        {assignment?.chore.title && (
          <p className="chores-tile__description">{assignment.chore.title}</p>
        )}
        {error && (
          <InlineNotification
            kind="error"
            lowContrast
            title="Could not log duty"
            subtitle={error}
            onCloseButtonClick={() => setError(null)}
          />
        )}

        <TextArea
          id="chore-log-note"
          labelText="Note (optional)"
          helperText="Optional details about what was done."
          placeholder="Optional note (e.g. Emptied kitchen trash and recycling bins)"
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
    </Modal>
  );
}

export default ChoreLogModal;
