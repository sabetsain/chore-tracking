import { useEffect, useState } from 'react';
import { Modal, Button, FormField } from './ui';

export interface CycleDurationModalProps {
  isOpen: boolean;
  applianceName: string;
  defaultMinutes?: number | null;
  loading?: boolean;
  onClose: () => void;
  onConfirm: (durationMinutes: number) => Promise<void> | void;
}

export function CycleDurationModal({
  isOpen,
  applianceName,
  defaultMinutes,
  loading = false,
  onClose,
  onConfirm,
}: CycleDurationModalProps) {
  const initialDefault = defaultMinutes || 45;
  const [selectedDuration, setSelectedDuration] = useState<number>(initialDefault);
  const [customDuration, setCustomDuration] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      setSelectedDuration(defaultMinutes || 45);
      setCustomDuration('');
    }
  }, [isOpen, defaultMinutes]);

  const presetChips = [15, 30, 45, 60];
  if (defaultMinutes && !presetChips.includes(defaultMinutes)) {
    presetChips.push(defaultMinutes);
    presetChips.sort((a, b) => a - b);
  }

  const handleConfirm = async () => {
    const parsed = customDuration ? parseInt(customDuration, 10) : selectedDuration;
    if (!parsed || Number.isNaN(parsed) || parsed <= 0 || parsed > 720) return;
    await onConfirm(parsed);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Set Cycle Duration"
      subtitle={`Select run duration for ${applianceName}`}
      size="sm"
      closeLabel="Close duration picker"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {presetChips.map((mins) => {
            const isSelected = !customDuration && selectedDuration === mins;
            return (
              <button
                key={mins}
                type="button"
                onClick={() => {
                  setSelectedDuration(mins);
                  setCustomDuration('');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition border tabular-nums active:translate-y-[1px] ${
                  isSelected
                    ? 'bg-accent-slate text-white border-accent-slate shadow-sm'
                    : 'bg-canvas-card dark:bg-[#222D42] text-ink-navy dark:text-slate-200 border-stone-300 dark:border-slate-600 hover:border-accent-slate'
                }`}
              >
                {mins}m
              </button>
            );
          })}
        </div>

        <FormField id="custom-minutes-input" label="Custom Duration (Minutes)">
          <input
            type="number"
            min={1}
            max={720}
            placeholder="e.g. 50"
            value={customDuration}
            onChange={(e) => setCustomDuration(e.target.value)}
            className="w-full px-3 py-1.5 bg-canvas-card dark:bg-[#222D42] border border-stone-300 dark:border-slate-600 rounded-lg text-sm text-ink-navy dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent-slate font-mono tabular-nums"
          />
        </FormField>

        <div className="flex gap-2 pt-2">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            variant="primary"
            className="flex-1"
            loading={loading}
            onClick={handleConfirm}
          >
            {loading ? 'Starting...' : 'Start Cycle'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default CycleDurationModal;
