import { File, Paths } from 'expo-file-system';
import type { LocationObject } from 'expo-location';

import { distanceOutside } from '@/lib/location/presence';
import type { Ping, SiteGeofence, Today } from '@/types/api';

/**
 * Leaving the site while checked in. Between the regular pings the phone looks at its own position every
 * `CHECK_MS`, and sends a reading only when it matters:
 * - just gone out: the last reading inside and the first one outside, so the server knows when it happened;
 * - still out once the allowed time (`outside_tolerance_min`) has passed: the server then tells the admins and the employee;
 * - back inside.
 * The server decides and sends the notifications; this only makes sure it hears about the exit in time.
 */
export const CHECK_MS = 2 * 60_000;

type Watch = {
  /** One check-in at one site, up to the next break. Another one starts from nothing. */
  key: string;
  site: SiteGeofence;
  maxAccuracyM: number;
  toleranceMin: number;
};

export type WatchState = {
  /** The last reading inside the site, and whether it was sent. */
  inside?: Ping;
  insideSent?: boolean;
  /** When the first reading outside was taken. */
  outSince?: string;
  /** A reading past the allowed time was sent for this exit. */
  reported?: boolean;
};

/** `maybe-out`: outside, but the position is not exact enough to be sure. */
export type Where = 'in' | 'out' | 'maybe-out' | 'unknown';

const file = () => new File(Paths.document, 'site-watch.json');

type Saved = { watch: Watch; state: WatchState };

export async function readWatch(): Promise<Saved | null> {
  try {
    const f = file();
    return f.exists ? (JSON.parse(await f.text()) as Saved) : null;
  } catch {
    return null;
  }
}

function save(saved: Saved) {
  const f = file();
  if (!f.exists) f.create();
  f.write(JSON.stringify(saved));
}

export function clearWatch() {
  const f = file();
  if (f.exists) f.delete();
}

export async function saveWatchState(key: string, state: WatchState) {
  const saved = await readWatch();
  // Checked out (or in at another site) meanwhile: this state is about something that is over.
  if (saved?.watch.key === key) save({ watch: saved.watch, state });
}

/** What to watch today, or null: not checked in, on a break (then people may go out), on an approved trip, or a server that does not say which site. */
export function watchOf(today: Today | undefined): Watch | null {
  if (today?.state !== 'CHECKED_IN' || today.on_break || today.travel || today.limits.outside_tolerance_min === undefined) return null;
  const site = today.sites.find((s) => s.id === today.check_in_site_id);
  if (!site) return null;
  const checkIn = today.sessions?.[today.sessions.length - 1]?.check_in_at ?? today.check_in_at;
  const lastBreak = today.breaks?.[today.breaks.length - 1]?.start_at ?? '';
  return { key: `${site.id} ${checkIn} ${lastBreak}`, site, maxAccuracyM: site.max_accuracy_m ?? today.limits.max_accuracy_m, toleranceMin: today.limits.outside_tolerance_min };
}

/** Keeps what is known about the current exit when only the site or the settings changed. */
export async function setWatch(watch: Watch | null) {
  if (!watch) return clearWatch();
  const saved = await readWatch();
  save({ watch, state: saved?.watch.key === watch.key ? saved.state : {} });
}

export function whereIs(loc: LocationObject, watch: Watch, mocked: boolean): Where {
  if (mocked) return 'unknown';
  const accuracy = loc.coords.accuracy ?? Infinity;
  const outside = distanceOutside({ lat: loc.coords.latitude, lng: loc.coords.longitude }, watch.site);
  const exact = accuracy <= watch.maxAccuracyM;
  if (outside === 0) return exact ? 'in' : 'unknown';
  return exact && outside > accuracy ? 'out' : 'maybe-out';
}

/** Which readings to send for this one, and what to remember. `due`: a regular ping is due anyway. */
export function nextStep(state: WatchState, ping: Ping, where: Where, toleranceMin: number, due: boolean): { send: Ping[]; state: WatchState } {
  if (where === 'in') {
    const send = due || !!state.outSince;
    return { send: send ? [ping] : [], state: { inside: ping, insideSent: send } };
  }
  const next = { ...state };
  let send = due;
  if (where === 'out') {
    const from = state.inside?.captured_at ?? state.outSince ?? ping.captured_at;
    const tooLong = Date.parse(ping.captured_at) - Date.parse(from) > toleranceMin * 60_000;
    if (!state.outSince) {
      next.outSince = ping.captured_at;
      send = true;
    }
    if (tooLong && !state.reported) {
      next.reported = true;
      send = true;
    }
  }
  if (!send) return { send: [], state: next };
  // Without it the server would count the time outside from an older reading, and tell people too early.
  const before = state.inside && !state.insideSent ? [state.inside] : [];
  return { send: [...before, ping], state: { ...next, insideSent: true } };
}
