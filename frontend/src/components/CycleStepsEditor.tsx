import {
  Button,
  InlineNotification,
  Select,
  SelectItem,
} from '@carbon/react';
import { Add, ArrowDown, ArrowUp, TrashCan } from '@carbon/icons-react';
import { ApplianceState } from '../types';
import {
  CANONICAL_CYCLE_STATES,
  StepItem,
  makeStepItem,
} from './ApplianceIcon';
import '../styles/appliances.scss';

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
    const candidate = CANONICAL_CYCLE_STATES.find((s) => !usedStates.includes(s.id))?.id;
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
    <div className="chores-cycle-steps">
      <div className="chores-cycle-steps__header">
        <span className="chores-field-label" style={{ marginBottom: 0 }}>
          Cycle progression ({steps.length} steps)
        </span>
        {steps.length < 5 && (
          <Button
            kind="ghost"
            size="sm"
            renderIcon={Add}
            onClick={handleAddStep}
          >
            Add step
          </Button>
        )}
      </div>

      <p className="chores-cycle-steps__hint">
        The cycle progresses linearly through these steps and loops back to Step 1.
      </p>

      <div className="chores-cycle-steps__list">
        {steps.map((step, idx) => (
          <div key={step.id} className="chores-cycle-step-row">
            <span className="chores-cycle-step-row__index chores-tabular" aria-hidden="true">
              {idx + 1}
            </span>

            <div className="chores-cycle-step-row__select">
              <Select
                id={`cycle-step-${step.id}`}
                labelText={`Cycle Step ${idx + 1}`}
                hideLabel
                size="md"
                value={step.state}
                onChange={(e) => handleStepChange(idx, e.target.value as ApplianceState)}
              >
                {CANONICAL_CYCLE_STATES.map((s) => (
                  <SelectItem
                    key={s.id}
                    value={s.id}
                    text={`${s.label} — ${s.description}`}
                  />
                ))}
              </Select>
            </div>

            <div className="chores-cycle-step-row__actions">
              <Button
                hasIconOnly
                kind="ghost"
                size="sm"
                renderIcon={ArrowUp}
                iconDescription={`Move step ${idx + 1} up`}
                disabled={idx === 0}
                onClick={() => handleMoveStep(idx, 'up')}
              />
              <Button
                hasIconOnly
                kind="ghost"
                size="sm"
                renderIcon={ArrowDown}
                iconDescription={`Move step ${idx + 1} down`}
                disabled={idx === steps.length - 1}
                onClick={() => handleMoveStep(idx, 'down')}
              />
              {steps.length > 2 && (
                <Button
                  hasIconOnly
                  kind="danger--ghost"
                  size="sm"
                  renderIcon={TrashCan}
                  iconDescription={`Remove step ${idx + 1}`}
                  onClick={() => handleRemoveStep(idx)}
                />
              )}
            </div>
          </div>
        ))}
      </div>

      {hasDuplicates && (
        <InlineNotification
          kind="error"
          lowContrast
          hideCloseButton
          title="Duplicate step"
          subtitle="Each step in the cycle must use a unique state."
        />
      )}
    </div>
  );
}

export default CycleStepsEditor;
