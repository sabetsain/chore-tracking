import { useMemo, useState } from 'react';
import {
  ActionableNotification,
  Button,
  Column,
  Grid,
  InlineNotification,
  Modal,
  SkeletonPlaceholder,
  SkeletonText,
  Tag,
  Tile,
} from '@carbon/react';
import { Add, Pause, Play, Shuffle } from '@carbon/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { Chore, ChoreAssignment, Member } from '../types';
import { ChoreLogModal } from './ChoreLogModal';
import { ChoreFormModal } from './ChoreFormModal';
import { ChoreSwapModal } from './ChoreSwapModal';
import { ChoreReassignModal } from './ChoreReassignModal';
import { UpForGrabsPool } from './UpForGrabsPool';
import { ChoreCard } from './ChoreCard';
import { useChores } from '../hooks/useChores';
import { useMembers } from '../hooks/useMembers';
import { useAuth } from '../context/AuthContext';
import { useToast } from './ui';
import '../styles/chores.scss';

export function ChoreDutyView() {
  const { member: currentMember, household } = useAuth();
  const queryClient = useQueryClient();
  const chores = useChores();
  const { members } = useMembers({ enabled: Boolean(currentMember && household) });
  const { showToast } = useToast();

  const [activeLogAssignment, setActiveLogAssignment] = useState<ChoreAssignment | null>(null);
  const [swapSource, setSwapSource] = useState<ChoreAssignment | null>(null);
  const [reassignTarget, setReassignTarget] = useState<ChoreAssignment | null>(null);
  const [showCreateModal, setShowCreateModal] = useState<boolean>(false);
  const [editingChore, setEditingChore] = useState<Chore | null>(null);
  const [deletingChore, setDeletingChore] = useState<Chore | null>(null);
  const [isDeletingChore, setIsDeletingChore] = useState<boolean>(false);
  const [reshuffleModalOpen, setReshuffleModalOpen] = useState<boolean>(false);
  const [rotating, setRotating] = useState<boolean>(false);

  const activeMembersList = useMemo(() => {
    const memberMap = new Map<string, Member>();
    if (members.length > 0) {
      members.forEach((m) => memberMap.set(m.id, m));
    } else {
      if (currentMember) memberMap.set(currentMember.id, currentMember);
      chores.assignments.forEach((a) => {
        if (a.member) memberMap.set(a.member.id, a.member);
      });
    }
    return Array.from(memberMap.values()).filter((m) => m.status === 'active');
  }, [members, chores.assignments, currentMember]);

  const swapTargets = useMemo(() => {
    if (!swapSource) return [];
    return chores.assignments.filter(
      (a) =>
        a.id !== swapSource.id &&
        a.status === 'pending' &&
        a.week_start_date === swapSource.week_start_date &&
        Boolean(a.member_id) &&
        a.member_id !== swapSource.member_id
    );
  }, [swapSource, chores.assignments]);

  if (!currentMember) return null;

  const isRotationActive = household?.chore_rotation_active ?? false;
  const isAway = currentMember.status === 'away';
  const myAssignments = chores.assignments.filter((a) => a.member_id === currentMember.id);

  const otherMembersMap = new Map<string, { member: Member; assignments: ChoreAssignment[] }>();
  chores.assignments.forEach((a) => {
    if (a.member_id && a.member_id !== currentMember.id && a.member) {
      if (!otherMembersMap.has(a.member_id)) {
        otherMembersMap.set(a.member_id, {
          member: a.member,
          assignments: [],
        });
      }
      otherMembersMap.get(a.member_id)!.assignments.push(a);
    }
  });

  const handleRotationAction = async (
    action: () => Promise<void>,
    fallbackMessage: string
  ) => {
    setRotating(true);
    try {
      await action();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : fallbackMessage, 'error');
    } finally {
      setRotating(false);
    }
  };

  const handleConfirmReshuffle = async () => {
    await handleRotationAction(chores.reshuffleRotation, 'Failed to reshuffle rotation');
    setReshuffleModalOpen(false);
  };

  const handleConfirmDelete = async () => {
    if (!deletingChore) return;
    setIsDeletingChore(true);
    try {
      await chores.deleteChore(deletingChore.id);
      setDeletingChore(null);
      showToast(`Deleted "${deletingChore.title}"`, 'success');
    } catch (err: unknown) {
      setDeletingChore(null);
      showToast(err instanceof Error ? err.message : 'Failed to delete chore', 'error');
    } finally {
      setIsDeletingChore(false);
    }
  };

  const handleQuickLogDuty = async (assignmentId: string) => {
    await chores.logDuty(assignmentId);
    const matched = chores.assignments.find((a) => a.id === assignmentId);
    showToast(
      matched ? `Logged "${matched.chore.title}"` : 'Logged duty instance',
      'success'
    );
  };

  const handleRetry = () => {
    void queryClient.invalidateQueries({ queryKey: ['chores'] });
  };

  const handleErrorToast = (msg: string) => showToast(msg, 'error');

  const hasError = Boolean(chores.error);
  const errorMessage =
    chores.error instanceof Error
      ? chores.error.message
      : 'Something went wrong while fetching chores.';
  const showZeroChoresEmpty =
    !chores.isLoading && !hasError && chores.assignments.length === 0;

  return (
    <Grid>
      <Column sm={4} md={8} lg={16}>
        <div className="chores-view">
          {/* Compact Carbon Toolbar */}
          <header className="chores-toolbar">
            <div className="chores-toolbar__heading-group">
              <div className="chores-toolbar__title-row">
                <h2 className="chores-toolbar__title">Weekly Chore Duties</h2>
                {isAway && (
                  <Tag type="purple" size="sm">
                    Away
                  </Tag>
                )}
              </div>
              <p className="chores-toolbar__subtitle">
                {isAway
                  ? 'You are marked Away. Your chores are available in the pool.'
                  : 'Track weekly chores and log continuous duty instances.'}
              </p>
            </div>

            <div className="chores-toolbar__actions">
              {!isRotationActive && (
                <Button
                  kind="secondary"
                  size="lg"
                  disabled={rotating}
                  renderIcon={Play}
                  onClick={() =>
                    void handleRotationAction(
                      chores.activateRotation,
                      'Failed to activate rotation'
                    )
                  }
                >
                  {rotating ? 'Starting…' : 'Start Rotation'}
                </Button>
              )}

              {isRotationActive && (
                <Button
                  kind="tertiary"
                  size="lg"
                  disabled={rotating}
                  renderIcon={Shuffle}
                  onClick={() => setReshuffleModalOpen(true)}
                >
                  Re-shuffle
                </Button>
              )}

              {isRotationActive && (
                <Button
                  kind="ghost"
                  size="lg"
                  disabled={rotating}
                  renderIcon={Pause}
                  onClick={() =>
                    void handleRotationAction(
                      chores.deactivateRotation,
                      'Failed to pause rotation'
                    )
                  }
                >
                  Pause Rotation
                </Button>
              )}

              <Button
                kind="primary"
                size="lg"
                renderIcon={Add}
                onClick={() => setShowCreateModal(true)}
              >
                Add Chore
              </Button>
            </div>
          </header>

          {/* Deduplicated Paused Rotation Notice */}
          {!isRotationActive && !chores.isLoading && (
            <InlineNotification
              kind="info"
              lowContrast
              hideCloseButton
              title="Rotation paused"
              subtitle="Chores are open in the Up for Grabs pool. Start rotation to assign balanced weekly buckets."
            />
          )}

          {/* Error State */}
          {hasError && (
            <ActionableNotification
              kind="error"
              inline
              lowContrast
              title="Could not load chores"
              subtitle={errorMessage}
              actionButtonLabel="Retry"
              onActionButtonClick={handleRetry}
            />
          )}

          {/* Loading Skeletons */}
          {chores.isLoading && (
            <div className="chores-tile-grid--chores" aria-busy="true">
              {[0, 1, 2, 3].map((idx) => (
                <Tile key={idx} className="chores-skeleton-tile">
                  <SkeletonText heading width="60%" />
                  <SkeletonText paragraph lineCount={2} />
                  <SkeletonPlaceholder style={{ width: '100%', height: '48px' }} />
                </Tile>
              ))}
            </div>
          )}

          {/* Zero Chores Empty State */}
          {showZeroChoresEmpty && (
            <Tile className="chores-empty-tile">
              <h3 className="chores-empty-tile__title">No chores created yet</h3>
              <p className="chores-empty-tile__copy">
                Create your first household chore to track weekly check-offs, continuous duties, or automatic rotation buckets.
              </p>
              <Button
                kind="primary"
                size="lg"
                renderIcon={Add}
                onClick={() => setShowCreateModal(true)}
              >
                Add Chore
              </Button>
            </Tile>
          )}

          {/* Loaded Sections */}
          {!chores.isLoading && !showZeroChoresEmpty && (
            <>
              {/* My Duties Section */}
              <section className="chores-section" aria-label={`My Duties (${currentMember.nickname})`}>
                <div className="chores-section__header">
                  <div className="chores-section__title-group">
                    <h3 className="chores-section__title">
                      My Duties ({currentMember.nickname})
                    </h3>
                  </div>
                  <Tag type="gray" size="sm" className="chores-tabular">
                    {myAssignments.filter((a) => a.status === 'completed').length} /{' '}
                    {myAssignments.length} done
                  </Tag>
                </div>

                {myAssignments.length === 0 ? (
                  <Tile className="chores-empty-tile">
                    <p className="chores-empty-tile__copy">
                      No duties assigned to you for this week.
                    </p>
                  </Tile>
                ) : (
                  <div className="chores-tile-grid--chores">
                    {myAssignments.map((assignment) => (
                      <ChoreCard
                        key={assignment.id}
                        variant="mine"
                        assignment={assignment}
                        currentMember={currentMember}
                        allMembers={activeMembersList}
                        isRotationActive={isRotationActive}
                        onComplete={chores.completeChore}
                        onUncomplete={chores.uncompleteChore}
                        onQuickLogDuty={handleQuickLogDuty}
                        onLogDuty={setActiveLogAssignment}
                        onUnclaim={chores.unclaimChore}
                        onSwap={setSwapSource}
                        onReassign={setReassignTarget}
                        onEdit={setEditingChore}
                        onDelete={setDeletingChore}
                        onError={handleErrorToast}
                      />
                    ))}
                  </div>
                )}
              </section>

              {/* Roommates' Duties Sections */}
              {Array.from(otherMembersMap.values()).map(
                ({ member, assignments: memberAssignments }) => (
                  <section
                    key={member.id}
                    className="chores-section"
                    aria-label={`${member.nickname}'s Duties`}
                  >
                    <div className="chores-section__header">
                      <div className="chores-section__title-group">
                        <h3 className="chores-section__title">
                          {member.nickname}&apos;s Duties
                        </h3>
                        {member.status === 'away' && (
                          <Tag type="purple" size="sm">
                            Away
                          </Tag>
                        )}
                      </div>
                      <Tag type="gray" size="sm" className="chores-tabular">
                        {memberAssignments.filter((a) => a.status === 'completed').length}{' '}
                        / {memberAssignments.length} done
                      </Tag>
                    </div>

                    <div className="chores-tile-grid--chores">
                      {memberAssignments.map((assignment) => (
                        <ChoreCard
                          key={assignment.id}
                          variant="roommate"
                          assignment={assignment}
                          currentMember={currentMember}
                          allMembers={activeMembersList}
                          isRotationActive={isRotationActive}
                          onQuickLogDuty={handleQuickLogDuty}
                          onLogDuty={setActiveLogAssignment}
                          onReassign={setReassignTarget}
                          onEdit={setEditingChore}
                          onDelete={setDeletingChore}
                          onError={handleErrorToast}
                        />
                      ))}
                    </div>
                  </section>
                )
              )}

              {/* Up for Grabs Pool */}
              <UpForGrabsPool
                onEditChore={setEditingChore}
                onRequestDelete={setDeletingChore}
                onAddChore={() => setShowCreateModal(true)}
              />
            </>
          )}
        </div>
      </Column>

      {/* Modals */}
      <ChoreLogModal
        isOpen={Boolean(activeLogAssignment)}
        assignment={activeLogAssignment}
        onClose={() => setActiveLogAssignment(null)}
        onSubmitLog={chores.logDuty}
      />

      <ChoreFormModal
        isOpen={showCreateModal || Boolean(editingChore)}
        chore={editingChore}
        onClose={() => {
          setShowCreateModal(false);
          setEditingChore(null);
        }}
        onSubmit={async (data) => {
          if (editingChore) {
            await chores.updateChore(editingChore.id, data);
          } else {
            await chores.createChore(data);
          }
        }}
        onRequestDelete={editingChore ? setDeletingChore : undefined}
      />

      <ChoreSwapModal
        isOpen={Boolean(swapSource)}
        sourceAssignment={swapSource}
        availableTargets={swapTargets}
        onClose={() => setSwapSource(null)}
        onSwap={async (s, t) => {
          await chores.swapChores(s, t);
          setSwapSource(null);
        }}
      />

      <ChoreReassignModal
        isOpen={Boolean(reassignTarget)}
        assignment={reassignTarget}
        allMembers={activeMembersList}
        onClose={() => setReassignTarget(null)}
        onReassign={async (assignmentId, memberId) => {
          await chores.reassignChore(assignmentId, memberId);
          setReassignTarget(null);
        }}
      />

      {/* Re-shuffle Confirmation Modal */}
      {reshuffleModalOpen && (
        <Modal
          open
          modalHeading="Re-shuffle Weekly Assignments?"
          aria-label="Re-shuffle Weekly Assignments?"
          primaryButtonText={rotating ? 'Shuffling…' : 'Confirm Re-shuffle'}
          secondaryButtonText="Cancel"
          primaryButtonDisabled={rotating}
          onRequestClose={() => setReshuffleModalOpen(false)}
          onRequestSubmit={() => void handleConfirmReshuffle()}
          size="sm"
        >
          <p>
            Current weekly chore assignments will be redistributed into balanced
            effort buckets among all active roommates.
          </p>
        </Modal>
      )}

      {/* Lifted Delete Confirmation Modal */}
      {deletingChore && (
        <Modal
          open
          danger
          modalHeading="Delete Chore"
          aria-label="Delete Chore"
          primaryButtonText={isDeletingChore ? 'Deleting…' : 'Delete Chore'}
          secondaryButtonText="Cancel"
          primaryButtonDisabled={isDeletingChore}
          onRequestClose={() => setDeletingChore(null)}
          onRequestSubmit={() => void handleConfirmDelete()}
          size="sm"
        >
          <p>
            Are you sure you want to delete &ldquo;{deletingChore.title}&rdquo;?
            This will remove all associated assignments.
          </p>
        </Modal>
      )}
    </Grid>
  );
}

export default ChoreDutyView;
