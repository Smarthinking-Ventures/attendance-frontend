import { QueryClient, focusManager } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';

import { ApiError } from './errors';

// Coming back to the app refreshes what is on screen, instead of waiting for the next timed refresh.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'));
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Without an answer the client has tried again already (client.ts).
      retry: (count, err) => !(err instanceof ApiError && (err.code === 'NETWORK_ERROR' || (err.status && err.status < 500))) && count < 2,
    },
    mutations: { retry: false },
  },
});
