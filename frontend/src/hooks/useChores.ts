import { useCallback, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ChoreAssignment, ChoreCompletionType } from '../types';
import { audioService } from '../utils/audioService';
import { triggerPaperDustCelebration } from '../utils/confetti';

export interface ChoreDomain {
  assignments: ChoreAssignment[];
  upForGrabs: ChoreAssignment[];
  pendingIds: ReadonlySet<string>;
  isLoading: boolean;
  error: unknown;
  completeChore: (assignmentId: string) => Promise<void>;
  uncompleteChore: (assignmentId: string) => Promise<void>;
  unclaimChore: (assignmentId: string) => Promise<void>;
  claimChore: (assignmentId: string) => Promise<void>;
  reassignChore: (assignmentId: string, memberId: string) => Promise<void>;
  swapChores: (sourceId: string, targetId: string) => Promise<void>;
  logDuty: (assignmentId: string, note?: string) => Promise<void>;
  createChore: (data: {
    title: string;
    description?: string;
    effort_weight: number;
    completion_type: ChoreCompletionType;
  }) => Promise<void>;
  updateChore: (
    id: string,
    data: {
      title?: string;
      description?: string;
      effort_weight?: number;
      completion_type?: ChoreCompletionType;
    }
  ) => Promise<void>;
  deleteChore: (id: string) => Promise<void>;
  activateRotation: () => Promise<void>;
  deactivateRotation: () => Promise<void>;
  reshuffleRotation: () => Promise<void>;
  myPendingChoresCount: number;
}

