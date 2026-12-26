import { useState } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import {
  Appliance,
  ApplianceCreate,
  ApplianceUpdate,
} from '../types';
import { ApplianceCard } from './ApplianceCard';
import { AddApplianceModal } from './AddApplianceModal';
import { formatDateTime } from '../utils/time';
import { PaperCard } from './stationery/PaperCard';
import { IdentitySticker } from './stationery/IdentitySticker';
import { Button, ErrorBanner, Modal, useToast } from './ui';
import { useApplianceHistory, useAppliances } from '../hooks/useAppliances';

export function ApplianceDashboard() {
  const {
    appliances,
    updateState,
    createAppliance,
    updateAppliance,
    resetAppliance,
  } = useAppliances();
  const { showToast } = useToast();

  const [selectedAppliance, setSelectedAppliance] = useState<Appliance | null>(null);
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [editingAppliance, setEditingAppliance] = useState<Appliance | null>(null);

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

  return (
    <div className="space-y-6">
      {/* Top Banner / Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-200/80 dark:border-slate-700/80">
        <div>
          <h2 className="text-2xl sm:text-3xl font-sans font-bold text-ink-navy dark:text-slate-100 tracking-tight">
            Appliance Status
          </h2>
          <p className="text-xs text-ink-graphite dark:text-slate-400 font-sans mt-0.5">
            Real-time status tracking for shared household machinery.
          </p>
        </div>
        <Button
          variant="primary"
          size="md"
          leftIcon={<Plus className="w-4 h-4" />}
          onClick={handleOpenAdd}
          className="self-start sm:self-center"
        >
          Add Appliance
        </Button>
      </div>

      {/* Grid of Appliances */}
      {appliances.length === 0 ? (
        <PaperCard variant="card" className="p-8 text-center border-dashed border-2 border-stone-300 dark:border-slate-700 bg-canvas-card">
          <Sparkles className="w-8 h-8 text-accent-slate mx-auto mb-2 opacity-80" />
          <p className="text-base font-sans font-bold text-ink-navy dark:text-slate-200">No appliances added yet</p>
          <p className="text-xs text-ink-muted dark:text-slate-400 mt-1 font-sans">
            Add a dishwasher, washing machine, dryer, or custom machine to start tracking!
          </p>
        </PaperCard>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {appliances.map((app) => (
            <ApplianceCard
              key={app.id}
              appliance={app}
              onUpdateState={updateState}
              onViewHistory={setSelectedAppliance}
              onEdit={handleOpenEdit}
              onReset={resetAppliance}
              onError={(msg) => showToast(msg, 'error')}
            />
          ))}
        </div>
      )}

      {/* Activity History Modal */}
      <Modal
        isOpen={Boolean(selectedAppliance)}
        onClose={() => setSelectedAppliance(null)}
        title="Activity History"
        subtitle={selectedAppliance?.name}
        size="md"
        closeLabel="Close History"
      >
        <div className="space-y-2.5 pb-4">
          {historyError ? (
            <ErrorBanner
              message={
                historyError instanceof Error
                  ? historyError.message
                  : 'Failed to load appliance history.'
              }
            />
          ) : loadingHistory ? (
            <p className="text-center font-sans text-xs text-ink-muted dark:text-slate-400 py-8">
              Loading history...
            </p>
          ) : historyLogs.length === 0 ? (
            <p className="text-center font-sans text-xs text-ink-muted dark:text-slate-400 py-8">
              No recent state changes logged.
            </p>
          ) : (
            historyLogs.map((log) => (
              <div
                key={log.id}
                className="p-3 bg-stone-50 dark:bg-[#1A2234] rounded-lg border border-border-stone dark:border-slate-700 flex items-center justify-between text-xs shadow-paper-sm"
              >
                <div>
                  <div className="font-sans font-semibold text-sm text-ink-navy dark:text-slate-100 capitalize">
                    {log.from_state.replace('_', ' ')} → {log.to_state.replace('_', ' ')}
                  </div>
                  <div className="text-ink-muted dark:text-slate-400 font-mono text-[11px] mt-0.5 tabular-nums">
                    {formatDateTime(log.created_at)}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-right">
                  {log.actor_member ? (
                    <>
                      <IdentitySticker name={log.actor_member.nickname} size="sm" />
                      <span className="font-sans font-semibold text-xs text-ink-navy dark:text-slate-200">
                        {log.actor_member.nickname}
                      </span>
                    </>
                  ) : (
                    <span className="font-sans font-semibold text-xs text-ink-muted dark:text-slate-400">
                      {log.trigger_source === 'manual' ||
                      log.trigger_source === 'reset' ||
                      log.trigger_source === 'config_reset'
                        ? 'Former Member'
                        : 'System'}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="pt-3 border-t border-border-stone dark:border-slate-600">
          <Button
            variant="secondary"
            fullWidth
            onClick={() => setSelectedAppliance(null)}
          >
            Close
          </Button>
        </div>
      </Modal>

      {/* Guided Add & Edit Appliance Modal */}
      <AddApplianceModal
        isOpen={showAddModal}
        onClose={handleCloseModal}
        onSave={handleSaveAppliance}
        appliance={editingAppliance}
      />
    </div>
  );
}

export default ApplianceDashboard;
