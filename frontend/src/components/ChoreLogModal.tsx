import React, { useEffect, useState } from 'react';
import { CheckCircle } from 'lucide-react';
import { ChoreAssignment } from '../types';
import { Button, ErrorBanner, FormField, Modal } from './ui';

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
      isOpen={Boolean(isOpen && assignment)}
      onClose={onClose}
      title="Log Duty Instance"
      subtitle={assignment?.chore.title}
      size="md"
      closeLabel="Close Log Modal"
    >
      <ErrorBanner message={error} className="mb-4" />

      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField id="chore-log-note" label="Note" helperText="Optional details about what was done.">
          <textarea
            rows={3}
            placeholder="Optional note (e.g. Emptied kitchen trash and recycling bins)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-canvas-card dark:bg-[#222D42] border border-stone-300 dark:border-slate-600 rounded-lg text-sm text-ink-navy dark:text-slate-100 placeholder:text-ink-muted dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent-slate transition font-sans"
          />
        </FormField>

        <div className="flex gap-2 pt-2">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            className="flex-1"
            loading={loading}
            leftIcon={<CheckCircle className="w-4 h-4" />}
          >
            {loading ? 'Logging...' : 'Submit Log'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default ChoreLogModal;
