import type { QueryKey } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { io } from 'socket.io-client';

import { env } from '@/config/env';
import { keys } from '@/lib/api/queries';
import { queryClient } from '@/lib/api/query-client';
import { useConnection } from '@/lib/net/connection';
import { useAuthStore } from '@/stores/auth-store';

/** What to load again for each topic the server sends. Any other topic (account, setup, a newer one) loads everything. */
const TOPICS: Record<string, readonly QueryKey[]> = {
  attendance: [keys.today, ['month'], ['day']],
  leave: [keys.leaveRequests, ['leave-balances']],
  correction: [keys.regularizations],
  travel: [keys.travel, keys.travelToday, keys.today],
  issue: [keys.issues],
  notification: [keys.notifications],
};

const URL = `${env.apiUrl.replace(/\/api\/v1$/, '')}/me`;
/** Changes made together arrive together: load once for all of them. */
const COLLECT_MS = 250;
/** Without a live connection the screens are loaded again this often; with one, only every fourth time, in case a signal got lost. */
const TICK_MS = 30_000;
/** A company-wide change, or a restarted server, reaches every open app at once: spread their requests over this time. */
const SPREAD_MS = 4_000;

/** Loads what is on screen again; the rest loads when it is opened. Signed photo links have their own timer. */
const refreshAll = (cancelRefetch = true) =>
  void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'signed-url' }, { cancelRefetch });

/**
 * Keeps every screen up to date by itself while the app is open: the server says what changed, whoever changed it, and only
 * that part is loaded again. In the background the connection is closed (pushes take over there) and coming back catches up.
 */
export function useLiveUpdates() {
  useEffect(() => {
    let usedToken: string | null = null;
    const socket = io(URL, {
      transports: ['websocket'],
      autoConnect: false,
      forceNew: true,
      reconnectionDelayMax: 15_000,
      // CloudFront's firewall answers 403 without one, and iOS sends none with a WebSocket
      extraHeaders: { 'User-Agent': `WorkTrack/${env.appVersion}` },
      auth: (send) => {
        const { accessToken, deviceUid } = useAuthStore.getState();
        usedToken = accessToken;
        send({ token: accessToken, device_id: deviceUid });
      },
    });
    const connect = () => {
      // `active`: connected, or already trying again by itself
      if (!socket.active && AppState.currentState !== 'background' && useAuthStore.getState().accessToken) socket.connect();
    };

    const topics = new Set<string>();
    let collecting: ReturnType<typeof setTimeout> | undefined;
    let spreading: ReturnType<typeof setTimeout> | undefined;
    socket.on('changed', ({ topic }: { topic: string }) => {
      if (topic === 'setup') {
        spreading ??= setTimeout(() => {
          spreading = undefined;
          refreshAll();
        }, Math.random() * SPREAD_MS);
        return;
      }
      topics.add(topic);
      collecting ??= setTimeout(() => {
        collecting = undefined;
        const changed = [...topics];
        topics.clear();
        if (changed.some((t) => !TOPICS[t])) return refreshAll();
        for (const queryKey of changed.flatMap((t) => TOPICS[t])) void queryClient.invalidateQueries({ queryKey });
      }, COLLECT_MS);
    });

    // Whatever changed while there was no connection.
    socket.on('connect', () => refreshAll(false));

    /** The server closed or refused the connection, usually because the 15-minute access token ran out. */
    const refused = () => {
      if (socket.active) return;
      if (useAuthStore.getState().accessToken !== usedToken) return connect(); // renewed in the meantime
      if (AppState.currentState !== 'background') refreshAll(); // these requests renew it; the subscription below then connects
    };
    let retrying: ReturnType<typeof setTimeout> | undefined;
    socket.on('disconnect', (reason) => {
      if (reason !== 'io server disconnect') return; // it reconnects by itself, or we closed it
      refused();
      // A server that restarts closes it too, with the token still good.
      clearTimeout(retrying);
      retrying = setTimeout(connect, 2_000 + Math.random() * SPREAD_MS);
    });
    socket.on('connect_error', refused);
    const unsubscribe = useAuthStore.subscribe((s, before) => {
      if (s.accessToken !== before.accessToken) connect();
    });

    // The connection is back: catch up now, not at the next tick.
    const back = useConnection.subscribe((s, before) => {
      if ((before.offline || before.unreachable) && !s.offline && !s.unreachable) {
        refreshAll(false);
        connect();
      }
    });

    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') connect();
      else if (state === 'background') socket.disconnect();
    });

    let ticks = 0;
    const tick = setInterval(() => {
      if (AppState.currentState === 'background') return;
      ticks += 1;
      if (!socket.connected || ticks % 4 === 0) refreshAll(false);
      connect();
    }, TICK_MS);

    connect();
    return () => {
      clearInterval(tick);
      clearTimeout(collecting);
      clearTimeout(spreading);
      clearTimeout(retrying);
      appState.remove();
      unsubscribe();
      back();
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, []);
}
