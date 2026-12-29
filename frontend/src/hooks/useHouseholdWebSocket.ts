import { useEffect, useRef } from 'react';
import { QueryClient } from '@tanstack/react-query';
import { Appliance, ChoreAssignment, WebSocketEvent } from '../types';
import { api, ApiError } from '../api/client';

const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 30000;
const MAX_BACKOFF_EXPONENT = 10;
const MAX_JITTER_MS = 500;
const HEARTBEAT_INTERVAL_MS = 30000;

const CLOSE_CODE_UNAUTHORIZED = 4001;
const CLOSE_CODE_FORBIDDEN = 4003;

interface UseHouseholdWebSocketOptions {
  householdId?: string | null;
  token?: string | null;
  enabled?: boolean;
  currentMemberId?: string | null;
  queryClient: QueryClient;
  onHouseholdChanged?: () => void;
  onUnauthorized?: () => void;
}

export function useHouseholdWebSocket({
  householdId,
  token,
  enabled,
  currentMemberId,
  queryClient,
  onHouseholdChanged,
  onUnauthorized,
}: UseHouseholdWebSocketOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heartbeatIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const hasConnectedOnceRef = useRef<boolean>(false);
  const onHouseholdChangedRef = useRef(onHouseholdChanged);
  const onUnauthorizedRef = useRef(onUnauthorized);
  const currentMemberIdRef = useRef(currentMemberId);

  onHouseholdChangedRef.current = onHouseholdChanged;
  onUnauthorizedRef.current = onUnauthorized;
  currentMemberIdRef.current = currentMemberId;

  const isEnabled = enabled ?? !!token;

  useEffect(() => {
    if (!householdId || !isEnabled) {
      hasConnectedOnceRef.current = false;
      return;
    }

    let isUnmounted = false;
    let terminalClose = false;
    let attempt = 0;
    let connectSeq = 0;

    const clearReconnectTimer = () => {
      if (reconnectTimeoutRef.current !== null) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
    };

    const clearHeartbeat = () => {
      if (heartbeatIntervalRef.current !== null) {
        clearInterval(heartbeatIntervalRef.current);
        heartbeatIntervalRef.current = null;
      }
    };

    const scheduleReconnect = () => {
      if (isUnmounted || terminalClose) return;

      clearReconnectTimer();
      const baseDelay = Math.min(
        MAX_BACKOFF_MS,
        BASE_BACKOFF_MS * Math.pow(2, Math.min(attempt, MAX_BACKOFF_EXPONENT))
      );
      const jitter = Math.floor(Math.random() * MAX_JITTER_MS);
      attempt = Math.min(attempt + 1, MAX_BACKOFF_EXPONENT);

      reconnectTimeoutRef.current = setTimeout(() => {
        reconnectTimeoutRef.current = null;
        void connect();
      }, baseDelay + jitter);
    };

    const handleApplianceEvent = (appliance: Appliance) => {
      const existing = queryClient.getQueryData<Appliance[]>(['appliances']);
      if (appliance?.id && Array.isArray(existing)) {
        queryClient.setQueryData<Appliance[]>(['appliances'], (old) => {
          if (!Array.isArray(old)) return old;
          const idx = old.findIndex((a) => a.id === appliance.id);
          if (idx === -1) return [...old, appliance];
          const next = [...old];
          next[idx] = appliance;
          return next;
        });
      } else {
        queryClient.invalidateQueries({ queryKey: ['appliances'] });
      }
    };

    const handleChoreEvent = (data: {
      action: string;
      assignment?: ChoreAssignment;
      assignments?: ChoreAssignment[];
    }) => {
      const updates: ChoreAssignment[] =
        Array.isArray(data?.assignments) && data.assignments.length > 0
          ? data.assignments
          : data?.assignment?.id
          ? [data.assignment]
          : [];

      if (data?.action === 'deleted' || updates.length === 0) {
        queryClient.invalidateQueries({ queryKey: ['chores'] });
        return;
      }

      let foundAnyCache = false;
      let missedAnyItem = false;

      queryClient.setQueriesData<ChoreAssignment[]>(
        { queryKey: ['chores', 'assignments'] },
        (old) => {
          if (!Array.isArray(old)) return old;
          foundAnyCache = true;
          const byId = new Map(updates.map((u) => [u.id, u]));
          const matchedIds = new Set<string>();
          const next = old.map((item) => {
            const replacement = byId.get(item.id);
            if (replacement) {
              matchedIds.add(item.id);
              return replacement;
            }
            return item;
          });
          if (matchedIds.size < updates.length) {
            missedAnyItem = true;
          }
          return next;
        }
      );

      if (!foundAnyCache || missedAnyItem) {
        queryClient.invalidateQueries({ queryKey: ['chores', 'assignments'] });
      }
    };

    const connect = async () => {
      if (isUnmounted || terminalClose) return;

      const mySeq = ++connectSeq;
      let ticket: string;
      try {
        const res = await api.createWsTicket();
        ticket = res.ticket;
      } catch (err) {
        if (isUnmounted || mySeq !== connectSeq) return;
        if (err instanceof ApiError && err.status === 401) {
          terminalClose = true;
          onUnauthorizedRef.current?.();
          return;
        }
        if (err instanceof ApiError && err.status === 403) {
          terminalClose = true;
          queryClient.invalidateQueries({ queryKey: ['app-meta'] });
          onHouseholdChangedRef.current?.();
          return;
        }
        scheduleReconnect();
        return;
      }

      if (isUnmounted || terminalClose || mySeq !== connectSeq) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = window.location.host;
      const wsUrl = `${protocol}//${host}/api/v1/ws/${householdId}?ticket=${encodeURIComponent(ticket)}`;

      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        if (isUnmounted || wsRef.current !== socket) return;
        attempt = 0;
        clearHeartbeat();
        heartbeatIntervalRef.current = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send('ping');
          }
        }, HEARTBEAT_INTERVAL_MS);

        if (hasConnectedOnceRef.current) {
          queryClient.invalidateQueries({ queryKey: ['appliances'] });
          queryClient.invalidateQueries({ queryKey: ['chores'] });
          queryClient.invalidateQueries({ queryKey: ['members'] });
          queryClient.invalidateQueries({ queryKey: ['app-meta'] });
          onHouseholdChangedRef.current?.();
        }
        hasConnectedOnceRef.current = true;
      };

      socket.onmessage = (event) => {
        if (event.data === 'pong') return;
        try {
          const payload = JSON.parse(event.data) as WebSocketEvent;
          switch (payload.event) {
            case 'APPLIANCE_STATE_CHANGED':
              handleApplianceEvent(payload.data);
              break;

            case 'APPLIANCE_DELETED': {
              const applianceId = payload.data?.appliance_id;
              if (applianceId) {
                queryClient.setQueryData<Appliance[]>(['appliances'], (old) =>
                  Array.isArray(old) ? old.filter((a) => a.id !== applianceId) : old
                );
                queryClient.removeQueries({
                  queryKey: ['appliances', applianceId, 'history'],
                });
              }
              break;
            }

            case 'CHORE_UPDATED':
              handleChoreEvent(payload.data);
              break;

            case 'CHORE_ROTATION_CHANGED':
              queryClient.invalidateQueries({ queryKey: ['chores'] });
              queryClient.invalidateQueries({ queryKey: ['members'] });
              onHouseholdChangedRef.current?.();
              break;

            case 'INVITE_CODE_REGENERATED':
              onHouseholdChangedRef.current?.();
              break;

            case 'MEMBER_STATUS_CHANGED': {
              queryClient.invalidateQueries({ queryKey: ['members'] });
              queryClient.invalidateQueries({ queryKey: ['chores'] });

              const data = payload.data;
              const affectedMemberId =
                'member_id' in data && data.member_id
                  ? data.member_id
                  : 'id' in data
                  ? data.id
                  : undefined;
              const action = 'action' in data ? data.action : undefined;

              if (
                action === 'deleted' &&
                currentMemberIdRef.current &&
                affectedMemberId === currentMemberIdRef.current
              ) {
                terminalClose = true;
                clearReconnectTimer();
                clearHeartbeat();
                socket.close();
                onUnauthorizedRef.current?.();
                break;
              }

              if (
                !currentMemberIdRef.current ||
                !affectedMemberId ||
                affectedMemberId === currentMemberIdRef.current
              ) {
                onHouseholdChangedRef.current?.();
              }
              break;
            }

            default:
              break;
          }
        } catch {
          // ignore non-json payload
        }
      };

      socket.onclose = (event?: { code?: number }) => {
        clearHeartbeat();
        if (isUnmounted || wsRef.current !== socket) return;

        const code = event?.code;
        if (code === CLOSE_CODE_UNAUTHORIZED) {
          terminalClose = true;
          clearReconnectTimer();
          onUnauthorizedRef.current?.();
          return;
        }
        if (code === CLOSE_CODE_FORBIDDEN) {
          terminalClose = true;
          clearReconnectTimer();
          queryClient.invalidateQueries({ queryKey: ['app-meta'] });
          onHouseholdChangedRef.current?.();
          return;
        }

        scheduleReconnect();
      };

      socket.onerror = () => {
        // Let onclose handle teardown and reconnect scheduling
      };
    };

    const reconnectImmediately = () => {
      if (isUnmounted || terminalClose) return;
      const socket = wsRef.current;
      if (!socket || socket.readyState === WebSocket.CLOSED) {
        clearReconnectTimer();
        attempt = 0;
        void connect();
      }
    };

    const handleOnline = () => {
      reconnectImmediately();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        reconnectImmediately();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    void connect();

    return () => {
      isUnmounted = true;
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearReconnectTimer();
      clearHeartbeat();
      if (wsRef.current) {
        const active = wsRef.current;
        wsRef.current = null;
        active.close();
      }
    };
  }, [householdId, isEnabled, queryClient]);

  return wsRef;
}
