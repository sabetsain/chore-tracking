import React from 'react';
import { render, type RenderOptions } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from '../context/ThemeContext';
import { AudioProvider } from '../context/AudioContext';
import { ToastProvider } from '../components/ui';

export interface RenderWithProvidersOptions extends Omit<RenderOptions, 'wrapper'> {
  queryClient?: QueryClient;
  seedQueries?: Array<{ queryKey: readonly unknown[]; data: unknown }>;
}

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

export function renderWithProviders(
  ui: React.ReactElement,
  { queryClient, seedQueries, ...renderOptions }: RenderWithProvidersOptions = {}
) {
  const qc = queryClient ?? createTestQueryClient();
  if (seedQueries) {
    for (const entry of seedQueries) {
      qc.setQueryData(entry.queryKey, entry.data);
    }
  }

  function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <ThemeProvider>
        <AudioProvider>
          <ToastProvider>
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
          </ToastProvider>
        </AudioProvider>
      </ThemeProvider>
    );
  }

  return {
    queryClient: qc,
    ...render(ui, { wrapper: Wrapper, ...renderOptions }),
  };
}
