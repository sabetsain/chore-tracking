import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Star, Check } from 'lucide-react';
import { ChoreAssignment } from '../types';
import { Button, ErrorBanner, Modal } from './ui';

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
      isOpen={Boolean(isOpen && sourceAssignment)}
      onClose={onClose}
      title="Swap Chore Assignment"
      size="md"
      closeLabel="Close Swap Modal"
    >
      <ErrorBanner message={error} className="mb-4" />

      {sourceAssignment && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-ink-graphite dark:text-slate-400 uppercase tracking-wider mb-1 font-sans">
              Your Current Chore
            </label>
            <div className="p-3.5 bg-canvas-card dark:bg-[#1A2234] border border-border-stone dark:border-slate-700 rounded-lg shadow-paper-sm">
              <div className="flex items-center justify-between">
                <span className="font-sans font-bold text-lg text-ink-navy dark:text-slate-100">
                  {sourceAssignment.chore.title}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-100 dark:bg-slate-800 text-ink-navy dark:text-slate-200 text-xs font-sans font-bold border border-border-stone dark:border-slate-700 shadow-sm">
                  <Star className="w-3.5 h-3.5 fill-accent-slate text-accent-slate" />
                  {sourceAssignment.chore.effort_weight} pts
                </span>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-ink-graphite dark:text-slate-400 uppercase tracking-wider mb-2 font-sans">
              Select Roommate&apos;s Chore to Swap With
            </label>

            {availableTargets.length === 0 ? (
              <p className="text-xs font-sans text-ink-muted dark:text-slate-400 p-4 bg-canvas-card dark:bg-[#1A2234] rounded-lg text-center border border-dashed border-stone-300 dark:border-slate-700">
                No other pending chores available to swap with this week.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {availableTargets.map((target) => {
                  const isSelected = selectedTargetId === target.id;
                  return (
                    <button
                      type="button"
                      key={target.id}
                      onClick={() => setSelectedTargetId(target.id)}
                      className={`w-full text-left p-3 rounded-lg border cursor-pointer transition flex items-center justify-between shadow-paper-sm ${
                        isSelected
                          ? 'border-accent-slate bg-canvas-card dark:bg-[#1A2234] ring-2 ring-accent-slate/40'
                          : 'border-border-stone dark:border-slate-700 hover:border-accent-slate/50 bg-canvas-card/80 dark:bg-[#1A2234]/80'
                      }`}
                    >
                      <div>
                        <div className="font-sans font-bold text-base text-ink-navy dark:text-slate-100">
                          {target.chore.title}
                        </div>
                        <div className="text-xs text-ink-graphite dark:text-slate-400 mt-0.5 font-sans">
                          Assigned to:{' '}
                          <span className="font-sans font-semibold text-ink-navy dark:text-slate-200 text-xs">
                            {target.member ? target.member.nickname : 'Unassigned'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-100 dark:bg-slate-800 text-ink-navy dark:text-slate-200 text-xs font-sans font-bold border border-border-stone dark:border-slate-700">
                          <Star className="w-3 h-3 fill-accent-slate text-accent-slate" />
                          {target.chore.effort_weight} pts
                        </span>
                        {isSelected && (
                          <div className="w-5 h-5 rounded-full bg-accent-slate flex items-center justify-center text-white shadow-sm">
                            <Check className="w-3 h-3" />
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex gap-2 pt-3 border-t border-border-stone dark:border-slate-600">
            <Button variant="secondary" className="flex-1" onClick={onClose} disabled={loading}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              className="flex-1"
              loading={loading}
              disabled={availableTargets.length === 0}
              leftIcon={<ArrowLeftRight className="w-4 h-4" />}
            >
              {loading ? 'Swapping...' : 'Confirm Swap'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export default ChoreSwapModal;
