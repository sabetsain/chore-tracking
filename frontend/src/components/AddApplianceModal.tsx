import React, { useState, useEffect } from 'react';
import {
  X,
  AlertCircle,
  Coffee,
  WashingMachine,
  Wind,
  CookingPot,
  Sparkles,
  Box,
  Waves,
  Zap,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Clock,
  Loader2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Appliance,
  ApplianceCreate,
  ApplianceState,
  ApplianceUpdate,
} from '../types';
import { PaperCard } from './stationery/PaperCard';
import { soundEffects } from '../utils/soundEffects';

export interface AddApplianceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: ApplianceCreate | ApplianceUpdate) => Promise<void>;
  appliance?: Appliance | null;
}

export const CANONICAL_STATES: { id: ApplianceState; label: string; description: string }[] = [
  { id: 'empty', label: 'Empty', description: 'Idle, ready to run or load' },
  { id: 'dirty', label: 'Dirty', description: 'Loaded with items awaiting run' },
  { id: 'running', label: 'Running', description: 'Active cycle operation' },
  { id: 'needs_attention', label: 'Needs Attention', description: 'Finished running, awaiting unload' },
  { id: 'clean', label: 'Clean', description: 'Sanitized and ready for use' },
];

export const ICON_OPTIONS: { id: string; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'coffee', label: 'Coffee', icon: Coffee },
  { id: 'washing machine', label: 'Washer', icon: WashingMachine },
  { id: 'dryer', label: 'Dryer', icon: Wind },
  { id: 'pot', label: 'Pot', icon: CookingPot },
  { id: 'sparkles', label: 'Sparkles', icon: Sparkles },
  { id: 'box', label: 'Box', icon: Box },
  { id: 'wind', label: 'Wind', icon: Wind },
  { id: 'waves', label: 'Waves', icon: Waves },
  { id: 'zap', label: 'Zap', icon: Zap },
];

const PRESET_TEMPLATES = [
  {
    name: 'Washer / Dryer Loop',
    icon: 'washing machine',
    steps: ['empty', 'running', 'needs_attention'] as ApplianceState[],
    timerEnabled: true,
    defaultMinutes: 45,
  },
  {
    name: 'Dishwasher Loop',
    icon: 'pot',
    steps: ['dirty', 'running', 'needs_attention'] as ApplianceState[],
    timerEnabled: true,
    defaultMinutes: 60,
  },
  {
    name: 'Sanitize / Clean Loop',
    icon: 'sparkles',
    steps: ['dirty', 'running', 'clean'] as ApplianceState[],
    timerEnabled: true,
    defaultMinutes: 30,
  },
  {
    name: 'Espresso Maker',
    icon: 'coffee',
    steps: ['empty', 'running', 'needs_attention'] as ApplianceState[],
    timerEnabled: false,
    defaultMinutes: 5,
  },
];

type StepItem = { id: string; state: ApplianceState };

let nextStepKey = 0;
function makeStepItem(state: ApplianceState): StepItem {
  nextStepKey += 1;
  return { id: `step-${nextStepKey}`, state };
}

