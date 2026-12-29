import { create, isAxiosError, type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { randomUUID } from 'expo-crypto';

import { env } from '@/config/env';
import { answered, notAnswered, waitForNetwork } from '@/lib/net/connection';
import { useAuthStore } from '@/stores/auth-store';
import type { AuthTokens, DataResponse } from '@/types/api';

import { gotNoAnswer, toApiError } from './errors';

type Tried = InternalAxiosRequestConfig & {
  _retried?: boolean;
  /** Times sent again because no answer came, and when it was first sent. */
  _again?: number;
  _since?: number;
};

const TIMEOUT_MS = 20_000;
/** The first try: a connection that died unnoticed (after sleep, or changing network) must not hold the user up. */
const FIRST_TIMEOUT_MS = 10_000;
/** Waits before sending again. A lost request is mostly a hiccup of a second or two. */
const PAUSES_MS = [500, 1_500];
/** No new try this long after the first one: then the user is told. */
const GIVE_UP_MS = 30_000;
const NETWORK_WAIT_MS = 8_000;

/**
 * Shared HTTP client (BRD 7.1): Bearer token, X-Device-Id, X-App-Version, one refresh-token rotation on 401, errors
 * normalised to ApiError. A request without an answer is sent again quietly when repeating it can do no harm.
 */
export const api = create({ baseURL: env.apiUrl, timeout: TIMEOUT_MS });

/** Bare client (no interceptors) used only for the refresh call. */
const refreshClient = create({ baseURL: env.apiUrl, timeout: TIMEOUT_MS });

/** The server recognises a repeated change and a repeated token renewal. Older servers don't say so. */
let repeatSafe = false;

/** Reading and setting something twice changes nothing. A POST needs a key and a server that knows it. */
function mayRepeat(config: InternalAxiosRequestConfig) {
  if (config.method !== 'post') return true;
  return repeatSafe && !!config.headers.get('Idempotency-Key');
}

api.interceptors.request.use((config: Tried) => {
  const { accessToken, deviceUid } = useAuthStore.getState();
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  if (deviceUid) config.headers['X-Device-Id'] = deviceUid;
  config.headers['X-App-Version'] = env.appVersion;
  config._since ??= Date.now();
  // Uploads have their own, longer time.
  if (config.timeout === TIMEOUT_MS && !config._again && mayRepeat(config)) config.timeout = FIRST_TIMEOUT_MS;
  return config;
});

let refreshing: Promise<string | null> | null = null;

/** A new access token, or null when the session is over. Throws when the server could not be asked: then it is not over. */
async function refreshAccessToken(): Promise<string | null> {
  const { refreshToken, deviceUid, setTokens, signOut } = useAuthStore.getState();
  if (!refreshToken) return null;
  for (let again = 0; ; again++) {
    try {
      // A mobile refresh token is bound to this phone: the server checks X-Device-Id here too.
      const res = await refreshClient.post<DataResponse<AuthTokens>>(
        '/auth/refresh',
        { refresh_token: refreshToken },
        { headers: deviceUid ? { 'X-Device-Id': deviceUid, 'X-App-Version': env.appVersion } : undefined, timeout: again ? TIMEOUT_MS : FIRST_TIMEOUT_MS },
      );
      await setTokens(res.data.data.access_token, res.data.data.refresh_token);
      return res.data.data.access_token;
    } catch (e) {
      if (gotNoAnswer(e) && repeatSafe && again < PAUSES_MS.length && (await waitForNetwork(NETWORK_WAIT_MS))) {
        await pause(PAUSES_MS[again]);
        continue;
      }
      const status = isAxiosError(e) ? e.response?.status : undefined;
      if (gotNoAnswer(e) || status === 429 || (status ?? 0) >= 500) throw e;
      await signOut();
      return null;
    }
  }
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms * (0.75 + Math.random() / 2)));

api.interceptors.response.use(
  (res) => {
    if (res.headers['x-repeat-safe']) repeatSafe = true;
    answered();
    return res;
  },
  async (error: AxiosError) => {
    const original = error.config as Tried | undefined;
    if (gotNoAnswer(error)) {
      const again = original?._again ?? 0;
      const early = Date.now() - (original?._since ?? 0) < GIVE_UP_MS;
      if (original && mayRepeat(original) && again < PAUSES_MS.length && early && (await waitForNetwork(NETWORK_WAIT_MS))) {
        original._again = again + 1;
        if (original.timeout === FIRST_TIMEOUT_MS) original.timeout = TIMEOUT_MS;
        await pause(PAUSES_MS[again]);
        return api(original);
      }
      // Sent only once: a single lost request says little about the connection.
      if (original && mayRepeat(original)) notAnswered();
      throw toApiError(error);
    }
    if (error.response) {
      if (error.response.headers['x-repeat-safe']) repeatSafe = true;
      answered();
    }
    const isAuthCall = /^\/auth\/(otp|refresh|logout)/.test(original?.url ?? '');
    if (error.response?.status === 401 && original && !original._retried && !isAuthCall) {
      original._retried = true;
      refreshing ??= refreshAccessToken().finally(() => (refreshing = null));
      let token: string | null;
      try {
        token = await refreshing;
      } catch (e) {
        if (gotNoAnswer(e)) notAnswered();
        throw toApiError(e);
      }
      if (token) return api(original);
    }
    throw toApiError(error);
  },
);

/** Keys of changes whose answer never came. Sending the same again, also by the user, then uses the same key. */
const open = new Map<string, { key: string; at: number }>();
const KEEP_OPEN_MS = 3_600_000;

/**
 * A POST that changes something, carried out once however often it is sent: again by itself when no answer came, or by the
 * user pressing the button again. `same` tells apart what is sent (default: the body); needed for uploads.
 */
export async function change<T>(url: string, body?: unknown, options: { same?: unknown; config?: object } = {}) {
  const action = `${url} ${JSON.stringify(options.same ?? body ?? null)}`;
  const known = open.get(action);
  const key = known && Date.now() - known.at < KEEP_OPEN_MS ? known.key : randomUUID();
  open.set(action, { key, at: Date.now() });
  const config = options.config as { headers?: object } | undefined;
  try {
    const res = await api.post<T>(url, body, { ...config, headers: { ...config?.headers, 'Idempotency-Key': key } });
    open.delete(action);
    return res;
  } catch (e) {
    if (toApiError(e).code !== 'NETWORK_ERROR') open.delete(action);
    throw e;
  }
}
