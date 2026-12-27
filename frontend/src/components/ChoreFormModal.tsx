import { useEffect, useState } from 'react';
import {
  Button,
  InlineNotification,
  Modal,
  NumberInput,
  RadioButton,
  RadioButtonGroup,
  Tag,
  TextArea,
  TextInput,
} from '@carbon/react';
import { TrashCan } from '@carbon/icons-react';
import { Chore, ChoreCompletionType } from '../types';
import { formatChorePoints } from './ChoreCard';
import '../styles/chores.scss';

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
  onRequestDelete?: (chore: Chore) => void;
}

export function ChoreFormModal({
  isOpen,
  chore,
  onClose,
  onSubmit,
  onDelete,
  onRequestDelete,
}: ChoreFormModalProps) {
  const isEditing = Boolean(chore);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [effortWeight, setEffortWeight] = useState<number>(2);
  const [completionType, setCompletionType] =
    useState<ChoreCompletionType>('single_weekly');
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

  const handleSubmit = async () => {
    if (!title.trim()) {
      setError('Chore title is required.');
      return;
    }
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

  const handleDeleteClick = () => {
    if (!chore) return;
    if (onRequestDelete) {
      onClose();
      onRequestDelete(chore);
      return;
    }
    setConfirmDeleteOpen(true);
  };

  return (
    <>
      <Modal
        open={isOpen}
        hasScrollingContent
        modalHeading={isEditing ? 'Edit Chore' : 'Add New Chore'}
        aria-label={isEditing ? 'Edit Chore' : 'Add New Chore'}
        primaryButtonText={
          loading
            ? isEditing
              ? 'Saving…'
              : 'Adding…'
            : isEditing
            ? 'Save Changes'
            : 'Save Chore'
        }
        secondaryButtonText="Cancel"
        primaryButtonDisabled={loading || deleting}
        onRequestClose={onClose}
        onRequestSubmit={() => void handleSubmit()}
      >
        <div className="chores-modal-form">
          {error && (
            <InlineNotification
              kind="error"
              lowContrast
              title="Could not save chore"
              subtitle={error}
              onCloseButtonClick={() => setError(null)}
            />
          )}

          <TextInput
            id="chore-form-title"
            labelText="Chore Title"
            placeholder="e.g. Deep Clean Oven or Water Houseplants"
            size="lg"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <TextArea
            id="chore-form-description"
            labelText="Description (optional)"
            helperText="Brief instructions or checklist details for roommates."
            placeholder="Brief instructions or checklist details for roommates"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <div className="chores-effort-row">
            <NumberInput
              id="chore-form-effort"
              label="Effort Weight (1–5)"
              min={1}
              max={5}
              step={1}
              size="lg"
              value={effortWeight}
              allowEmpty={false}
              onChange={(_e, state) => {
                const numeric = Number(state.value);
                if (!Number.isNaN(numeric)) {
                  setEffortWeight(Math.min(5, Math.max(1, Math.round(numeric))));
                }
              }}
            />
            <div className="chores-effort-preview">
              <Tag type="cool-gray" size="md" className="chores-tabular">
                {formatChorePoints(effortWeight)}
              </Tag>
            </div>
          </div>

          <RadioButtonGroup
            legendText="Duty Type"
            name="chore-completion-type"
            orientation="vertical"
            valueSelected={completionType}
            onChange={(value) => {
              if (value === 'single_weekly' || value === 'continuous_duty') {
                setCompletionType(value);
              }
            }}
          >
            <RadioButton
              id="chore-type-weekly"
              value="single_weekly"
              labelText="Weekly Check-Off — Completed once per weekly rotation cycle"
            />
            <RadioButton
              id="chore-type-continuous"
              value="continuous_duty"
              labelText="Continuous Duty — Logged as ongoing tally instances (e.g. trash)"
            />
          </RadioButtonGroup>

          {isEditing && (onDelete || onRequestDelete) && (
            <div>
              <Button
                kind="danger--ghost"
                size="lg"
                className="chores-btn-full"
                disabled={deleting || loading}
                renderIcon={TrashCan}
                onClick={handleDeleteClick}
              >
                {deleting ? 'Deleting…' : 'Delete Chore'}
              </Button>
            </div>
          )}
        </div>
      </Modal>

      {isEditing && chore && onDelete && !onRequestDelete && confirmDeleteOpen && (
        <Modal
          open
          danger
          modalHeading="Delete Chore"
          aria-label="Delete Chore"
          primaryButtonText={deleting ? 'Deleting…' : 'Delete Chore'}
          secondaryButtonText="Cancel"
          primaryButtonDisabled={deleting}
          onRequestClose={() => setConfirmDeleteOpen(false)}
          onRequestSubmit={() => void handleConfirmDelete()}
          size="sm"
        >
          <p>
            Are you sure you want to delete &ldquo;{chore.title}&rdquo;? This
            will remove all associated assignments.
          </p>
        </Modal>
      )}
    </>
  );
}

export default ChoreFormModal;
