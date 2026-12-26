import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { Member } from '../types';

export interface UseMembersResult {
  members: Member[];
  isLoading: boolean;
  error: unknown;
}

export function useMembers(options?: { enabled?: boolean }): UseMembersResult {
  const {
    data: members = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ['members'],
    queryFn: () => api.listMembers(),
    enabled: options?.enabled ?? true,
  });

  return { members, isLoading, error };
}

export default useMembers;