export function AddApplianceModal({
  isOpen,
  onClose,
  onSave,
  appliance,
}: AddApplianceModalProps) {
  const isEditing = Boolean(appliance);

  const [name, setName] = useState('');
  const [icon, setIcon] = useState('pot');
  const [steps, setSteps] = useState<StepItem[]>(() => [
    makeStepItem('dirty'),
    makeStepItem('running'),
    makeStepItem('needs_attention'),
  ]);
  const [timerEnabled, setTimerEnabled] = useState(true);
  const [defaultTimerMinutes, setDefaultTimerMinutes] = useState<number | ''>(60);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (appliance) {
      setName(appliance.name);
      setIcon(appliance.type || appliance.icon || 'pot');

      const orderedSteps: ApplianceState[] = [
        appliance.state_step_1,
        appliance.state_step_2,
        appliance.state_step_3,
        appliance.state_step_4,
        appliance.state_step_5,
      ].filter(Boolean) as ApplianceState[];

      if (orderedSteps.length >= 2) {
        setSteps(orderedSteps.map((s) => makeStepItem(s)));
      } else {
        setSteps([makeStepItem('empty'), makeStepItem('running'), makeStepItem('needs_attention')]);
      }

      setTimerEnabled(Boolean(appliance.timer_enabled));
      setDefaultTimerMinutes(
        appliance.default_timer_minutes !== null && appliance.default_timer_minutes !== undefined
          ? appliance.default_timer_minutes
          : 45
      );
    } else {
      setName('');
      setIcon('pot');
      setSteps([makeStepItem('dirty'), makeStepItem('running'), makeStepItem('needs_attention')]);
      setTimerEnabled(true);
      setDefaultTimerMinutes(60);
    }
    setError(null);
  }, [appliance, isOpen]);

  const handleStepChange = (index: number, newStep: ApplianceState) => {
    const updated = [...steps];
    updated[index] = { ...updated[index], state: newStep };
    setSteps(updated);
  };

  const handleAddStep = () => {
    if (steps.length >= 5) return;
    const usedStates = steps.map((s) => s.state);
    const candidate = CANONICAL_STATES.find((s) => !usedStates.includes(s.id))?.id;
    if (!candidate) return;
    setSteps([...steps, makeStepItem(candidate)]);
  };

  const handleRemoveStep = (index: number) => {
    if (steps.length <= 2) return;
    const updated = steps.filter((_, i) => i !== index);
    setSteps(updated);
  };

  const handleMoveStep = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= steps.length) return;
    const updated = [...steps];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;
    setSteps(updated);
  };

  const handleApplyPreset = (preset: typeof PRESET_TEMPLATES[number]) => {
    setIcon(preset.icon);
    setSteps(preset.steps.map((s) => makeStepItem(s)));
    setTimerEnabled(preset.timerEnabled);
    setDefaultTimerMinutes(preset.defaultMinutes);
    soundEffects.playWoodClick();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter an appliance name.');
      return;
    }
    const stepStates = steps.map((s) => s.state);
    if (stepStates.length < 2 || stepStates.length > 5) {
      setError('Appliance lifecycle must configure between 2 and 5 steps.');
      return;
    }
    if (new Set(stepStates).size !== stepStates.length) {
      setError('Cycle steps must be unique — duplicate states are not allowed.');
      return;
    }

    setSubmitting(true);
    setError(null);

    const payload: ApplianceCreate = {
      name: trimmedName,
      type: icon,
      icon,
      cycle_steps: stepStates,
      state_step_1: stepStates[0],
      state_step_2: stepStates[1],
      state_step_3: stepStates[2] || null,
      state_step_4: stepStates[3] || null,
      state_step_5: stepStates[4] || null,
      timer_enabled: timerEnabled,
      default_timer_minutes:
        timerEnabled && defaultTimerMinutes !== '' ? Number(defaultTimerMinutes) : null,
    };

    try {
      soundEffects.playWoodClick();
      await onSave(payload);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to save appliance');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
      <motion.div
        key="add-appliance-modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      >
        <motion.div
          initial={{ scale: 0.95, opacity: 0, y: 15 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.95, opacity: 0, y: 15 }}
          transition={{ type: 'spring', stiffness: 350, damping: 25 }}
          className="relative max-w-lg w-full my-6"
        >
          <PaperCard
            variant="card"
            className="p-6 sm:p-7 shadow-paper-lifted bg-canvas-card border border-stone-300 dark:border-slate-700 max-h-[90vh] flex flex-col"
          >
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-stone-200 dark:border-slate-700 mb-4">
              <div>
                <h3 className="font-serif font-bold text-2xl text-ink-navy dark:text-slate-100">
                  {isEditing ? 'Edit Appliance' : 'Add New Appliance'}
                </h3>
                <p className="text-xs text-ink-muted dark:text-slate-400 font-sans mt-0.5">
                  {isEditing
                    ? 'Configure machinery name, icon, and operational cycle.'
                    : 'Design a tailored cycle with customized state progression.'}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink-navy dark:text-slate-400 dark:hover:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-700 transition"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-accent-crimson dark:text-red-300 text-xs flex items-center gap-2 font-sans font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5 overflow-y-auto pr-1">
              {/* Preset Shortcuts (for new appliances) */}
              {!isEditing && (
                <div>
                  <label className="block text-[11px] font-mono uppercase tracking-wider text-ink-muted dark:text-slate-400 mb-1.5">
                    Quick Templates
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {PRESET_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.name}
                        type="button"
                        onClick={() => handleApplyPreset(tpl)}
                        className="px-2.5 py-1 text-xs font-sans rounded-md bg-stone-100 dark:bg-slate-800 text-ink-graphite dark:text-slate-300 hover:bg-stone-200 dark:hover:bg-slate-700 border border-stone-200 dark:border-slate-700 transition active:translate-y-[1px]"
                      >
                        {tpl.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Name input */}
              <div>
                <label
                  htmlFor="appliance-name"
                  className="block text-xs font-semibold text-ink-navy dark:text-slate-200 mb-1 font-sans"
                >
                  Appliance Name <span className="text-red-500">*</span>
                </label>
                <input
                  id="appliance-name"
                  type="text"
                  required
                  placeholder="Appliance name (e.g. Kitchen Dishwasher, Espresso Bar)"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2 bg-canvas-card dark:bg-[#222D42] border border-stone-300 dark:border-slate-600 rounded-lg text-sm text-ink-navy dark:text-slate-100 placeholder:text-ink-muted dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent-slate transition font-sans"
                />
              </div>

              {/* Icon Picker */}
              <div>
                <label className="block text-xs font-semibold text-ink-navy dark:text-slate-200 mb-1.5 font-sans">
                  Machine Icon
                </label>
                <div className="grid grid-cols-5 sm:grid-cols-9 gap-1.5">
                  {ICON_OPTIONS.map((opt) => {
                    const IconComp = opt.icon;
                    const isSelected = icon.toLowerCase() === opt.id.toLowerCase();
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setIcon(opt.id)}
                        className={`flex flex-col items-center justify-center p-2 rounded-lg border transition text-center active:translate-y-[1px] ${
                          isSelected
                            ? 'bg-[#EAEFF5] dark:bg-[#1E293B] border-accent-slate text-accent-slate dark:text-slate-200 font-bold shadow-sm'
                            : 'bg-canvas-card dark:bg-[#222D42] border-stone-200 dark:border-slate-700 text-ink-graphite dark:text-slate-300 hover:border-accent-slate'
                        }`}
                        title={opt.label}
                        aria-label={opt.label}
                      >
                        <IconComp className="w-5 h-5 mb-0.5" />
                        <span className="text-[10px] font-sans truncate w-full">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sequential Cycle Step Builder (2 to 5 steps) */}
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
              </div>

              {/* Timer Configuration */}
              <div className="pt-2 border-t border-stone-200 dark:border-slate-700 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-accent-slate dark:text-slate-400" />
                    <div>
                      <span className="text-xs font-semibold text-ink-navy dark:text-slate-200 font-sans block">
                        Operational Countdown Timer
                      </span>
                      <span className="text-[11px] text-ink-muted dark:text-slate-400 font-sans">
                        Requires duration selection upon starting cycle.
                      </span>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    id="timer-enabled-toggle"
                    checked={timerEnabled}
                    onChange={(e) => setTimerEnabled(e.target.checked)}
                    className="w-4 h-4 rounded text-accent-slate focus:ring-accent-slate"
                    aria-label="Enable timer"
                  />
                </div>

                {timerEnabled && (
                  <div>
                    <label
                      htmlFor="default-duration-input"
                      className="block text-xs font-medium text-ink-navy dark:text-slate-200 mb-1 font-sans"
                    >
                      Default Duration (Minutes)
                    </label>
                    <input
                      id="default-duration-input"
                      type="number"
                      min={1}
                      max={720}
                      value={defaultTimerMinutes}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const parsed = parseInt(raw, 10);
                        setDefaultTimerMinutes(
                          raw === '' || Number.isNaN(parsed)
                            ? ''
                            : Math.min(720, Math.max(1, parsed))
                        );
                      }}
                      className="w-32 px-3 py-1.5 bg-canvas-card dark:bg-[#222D42] border border-stone-300 dark:border-slate-600 rounded text-sm text-ink-navy dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-accent-slate font-mono tabular-nums"
                    />
                  </div>
                )}
              </div>

              {/* Form Action Buttons */}
              <div className="flex gap-2 pt-3 border-t border-stone-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-2.5 bg-canvas-card dark:bg-[#222D42] hover:bg-stone-100 dark:hover:bg-slate-700 text-ink-graphite dark:text-slate-300 text-sm font-sans font-semibold rounded-lg border border-stone-300 dark:border-slate-600 transition active:translate-y-[1px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 bg-accent-slate hover:bg-[#1E334A] text-white text-sm font-sans font-bold rounded-lg shadow-paper-sm transition active:translate-y-[1px] disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {submitting
                      ? isEditing
                        ? 'Saving...'
                        : 'Adding...'
                      : isEditing
                      ? 'Update Appliance'
                      : 'Save Appliance'}
                  </span>
                </button>
              </div>
            </form>
          </PaperCard>
        </motion.div>
      </motion.div>
      )}
    </AnimatePresence>
  );
}

export default AddApplianceModal;
