import { useState } from 'react';
import { Button, Modal, Tag, Tile } from '@carbon/react';
import { Add } from '@carbon/icons-react';
import { Chore } from '../types';
import { ChoreCard } from './ChoreCard';
import { useChores } from '../hooks/useChores';
import { useToast } from './ui';
import '../styles/chores.scss';

export interface UpForGrabsPoolProps {
  onEditChore?: (chore: Chore) => void;
  onRequestDelete?: (chore: Chore) => void;
  onAddChore?: () => void;
}

export function UpForGrabsPool({
  onEditChore,
  onRequestDelete,
  onAddChore,
}: UpForGrabsPoolProps) {
  const { assignments, upForGrabs, claimChore, deleteChore } = useChores();
  const { showToast } = useToast();
  const [localDeletingChore, setLocalDeletingChore] = useState<Chore | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleDeleteRequest = (chore: Chore) => {
    if (onRequestDelete) {
      onRequestDelete(chore);
      return;
    }
    setLocalDeletingChore(chore);
  };

  const handleConfirmLocalDelete = async () => {
    if (!localDeletingChore) return;
    setDeleting(true);
    try {
      await deleteChore(localDeletingChore.id);
      setLocalDeletingChore(null);
    } catch (err: unknown) {
      setLocalDeletingChore(null);
      showToast(err instanceof Error ? err.message : 'Failed to delete chore', 'error');
    } finally {
      setDeleting(false);
    }
  };

  if (assignments.length === 0) {
    return (
      <Tile className="chores-empty-tile">
        <h3 className="chores-empty-tile__title">No chores created yet</h3>
        <p className="chores-empty-tile__copy">
          Add your first shared household chore to start tracking weekly duties and rotation buckets.
        </p>
        {onAddChore && (
          <Button kind="primary" size="lg" renderIcon={Add} onClick={onAddChore}>
            Add Chore
          </Button>
        )}
      </Tile>
    );
  }

  if (upForGrabs.length === 0) {
    return (
      <Tile className="chores-empty-tile">
        <h3 className="chores-empty-tile__title">No chores up for grabs</h3>
        <p className="chores-empty-tile__copy">
          All chores are currently assigned to active roommates.
        </p>
      </Tile>
    );
  }

  return (
    <section className="chores-section" aria-label="Up for Grabs Pool">
      <div className="chores-section__header">
        <div>
          <h3 className="chores-section__title">Up for Grabs Pool</h3>
          <p className="chores-section__subtitle">
            Open chores and duties available to be claimed by active roommates.
          </p>
        </div>
        <Tag type="cool-gray" size="sm" className="chores-tabular">
          {upForGrabs.length} available
        </Tag>
      </div>

      <div className="chores-tile-grid--chores">
        {upForGrabs.map((assignment) => (
          <ChoreCard
            key={assignment.id}
            variant="pool"
            assignment={assignment}
            onClaim={claimChore}
            onEdit={onEditChore}
            onDelete={handleDeleteRequest}
            onError={(msg) => showToast(msg, 'error')}
          />
        ))}
      </div>

      {!onRequestDelete && localDeletingChore && (
        <Modal
          open
          danger
          modalHeading="Delete Chore"
          aria-label="Delete Chore"
          primaryButtonText={deleting ? 'Deleting…' : 'Delete Chore'}
          secondaryButtonText="Cancel"
          primaryButtonDisabled={deleting}
          onRequestClose={() => setLocalDeletingChore(null)}
          onRequestSubmit={() => void handleConfirmLocalDelete()}
          size="sm"
        >
          <p>
            Are you sure you want to delete &ldquo;{localDeletingChore.title}&rdquo;?
            This will remove all associated assignments.
          </p>
        </Modal>
      )}
    </section>
  );
}

export default UpForGrabsPool;
