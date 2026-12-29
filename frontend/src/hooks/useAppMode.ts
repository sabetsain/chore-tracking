import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { AppMode } from '../types';

export interface UseAppModeOptions {
  onModeChange?: () => void;
}

export interface UseAppModeResult {
  appMode: AppMode;
  gitRef: string | null;
  bootId: string | null;
  isTestMode: boolean;
  isResolved: boolean;
}

const defaultReload = () => {
  if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
    window.location.reload();
  }
};

export function useAppMode(options?: UseAppModeOptions): UseAppModeResult {
  const onModeChangeRef = useRef(options?.onModeChange ?? defaultReload);
  onModeChangeRef.current = options?.onModeChange ?? defaultReload;

  const previousModeRef = useRef<AppMode | null>(null);
  const hasReloadedRef = useRef(false);
  const hasResolvedSinceMountRef = useRef(false);

  const query = useQuery({
    queryKey: ['app-meta'],
    queryFn: api.getAppMeta,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    staleTime: 0,
    retry: false,
  });

  const refetchRef = useRef(query.refetch);
  refetchRef.current = query.refetch;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleFocus = () => {
      void refetchRef.current({ cancelRefetch: false });
    };
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  const hasResolvedSinceMount =
    hasResolvedSinceMountRef.current ||
    (query.isFetchedAfterMount && query.isSuccess && Boolean(query.data));
  if (hasResolvedSinceMount) {
    hasResolvedSinceMountRef.current = true;
  }

  useEffect(() => {
    if (!hasResolvedSinceMount || !query.data) return;

    const nextMode = query.data.app_mode;
    if (previousModeRef.current === null) {
      previousModeRef.current = nextMode;
      return;
    }

    if (previousModeRef.current !== nextMode && !hasReloadedRef.current) {
      hasReloadedRef.current = true;
      previousModeRef.current = nextMode;
      onModeChangeRef.current();
    }
  }, [hasResolvedSinceMount, query.data]);

  const resolvedData = hasResolvedSinceMount ? query.data : undefined;
  const appMode: AppMode = resolvedData?.app_mode ?? 'production';
  const gitRef = resolvedData?.git_ref ?? null;
  const bootId = resolvedData?.boot_id ?? null;
  const isResolved = Boolean(resolvedData);

  return {
    appMode,
    gitRef,
    bootId,
    isTestMode: appMode === 'test',
    isResolved,
  };
}
