import React, { useState, useEffect } from 'react';
import { Clock } from 'lucide-react';
import {
  Appliance,
  ApplianceCreate,
  ApplianceState,
  ApplianceUpdate,
} from '../types';
import {
  AppliancePresetTemplate,
  CANONICAL_STATES,
  ICON_OPTIONS,
  PRESET_TEMPLATES,
  StepItem,
  makeStepItem,
} from '../utils/appliancePresets';
import { Modal, Button, ErrorBanner, FormField } from './ui';
import { CycleStepsEditor } from './CycleStepsEditor';

export { CANONICAL_STATES, ICON_OPTIONS };

export interface AddApplianceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: ApplianceCreate | ApplianceUpdate) => Promise<void>;
  appliance?: Appliance | null;
}

export function AddApplianceModal({
  isOpen,
  onClose,
  onSave,
  appliance,
}: AddApplianceModalProps) {
  const isEditing = Boolean(appliance);

  const [name, setName] = useState('');
  const [icon, setIcon] = useState('dishwasher');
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
      setIcon(appliance.type || appliance.icon || 'dishwasher');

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
      setIcon('dishwasher');
      setSteps([makeStepItem('dirty'), makeStepItem('running'), makeStepItem('needs_attention')]);
      setTimerEnabled(true);
      setDefaultTimerMinutes(60);
    }
    setError(null);
  }, [appliance, isOpen]);

  const handleApplyPreset = (preset: AppliancePresetTemplate) => {
    setIcon(preset.type);
    setSteps(preset.steps.map((s) => makeStepItem(s)));
    setTimerEnabled(preset.timerEnabled);
    setDefaultTimerMinutes(preset.defaultMinutes);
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
      await onSave(payload);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save appliance');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? 'Edit Appliance' : 'Add New Appliance'}
      subtitle={
        isEditing
          ? 'Configure machinery name, icon, and operational cycle.'
          : 'Design a tailored cycle with customized state progression.'
      }
      size="lg"
      closeLabel="Close modal"
    >
      <ErrorBanner message={error} className="mb-4" />

      <form onSubmit={handleSubmit} className="space-y-5 pr-1">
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

        <FormField id="appliance-name" label="Appliance Name" required>
          <input
            type="text"
            required
            placeholder="Appliance name (e.g. Kitchen Dishwasher, Espresso Bar)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3.5 py-2 bg-canvas-card dark:bg-[#222D42] border border-stone-300 dark:border-slate-600 rounded-lg text-sm text-ink-navy dark:text-slate-100 placeholder:text-ink-muted dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-accent-slate transition font-sans"
          />
        </FormField>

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

        <CycleStepsEditor steps={steps} onChange={setSteps} />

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
            <FormField id="default-duration-input" label="Default Duration (Minutes)">
              <input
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
            </FormField>
          )}
        </div>

        <div className="flex gap-2 pt-3 border-t border-stone-200 dark:border-slate-700">
          <Button variant="secondary" className="flex-1" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" className="flex-1" loading={submitting}>
            {submitting
              ? isEditing
                ? 'Saving...'
                : 'Adding...'
              : isEditing
              ? 'Update Appliance'
              : 'Save Appliance'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default AddApplianceModal;
