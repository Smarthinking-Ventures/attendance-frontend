import * as Network from 'expo-network';
import { AppState } from 'react-native';
import { create } from 'zustand';

/**
 * What the app knows about its connection. The phone's own word is only a hint: it says "not connected" for a moment
 * each time it moves between Wi-Fi and mobile data. An answer from the server is what counts.
 */
type Connection = {
  /** The phone has had no network for `SETTLE_MS`. */
  offline: boolean;
  /** Connected, but the server did not answer, also after trying again. */
  unreachable: boolean;
};

const SETTLE_MS = 3_000;

export const useConnection = create<Connection>(() => ({ offline: false, unreachable: false }));

let hasNetwork = true;
let settling: ReturnType<typeof setTimeout> | undefined;
const waiting = new Set<() => void>();

function onNetwork({ type }: Network.NetworkState) {
  // Only NONE: UNKNOWN (some VPNs) can be a working connection.
  hasNetwork = type !== Network.NetworkStateType.NONE;
  clearTimeout(settling);
  if (hasNetwork) {
    useConnection.setState({ offline: false });
    waiting.forEach((go) => go());
  } else {
    settling = setTimeout(() => useConnection.setState({ offline: true, unreachable: false }), SETTLE_MS);
  }
}

const check = () => void Network.getNetworkStateAsync().then(onNetwork, () => undefined);

Network.addNetworkStateListener(onNetwork);
AppState.addEventListener('change', (s) => {
  if (s !== 'active') return;
  // What failed in the background says nothing about now.
  useConnection.setState({ unreachable: false });
  check();
});
check();

/** The phone has no network at this moment. */
export const phoneIsOffline = () => !hasNetwork;

/** The server answered, whatever it said. */
export function answered() {
  const { offline, unreachable } = useConnection.getState();
  if (!offline && !unreachable) return;
  clearTimeout(settling);
  hasNetwork = true;
  useConnection.setState({ offline: false, unreachable: false });
}

/** No answer, also after trying again. */
export function notAnswered() {
  if (hasNetwork && AppState.currentState === 'active') useConnection.setState({ unreachable: true });
}

/** Resolves at once with a network, otherwise when it is back or after `ms`. False: still none. */
export function waitForNetwork(ms: number): Promise<boolean> {
  if (hasNetwork) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      waiting.delete(done);
      resolve(hasNetwork);
    };
    const timer = setTimeout(done, ms);
    waiting.add(done);
  });
}