export function useChores(weekStartDate?: string): ChoreDomain {
  const queryClient = useQueryClient();
  const { member, refreshMe } = useAuth();
  const [pendingIds, setPendingIds] = useState<Set<string>>(() => new Set());

  const trackPending = useCallback(async <T,>(id: string, fn: () => Promise<T>): Promise<T> => {
    setPendingIds((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
    try {
      return await fn();
    } finally {
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  }, []);

  const assignmentsQueryKey = weekStartDate
    ? ['chores', 'assignments', weekStartDate]
    : ['chores', 'assignments'];

  const {
    data: assignments = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: assignmentsQueryKey,
    queryFn: () => api.listAssignments(weekStartDate),
  });

  // Derive Up-for-Grabs directly from weekly assignments (matches backend get_up_for_grabs_chores)
  const upForGrabs = useMemo(
    () =>
      assignments.filter(
        (a) =>
          a.status === 'pending' &&
          (!a.member_id || (a.member != null && a.member.status === 'away'))
      ),
    [assignments]
  );

  const onRotationSuccess = useCallback(async () => {
    if (refreshMe) await refreshMe();
    queryClient.invalidateQueries({ queryKey: ['chores'] });
    queryClient.invalidateQueries({ queryKey: ['members'] });
  }, [queryClient, refreshMe]);

  const completeChoreMutation = useMutation({
    mutationFn: (assignmentId: string) => api.completeChore(assignmentId),
    onSuccess: (_, assignmentId) => {
      audioService.playClick();
      const freshAssignments =
        queryClient.getQueryData<ChoreAssignment[]>(assignmentsQueryKey) ?? [];
      queryClient.invalidateQueries({ queryKey: ['chores'] });
      if (member) {
        const remainingPending = freshAssignments.filter(
          (a) => a.member_id === member.id && a.id !== assignmentId && a.status === 'pending'
        );
        if (remainingPending.length === 0) {
          triggerPaperDustCelebration();
        }
      }
    },
  });

  const uncompleteChoreMutation = useMutation({
    mutationFn: (assignmentId: string) => api.uncompleteChore(assignmentId),
    onSuccess: () => {
      audioService.playEraser();
      queryClient.invalidateQueries({ queryKey: ['chores'] });
    },
  });

  const unclaimChoreMutation = useMutation({
    mutationFn: (assignmentId: string) => api.unclaimChore(assignmentId),
    onSuccess: () => {
      audioService.playEraser();
      queryClient.invalidateQueries({ queryKey: ['chores'] });
    },
  });

  const claimChoreMutation = useMutation({
    mutationFn: (assignmentId: string) => api.claimChore(assignmentId),
    onSuccess: () => {
      audioService.playTapePeel();
      queryClient.invalidateQueries({ queryKey: ['chores'] });
    },
  });

  const reassignChoreMutation = useMutation({
    mutationFn: ({ assignmentId, memberId }: { assignmentId: string; memberId: string }) =>
      api.reassignChore(assignmentId, memberId),
    onSuccess: () => {
      audioService.playEraser();
      queryClient.invalidateQueries({ queryKey: ['chores'] });
    },
  });

  const swapChoresMutation = useMutation({
    mutationFn: ({ sourceId, targetId }: { sourceId: string; targetId: string }) =>
      api.swapChores(sourceId, targetId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chores'] });
    },
  });

  const logDutyMutation = useMutation({
    mutationFn: ({ assignmentId, note }: { assignmentId: string; note?: string }) =>
      api.logChoreDuty(assignmentId, note),
    onSuccess: () => {
      audioService.playPencilScribble();
      queryClient.invalidateQueries({ queryKey: ['chores'] });
    },
  });

  const createChoreMutation = useMutation({
    mutationFn: (data: {
      title: string;
      description?: string;
      effort_weight: number;
      completion_type: ChoreCompletionType;
    }) => api.createChore(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chores'] });
    },
  });

  const updateChoreMutation = useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: string;
      data: {
        title?: string;
        description?: string;
        effort_weight?: number;
        completion_type?: ChoreCompletionType;
      };
    }) => api.updateChore(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['chores'] });
    },
  });

  const deleteChoreMutation = useMutation({
    mutationFn: (id: string) => api.deleteChore(id),
    onSuccess: () => {
      audioService.playEraser();
      queryClient.invalidateQueries({ queryKey: ['chores'] });
    },
  });

  const activateRotationMutation = useMutation({
    mutationFn: () => api.activateRotation(),
    onSuccess: async () => {
      audioService.playPencilScribble();
      await onRotationSuccess();
    },
  });

  const deactivateRotationMutation = useMutation({
    mutationFn: () => api.deactivateRotation(),
    onSuccess: async () => {
      audioService.playEraser();
      await onRotationSuccess();
    },
  });

  const reshuffleRotationMutation = useMutation({
    mutationFn: () => api.reshuffleRotation(),
    onSuccess: async () => {
      audioService.playPencilScribble();
      await onRotationSuccess();
    },
  });

  const myPendingChoresCount = useMemo(
    () =>
      member
        ? assignments.filter((a) => a.member_id === member.id && a.status === 'pending').length
        : 0,
    [assignments, member]
  );

  return {
    assignments,
    upForGrabs,
    pendingIds,
    isLoading,
    error,
    completeChore: (assignmentId: string) =>
      trackPending(assignmentId, async () => {
        await completeChoreMutation.mutateAsync(assignmentId);
      }),
    uncompleteChore: (assignmentId: string) =>
      trackPending(assignmentId, async () => {
        await uncompleteChoreMutation.mutateAsync(assignmentId);
      }),
    unclaimChore: (assignmentId: string) =>
      trackPending(assignmentId, async () => {
        await unclaimChoreMutation.mutateAsync(assignmentId);
      }),
    claimChore: (assignmentId: string) =>
      trackPending(assignmentId, async () => {
        await claimChoreMutation.mutateAsync(assignmentId);
      }),
    reassignChore: (assignmentId: string, memberId: string) =>
      trackPending(assignmentId, async () => {
        await reassignChoreMutation.mutateAsync({ assignmentId, memberId });
      }),
    swapChores: (sourceId: string, targetId: string) =>
      trackPending(sourceId, async () => {
        await swapChoresMutation.mutateAsync({ sourceId, targetId });
      }),
    logDuty: (assignmentId: string, note?: string) =>
      trackPending(assignmentId, async () => {
        await logDutyMutation.mutateAsync({ assignmentId, note });
      }),
    createChore: async (data) => {
      await createChoreMutation.mutateAsync(data);
    },
    updateChore: (id, data) =>
      trackPending(id, async () => {
        await updateChoreMutation.mutateAsync({ id, data });
      }),
    deleteChore: (id: string) =>
      trackPending(id, async () => {
        await deleteChoreMutation.mutateAsync(id);
      }),
    activateRotation: async () => {
      await activateRotationMutation.mutateAsync();
    },
    deactivateRotation: async () => {
      await deactivateRotationMutation.mutateAsync();
    },
    reshuffleRotation: async () => {
      await reshuffleRotationMutation.mutateAsync();
    },
    myPendingChoresCount,
  };
}

export default useChores;
