import { Plus, Trash2, ArrowUp, ArrowDown } from 'lucide-react';
import { ApplianceState } from '../types';
import { CANONICAL_STATES, StepItem, makeStepItem } from '../utils/appliancePresets';

export interface CycleStepsEditorProps {
  steps: StepItem[];
  onChange: (nextSteps: StepItem[]) => void;
}

export function CycleStepsEditor({ steps, onChange }: CycleStepsEditorProps) {
  const hasDuplicates = new Set(steps.map((s) => s.state)).size !== steps.length;

  const handleStepChange = (index: number, newState: ApplianceState) => {
    const updated = [...steps];
    updated[index] = { ...updated[index], state: newState };
    onChange(updated);
  };

  const handleAddStep = () => {
    if (steps.length >= 5) return;
    const usedStates = steps.map((s) => s.state);
    const candidate = CANONICAL_STATES.find((s) => !usedStates.includes(s.id))?.id;
    if (!candidate) return;
    onChange([...steps, makeStepItem(candidate)]);
  };

  const handleRemoveStep = (index: number) => {
    if (steps.length <= 2) return;
    onChange(steps.filter((_, i) => i !== index));
  };

  const handleMoveStep = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= steps.length) return;
    const updated = [...steps];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;
    onChange(updated);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-semibold text-ink-navy dark:text-slate-200 font-sans">
          Cycle Progression ({steps.length} Steps)
        </label>
        {steps.length < 5 && (
          <button
            type="button"
            onClick={handleAddStep}
            className="inline-flex items-center gap-1 text-xs font-semibold text-accent-slate dark:text-slate-300 hover:underline"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Step</span>
          </button>
        )}
      </div>
      <p className="text-[11px] text-ink-muted dark:text-slate-400 font-sans">
        The cycle progresses linearly through these steps and loops back to Step 1.
      </p>

      <div className="space-y-2 bg-stone-50/70 dark:bg-slate-800/40 p-3 rounded-lg border border-stone-200 dark:border-slate-700">
        {steps.map((step, idx) => (
          <div
            key={step.id}
            className="flex items-center gap-2 bg-canvas-card dark:bg-[#1A2234] p-2 rounded-md border border-stone-200 dark:border-slate-700 shadow-paper-sm"
          >
            <span className="w-6 h-6 rounded-full bg-stone-200 dark:bg-slate-700 text-accent-slate dark:text-slate-200 font-mono text-xs font-bold flex items-center justify-center shrink-0">
              {idx + 1}
            </span>

            <select
              value={step.state}
              onChange={(e) => handleStepChange(idx, e.target.value as ApplianceState)}
              aria-label={`Cycle Step ${idx + 1}`}
              className="flex-1 px-2.5 py-1.5 bg-canvas-card dark:bg-[#222D42] border border-stone-300 dark:border-slate-600 rounded text-xs font-sans font-medium text-ink-navy dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-accent-slate"
            >
              {CANONICAL_STATES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} — {s.description}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => handleMoveStep(idx, 'up')}
                className="p-1 rounded text-ink-muted hover:text-ink-navy disabled:opacity-30 transition"
                title="Move up"
                aria-label={`Move step ${idx + 1} up`}
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={idx === steps.length - 1}
                onClick={() => handleMoveStep(idx, 'down')}
                className="p-1 rounded text-ink-muted hover:text-ink-navy disabled:opacity-30 transition"
                title="Move down"
                aria-label={`Move step ${idx + 1} down`}
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              {steps.length > 2 && (
                <button
                  type="button"
                  onClick={() => handleRemoveStep(idx)}
                  className="p-1 rounded text-accent-crimson hover:text-red-700 transition"
                  title="Remove step"
                  aria-label={`Remove step ${idx + 1}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {hasDuplicates && (
        <p role="alert" className="text-[11px] font-sans font-medium text-accent-crimson dark:text-red-300">
          Each step in the cycle must use a unique state.
        </p>
      )}
    </div>
  );
}

export default CycleStepsEditor;
