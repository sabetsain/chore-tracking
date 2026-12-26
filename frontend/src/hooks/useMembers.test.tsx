import { renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { useMembers } from './useMembers';
import { api } from '../api/client';
import { createTestQueryClient } from '../test/renderWithProviders';
import { makeMember } from '../test/factories';

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      listMembers: vi.fn(),
    },
  };
});

describe('useMembers hook', () => {
  const makeWrapper = () => {
    const qc = createTestQueryClient();
    return ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches and returns household members when enabled', async () => {
    const list = [makeMember({ nickname: 'Alex' }), makeMember({ nickname: 'Sam' })];
    vi.mocked(api.listMembers).mockResolvedValueOnce(list);

    const { result } = renderHook(() => useMembers(), { wrapper: makeWrapper() });

    await waitFor(() => {
      expect(result.current.members).toHaveLength(2);
    });
    expect(api.listMembers).toHaveBeenCalledTimes(1);
  });

  it('skips fetching when enabled is false', () => {
    const { result } = renderHook(() => useMembers({ enabled: false }), {
      wrapper: makeWrapper(),
    });

    expect(result.current.members).toEqual([]);
    expect(api.listMembers).not.toHaveBeenCalled();
  });
});
