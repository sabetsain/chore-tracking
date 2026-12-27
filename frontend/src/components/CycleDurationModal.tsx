import { useEffect, useState } from 'react';
import { Button, Modal, NumberInput } from '@carbon/react';
import '../styles/appliances.scss';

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

  const parsedCustom = customDuration.trim() === '' ? null : parseInt(customDuration, 10);
  const isCustomInvalid =
    parsedCustom !== null &&
    (Number.isNaN(parsedCustom) || parsedCustom <= 0 || parsedCustom > 720);

  const handleConfirm = async () => {
    const parsed = parsedCustom !== null ? parsedCustom : selectedDuration;
    if (!parsed || Number.isNaN(parsed) || parsed <= 0 || parsed > 720) return;
    await onConfirm(parsed);
  };

  return (
    <Modal
      open={isOpen}
      onRequestClose={onClose}
      onRequestSubmit={handleConfirm}
      modalHeading="Set cycle duration"
      modalLabel={applianceName}
      primaryButtonText={loading ? 'Starting...' : 'Start Cycle'}
      secondaryButtonText="Cancel"
      primaryButtonDisabled={loading || isCustomInvalid}
      hasScrollingContent
      size="sm"
    >
      <div className="chores-duration-body">
        <div>
          <span className="chores-field-label">Quick presets</span>
          <div className="chores-duration-chips">
            {presetChips.map((mins) => {
              const isSelected = customDuration.trim() === '' && selectedDuration === mins;
              return (
                <Button
                  key={mins}
                  kind={isSelected ? 'primary' : 'tertiary'}
                  size="md"
                  className="chores-tabular"
                  onClick={() => {
                    setSelectedDuration(mins);
                    setCustomDuration('');
                  }}
                >
                  {mins}m
                </Button>
              );
            })}
          </div>
        </div>

        <NumberInput
          id="custom-minutes-input"
          label="Custom duration (minutes)"
          helperText="Enter a duration between 1 and 720 minutes."
          invalid={isCustomInvalid}
          invalidText="Duration must be between 1 and 720 minutes."
          min={1}
          max={720}
          step={1}
          allowEmpty
          value={customDuration}
          placeholder="e.g. 50"
          size="lg"
          onChange={(_event, state) => {
            const raw = state.value === '' || state.value === undefined ? '' : String(state.value);
            setCustomDuration(raw);
          }}
        />
      </div>
    </Modal>
  );
}

export default CycleDurationModal;
