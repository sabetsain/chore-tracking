import React, { useEffect, useState } from 'react';
import { Check, Plus, Star, Trash2 } from 'lucide-react';
import { Chore, ChoreCompletionType } from '../types';
import { Button, ConfirmDialog, ErrorBanner, FormField, Modal } from './ui';

export interface ChoreFormPayload {
  title: string;
  description?: string;
  effort_weight: number;
  completion_type: ChoreCompletionType;
}

export interface ChoreFormModalProps {
  isOpen: boolean;
  chore?: Chore | null;
  onClose: () => void;
  onSubmit: (data: ChoreFormPayload) => Promise<void>;
  onDelete?: (choreId: string) => Promise<void>;
}

export function ChoreFormModal({
  isOpen,
  chore,
  onClose,
  onSubmit,
  onDelete,
}: ChoreFormModalProps) {
  const isEditing = Boolean(chore);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [effortWeight, setEffortWeight] = useState<number>(2);
  const [completionType, setCompletionType] = useState<ChoreCompletionType>('single_weekly');
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (chore) {
      setTitle(chore.title);
      setDescription(chore.description || '');
      setEffortWeight(chore.effort_weight);
      setCompletionType(chore.completion_type);
    } else {
      setTitle('');
      setDescription('');
      setEffortWeight(2);
      setCompletionType('single_weekly');
    }
    setError(null);
    setConfirmDeleteOpen(false);
  }, [chore, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setLoading(true);
    setError(null);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim() || undefined,
        effort_weight: effortWeight,
        completion_type: completionType,
      });
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : isEditing
          ? 'Failed to update chore'
          : 'Failed to create chore'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!chore || !onDelete) return;
    setDeleting(true);
    setError(null);
    try {
      await onDelete(chore.id);
      setConfirmDeleteOpen(false);
      onClose();
    } catch (err: unknown) {
      setConfirmDeleteOpen(false);
      setError(err instanceof Error ? err.message : 'Failed to delete chore');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={isEditing ? 'Edit Chore' : 'Add New Chore'}
        subtitle={
          isEditing
            ? 'Update chore details and effort weighting on the ledger.'
            : 'Register a shared household responsibility to the ledger.'
        }
        size="md"
        closeLabel={isEditing ? 'Close Edit Chore Modal' : 'Close Add Chore Modal'}
      >
        <ErrorBanner message={error} className="mb-4" />

        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField id="chore-form-title" label="Chore Title" required>
            <input
              type="text"
              required
              placeholder="e.g. Deep Clean Oven or Water Houseplants"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-canvas-card dark:bg-[#222D42] border border-stone-300 dark:border-slate-600 rounded-lg text-sm text-ink-navy dark:text-slate-100 placeholder:text-ink-muted dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent-slate transition font-sans"
            />
          </FormField>

          <FormField
            id="chore-form-description"
            label="Description"
            helperText="Optional brief instructions or checklist details for roommates."
          >
            <textarea
              rows={2}
              placeholder="Brief instructions or checklist details for roommates"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-canvas-card dark:bg-[#222D42] border border-stone-300 dark:border-slate-600 rounded-lg text-sm text-ink-navy dark:text-slate-100 placeholder:text-ink-muted dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent-slate transition font-sans"
            />
          </FormField>

          <div>
            <label className="block text-xs font-semibold text-ink-navy dark:text-slate-200 mb-1.5 font-sans">
              Effort Weight (1 - 5 Points)
            </label>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((pts) => {
                const isSelected = effortWeight === pts;
                return (
                  <button
                    key={pts}
                    type="button"
                    onClick={() => setEffortWeight(pts)}
                    className={`flex-1 py-2 px-1 rounded-lg text-xs font-sans font-bold border transition flex items-center justify-center gap-1 ${
                      isSelected
                        ? 'bg-accent-slate text-white border-accent-slate shadow-sm'
                        : 'bg-canvas-card dark:bg-[#222D42] border-stone-300 dark:border-slate-600 text-ink-graphite dark:text-slate-300 hover:border-accent-slate/50'
                    }`}
                  >
                    <Star
                      className={`w-3 h-3 ${isSelected ? 'fill-white text-white' : 'text-ink-muted'}`}
                    />
                    <span>
                      {pts} pt{pts > 1 ? 's' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-ink-navy dark:text-slate-200 mb-1.5 font-sans">
              Duty Type
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCompletionType('single_weekly')}
                className={`p-3 rounded-lg border text-left transition flex flex-col justify-between ${
                  completionType === 'single_weekly'
                    ? 'bg-stone-100 dark:bg-slate-800 border-accent-slate ring-1 ring-accent-slate'
                    : 'bg-canvas-card dark:bg-[#222D42] border-stone-300 dark:border-slate-600 hover:border-accent-slate/50'
                }`}
              >
                <span className="font-sans font-bold text-xs text-ink-navy dark:text-slate-100">
                  Weekly Check-Off
                </span>
                <span className="text-[11px] text-ink-muted dark:text-slate-400 mt-0.5 font-sans leading-tight">
                  Completed once per weekly rotation cycle.
                </span>
              </button>

              <button
                type="button"
                onClick={() => setCompletionType('continuous_duty')}
                className={`p-3 rounded-lg border text-left transition flex flex-col justify-between ${
                  completionType === 'continuous_duty'
                    ? 'bg-stone-100 dark:bg-slate-800 border-accent-slate ring-1 ring-accent-slate'
                    : 'bg-canvas-card dark:bg-[#222D42] border-stone-300 dark:border-slate-600 hover:border-accent-slate/50'
                }`}
              >
                <span className="font-sans font-bold text-xs text-ink-navy dark:text-slate-100">
                  Continuous Duty
                </span>
                <span className="text-[11px] text-ink-muted dark:text-slate-400 mt-0.5 font-sans leading-tight">
                  Logged as ongoing tally instances (e.g. trash).
                </span>
              </button>
            </div>
          </div>

          {isEditing && onDelete && (
            <div className="pt-2 border-t border-stone-200 dark:border-slate-700">
              <Button
                variant="destructive"
                size="sm"
                fullWidth
                disabled={deleting || loading}
                leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                onClick={() => setConfirmDeleteOpen(true)}
              >
                {deleting ? 'Deleting...' : 'Delete Chore from Ledger'}
              </Button>
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={onClose}
              disabled={loading || deleting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="flex-1"
              loading={loading}
              disabled={deleting}
              leftIcon={isEditing ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            >
              {loading
                ? isEditing
                  ? 'Saving...'
                  : 'Adding...'
                : isEditing
                ? 'Save Changes'
                : 'Save Chore'}
            </Button>
          </div>
        </form>
      </Modal>

      {isEditing && chore && (
        <ConfirmDialog
          isOpen={confirmDeleteOpen}
          onClose={() => setConfirmDeleteOpen(false)}
          onConfirm={handleConfirmDelete}
          title="Delete Chore"
          description={`Are you sure you want to delete "${chore.title}"? This will remove all associated assignments.`}
          confirmLabel="Delete Chore"
          destructive
          loading={deleting}
        />
      )}
    </>
  );
}

export default ChoreFormModal;
