import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Column,
  Grid,
  InlineNotification,
  Modal,
  SkeletonPlaceholder,
  SkeletonText,
  Tile,
} from '@carbon/react';
import { Add } from '@carbon/icons-react';
import {
  Appliance,
  ApplianceCreate,
  ApplianceUpdate,
} from '../types';
import { ApplianceCard } from './ApplianceCard';
import { AddApplianceModal } from './AddApplianceModal';
import { formatDateTime } from '../utils/time';
import { useToast } from './ui';
import { useApplianceHistory, useAppliances } from '../hooks/useAppliances';
import '../styles/appliances.scss';

export function ApplianceDashboard() {
  const queryClient = useQueryClient();
  const {
    appliances,
    pendingIds,
    isLoading,
    error,
    updateState,
    createAppliance,
    updateAppliance,
    resetAppliance,
    deleteAppliance,
  } = useAppliances();
  const { showToast } = useToast();

  const [selectedAppliance, setSelectedAppliance] = useState<Appliance | null>(null);
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [editingAppliance, setEditingAppliance] = useState<Appliance | null>(null);
  const [resetTarget, setResetTarget] = useState<Appliance | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Appliance | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (!selectedAppliance && !resetTarget && !deleteTarget) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (selectedAppliance) {
        setSelectedAppliance(null);
      } else if (resetTarget && !confirmingReset) {
        setResetTarget(null);
      } else if (deleteTarget && !confirmingDelete) {
        setDeleteTarget(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [selectedAppliance, resetTarget, deleteTarget, confirmingReset, confirmingDelete]);

  const {
    data: historyLogs = [],
    isLoading: loadingHistory,
    error: historyError,
  } = useApplianceHistory(selectedAppliance?.id ?? null, Boolean(selectedAppliance));

  const handleOpenAdd = () => {
    setEditingAppliance(null);
    setShowAddModal(true);
  };

  const handleOpenEdit = (app: Appliance) => {
    setEditingAppliance(app);
    setShowAddModal(true);
  };

  const handleCloseModal = () => {
    setShowAddModal(false);
    setEditingAppliance(null);
  };

  const handleSaveAppliance = async (data: ApplianceCreate | ApplianceUpdate) => {
    if (editingAppliance) {
      await updateAppliance(editingAppliance.id, data);
    } else {
      await createAppliance(data as ApplianceCreate);
    }
    handleCloseModal();
  };

  const handleConfirmReset = async () => {
    if (!resetTarget) return;
    setConfirmingReset(true);
    try {
      await resetAppliance(resetTarget.id);
      setResetTarget(null);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to reset appliance cycle',
        'error'
      );
    } finally {
      setConfirmingReset(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setConfirmingDelete(true);
    try {
      await deleteAppliance(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Failed to delete appliance',
        'error'
      );
    } finally {
      setConfirmingDelete(false);
    }
  };

  const handleRetry = () => {
    queryClient.invalidateQueries({ queryKey: ['appliances'] });
  };

  return (
    <Grid>
      <Column sm={4} md={8} lg={16}>
        <div className="chores-appliances-view">
        {/* Page Header */}
        <div className="chores-appliances-header">
          <h1 className="chores-appliances-title">Appliances</h1>
          <Button
            kind="primary"
            size="lg"
            renderIcon={Add}
            onClick={handleOpenAdd}
          >
            Add Appliance
          </Button>
        </div>

        {/* Error state */}
        {Boolean(error) && (
          <div className="chores-appliances-error">
            <InlineNotification
              kind="error"
              lowContrast
              hideCloseButton
              title="Failed to load appliances"
              subtitle={error instanceof Error ? error.message : 'Please try again.'}
            />
            <Button kind="tertiary" size="sm" onClick={handleRetry}>
              Retry
            </Button>
          </div>
        )}

        {/* Loading skeletons */}
        {isLoading ? (
          <div className="chores-tile-grid--appliances" aria-label="Loading appliances">
            {[0, 1, 2].map((i) => (
              <Tile key={i} className="chores-appliance-skeleton">
                <SkeletonText heading width="60%" />
                <SkeletonText width="40%" />
                <SkeletonPlaceholder style={{ width: '100%', height: '3rem' }} />
                <SkeletonPlaceholder style={{ width: '100%', height: '3rem' }} />
              </Tile>
            ))}
          </div>
        ) : appliances.length === 0 ? (
          <Tile className="chores-appliance-empty">
            <h2 className="chores-appliance-empty__title">No appliances tracked yet</h2>
            <p className="chores-appliance-empty__subtitle">
              Add a dishwasher, washing machine, dryer, or custom appliance to start tracking.
            </p>
            <Button
              kind="primary"
              size="lg"
              renderIcon={Add}
              onClick={handleOpenAdd}
            >
              Add Appliance
            </Button>
          </Tile>
        ) : (
          <div className="chores-tile-grid--appliances">
            {appliances.map((app) => (
              <ApplianceCard
                key={app.id}
                appliance={app}
                onUpdateState={updateState}
                onViewHistory={setSelectedAppliance}
                onEdit={handleOpenEdit}
                onRequestReset={setResetTarget}
                onRequestDelete={setDeleteTarget}
                onError={(msg) => showToast(msg, 'error')}
                isBusy={pendingIds.has(app.id)}
              />
            ))}
          </div>
        )}

        {/* Activity History Modal (passiveModal) */}
        {selectedAppliance && (
          <Modal
            passiveModal
            open={Boolean(selectedAppliance)}
            onRequestClose={() => setSelectedAppliance(null)}
            modalHeading="Activity History"
            modalLabel={selectedAppliance.name}
            size="md"
          >
            {historyError ? (
              <InlineNotification
                kind="error"
                lowContrast
                hideCloseButton
                title="Failed to load history"
                subtitle={
                  historyError instanceof Error
                    ? historyError.message
                    : 'Failed to load appliance history.'
                }
              />
            ) : loadingHistory ? (
              <SkeletonText paragraph lineCount={3} />
            ) : historyLogs.length === 0 ? (
              <p className="chores-history-empty">No recent state changes logged.</p>
            ) : (
              <div className="chores-history-list">
                {historyLogs.map((log) => (
                  <div key={log.id} className="chores-history-row">
                    <div>
                      <div className="chores-history-row__transition">
                        {log.from_state.replace('_', ' ')} → {log.to_state.replace('_', ' ')}
                      </div>
                      <div className="chores-history-row__time chores-tabular">
                        {formatDateTime(log.created_at)}
                      </div>
                    </div>
                    <span className="chores-history-row__actor">
                      {log.actor_member
                        ? log.actor_member.nickname
                        : log.trigger_source === 'manual' ||
                          log.trigger_source === 'reset' ||
                          log.trigger_source === 'config_reset'
                        ? 'Former Member'
                        : 'System'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Modal>
        )}

        {/* Lifted Abort / Reset Cycle Confirmation Modal */}
        {resetTarget && (
          <Modal
            danger
            open={Boolean(resetTarget)}
            onRequestClose={() => setResetTarget(null)}
            onRequestSubmit={handleConfirmReset}
            modalHeading="Abort / Reset cycle"
            modalLabel={resetTarget.name}
            primaryButtonText={confirmingReset ? 'Resetting...' : 'Abort & Reset'}
            secondaryButtonText="Cancel"
            primaryButtonDisabled={confirmingReset}
            size="sm"
          >
            <p className="chores-confirm-copy">
              Reset <strong>{resetTarget.name}</strong> back to its initial state and cancel any active timer?
            </p>
          </Modal>
        )}

        {/* Lifted Delete Appliance Confirmation Modal */}
        {deleteTarget && (
          <Modal
            danger
            open={Boolean(deleteTarget)}
            onRequestClose={() => setDeleteTarget(null)}
            onRequestSubmit={handleConfirmDelete}
            modalHeading="Delete appliance"
            modalLabel={deleteTarget.name}
            primaryButtonText={confirmingDelete ? 'Deleting...' : 'Delete appliance'}
            secondaryButtonText="Cancel"
            primaryButtonDisabled={confirmingDelete}
            size="sm"
          >
            <p className="chores-confirm-copy">
              Permanently delete <strong>{deleteTarget.name}</strong> and its activity history? This action cannot be undone.
            </p>
          </Modal>
        )}

        {/* Guided Add & Edit Appliance Modal */}
        {showAddModal && (
          <AddApplianceModal
            isOpen={showAddModal}
            onClose={handleCloseModal}
            onSave={handleSaveAppliance}
            appliance={editingAppliance}
          />
        )}
        </div>
      </Column>
    </Grid>
  );
}

export default ApplianceDashboard;
