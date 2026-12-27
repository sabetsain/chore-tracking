import { useEffect, useRef, useState } from 'react';
import {
  Button,
  InlineNotification,
  Modal,
  NumberInput,
  TextInput,
  Toggle,
} from '@carbon/react';
import {
  Appliance,
  ApplianceCreate,
  ApplianceState,
  ApplianceUpdate,
} from '../types';
import {
  APPLIANCE_PRESET_TEMPLATES,
  AppliancePresetTemplate,
  CARBON_APPLIANCE_ICON_OPTIONS,
  StepItem,
  makeStepItem,
} from './ApplianceIcon';
import { CycleStepsEditor } from './CycleStepsEditor';
import '../styles/appliances.scss';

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
  const lastPresetNameRef = useRef<string | null>(null);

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
      lastPresetNameRef.current = null;
    } else {
      setName('');
      setIcon('dishwasher');
      setSteps([makeStepItem('dirty'), makeStepItem('running'), makeStepItem('needs_attention')]);
      setTimerEnabled(true);
      setDefaultTimerMinutes(60);
      lastPresetNameRef.current = null;
    }
    setError(null);
  }, [appliance, isOpen]);

  const handleApplyPreset = (preset: AppliancePresetTemplate) => {
    if (!name.trim() || name === lastPresetNameRef.current) {
      setName(preset.name);
      lastPresetNameRef.current = preset.name;
    }
    setIcon(preset.type);
    setSteps(preset.steps.map((s) => makeStepItem(s)));
    setTimerEnabled(preset.timerEnabled);
    setDefaultTimerMinutes(preset.defaultMinutes);
  };

  const handleSubmit = async () => {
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

  const normalizedSelectedIcon =
    icon.toLowerCase() === 'wind' ? 'dryer' : icon.toLowerCase();

  return (
    <Modal
      open={isOpen}
      onRequestClose={onClose}
      onRequestSubmit={handleSubmit}
      modalHeading={isEditing ? 'Edit appliance' : 'Add appliance'}
      modalLabel={isEditing ? appliance?.name : 'Household appliance'}
      primaryButtonText={
        submitting
          ? isEditing
            ? 'Saving...'
            : 'Adding...'
          : isEditing
          ? 'Update appliance'
          : 'Save appliance'
      }
      secondaryButtonText="Cancel"
      primaryButtonDisabled={submitting}
      hasScrollingContent
      size="md"
    >
      <div className="chores-appliance-form">
        {error && (
          <InlineNotification
            kind="error"
            lowContrast
            hideCloseButton
            title="Could not save appliance"
            subtitle={error}
          />
        )}

        {!isEditing && (
          <div>
            <span className="chores-field-label">Quick templates</span>
            <div className="chores-preset-row">
              {APPLIANCE_PRESET_TEMPLATES.map((tpl) => (
                <Button
                  key={tpl.name}
                  kind="tertiary"
                  size="sm"
                  onClick={() => handleApplyPreset(tpl)}
                >
                  {tpl.name}
                </Button>
              ))}
            </div>
          </div>
        )}

        <TextInput
          id="appliance-name"
          labelText="Appliance name"
          placeholder="e.g. Kitchen Dishwasher, Espresso Bar"
          size="lg"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
        />

        <div>
          <span className="chores-field-label">Machine icon</span>
          <div className="chores-icon-grid" role="group" aria-label="Machine icon">
            {CARBON_APPLIANCE_ICON_OPTIONS.map((opt) => {
              const IconComp = opt.icon;
              const isSelected = normalizedSelectedIcon === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={opt.label}
                  title={opt.label}
                  onClick={() => setIcon(opt.id)}
                  className={`chores-icon-option${
                    isSelected ? ' chores-icon-option--selected' : ''
                  }`}
                >
                  <IconComp size={20} />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <CycleStepsEditor steps={steps} onChange={setSteps} />

        <div className="chores-appliance-form" style={{ gap: '0.75rem' }}>
          <Toggle
            id="timer-enabled-toggle"
            labelText="Operational countdown timer"
            labelA="Off"
            labelB="On"
            toggled={timerEnabled}
            onToggle={(checked) => setTimerEnabled(checked)}
          />

          {timerEnabled && (
            <NumberInput
              id="default-duration-input"
              label="Default duration (minutes)"
              helperText="Default run time suggested when starting a cycle."
              min={1}
              max={720}
              step={1}
              allowEmpty
              size="lg"
              value={defaultTimerMinutes}
              onChange={(_event, state) => {
                const raw = state.value === '' || state.value === undefined ? '' : String(state.value);
                if (raw === '') {
                  setDefaultTimerMinutes('');
                  return;
                }
                const parsed = parseInt(raw, 10);
                setDefaultTimerMinutes(
                  Number.isNaN(parsed) ? '' : Math.min(720, Math.max(1, parsed))
                );
              }}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}

export default AddApplianceModal;
