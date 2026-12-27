import { useCallback, useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import {
  Appliance,
  ApplianceCreate,
  ApplianceState,
  ApplianceStateLog,
  ApplianceUpdate,
} from '../types';
import { audioService } from '../utils/audioService';

export interface ApplianceDomain {
  appliances: Appliance[];
  pendingIds: ReadonlySet<string>;
  isLoading: boolean;
  error: unknown;
  updateState: (id: string, toState: ApplianceState, timerDurationMinutes?: number) => Promise<void>;
  createAppliance: (data: ApplianceCreate) => Promise<void>;
  updateAppliance: (id: string, data: ApplianceUpdate) => Promise<void>;
  resetAppliance: (id: string) => Promise<void>;
  deleteAppliance: (id: string) => Promise<void>;
  pendingAttentionCount: number;
}

export function useApplianceHistory(applianceId: string | null, enabled = true) {
  return useQuery<ApplianceStateLog[]>({
    queryKey: ['appliances', applianceId, 'history'],
    queryFn: () => api.getApplianceHistory(applianceId!),
    enabled: Boolean(applianceId) && enabled,
  });
}

export function useAppliances(): ApplianceDomain {
  const queryClient = useQueryClient();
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

  const { data: appliances = [], isLoading, error } = useQuery({
    queryKey: ['appliances'],
    queryFn: () => api.listAppliances(),
  });

  const updateStateMutation = useMutation({
    mutationFn: ({
      id,
      toState,
      timerDurationMinutes,
    }: {
      id: string;
      toState: ApplianceState;
      timerDurationMinutes?: number;
    }) => api.updateApplianceState(id, toState, { timerDurationMinutes }),
    onSuccess: () => {
      audioService.playStamp();
      queryClient.invalidateQueries({ queryKey: ['appliances'] });
    },
  });

  const createApplianceMutation = useMutation({
    mutationFn: (data: ApplianceCreate) => api.createAppliance(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appliances'] });
    },
  });

  const updateApplianceMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: ApplianceUpdate }) =>
      api.updateAppliance(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appliances'] });
    },
  });

  const resetApplianceMutation = useMutation({
    mutationFn: (id: string) => api.resetAppliance(id),
    onSuccess: () => {
      audioService.playEraser();
      queryClient.invalidateQueries({ queryKey: ['appliances'] });
    },
  });

  const deleteApplianceMutation = useMutation({
    mutationFn: (id: string) => api.deleteAppliance(id),
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: ['appliances', id, 'history'] });
      queryClient.invalidateQueries({ queryKey: ['appliances'] });
    },
  });

  const pendingAttentionCount = useMemo(
    () =>
      appliances.filter(
        (a) => a.current_state === 'clean_needs_emptying' || a.current_state === 'needs_attention'
      ).length,
    [appliances]
  );

  return {
    appliances,
    pendingIds,
    isLoading,
    error,
    updateState: (id: string, toState: ApplianceState, timerDurationMinutes?: number) =>
      trackPending(id, async () => {
        await updateStateMutation.mutateAsync({ id, toState, timerDurationMinutes });
      }),
    createAppliance: async (data: ApplianceCreate) => {
      await createApplianceMutation.mutateAsync(data);
    },
    updateAppliance: (id: string, data: ApplianceUpdate) =>
      trackPending(id, async () => {
        await updateApplianceMutation.mutateAsync({ id, data });
      }),
    resetAppliance: (id: string) =>
      trackPending(id, async () => {
        await resetApplianceMutation.mutateAsync(id);
      }),
    deleteAppliance: (id: string) =>
      trackPending(id, async () => {
        await deleteApplianceMutation.mutateAsync(id);
      }),
    pendingAttentionCount,
  };
}

export default useAppliances;
