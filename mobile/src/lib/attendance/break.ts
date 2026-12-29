import type { Today } from '@/types/api';

/**
 * How long the running break has lasted, or null when there is none. Counts from the server's clock at the last answer
 * (`fetchedAt` is when it arrived), so a phone with a wrong clock still shows the right time.
 */
export function breakElapsedMs(today: Today | undefined, fetchedAt: number, now: number): number | null {
  if (!today?.on_break || !today.break_started_at) return null;
  const atAnswer = Date.parse(today.server_time) - Date.parse(today.break_started_at);
  return Math.max(0, atAnswer) + Math.max(0, now - fetchedAt);
}
