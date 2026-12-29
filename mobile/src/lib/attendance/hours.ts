import { breakElapsedMs } from '@/lib/attendance/break';
import type { MonthAttendance, Today } from '@/types/api';

/** Minutes worked today, without breaks and time away. Runs while checked in and stands still while on break. */
export function workedToday(today: Today | undefined, fetchedAt: number, now: number) {
  const saved = today?.worked_minutes ?? 0;
  if (today?.state !== 'CHECKED_IN' || !today.check_in_at) return saved;
  // the running break is not in break_minutes yet
  const runningBreak = Math.floor((breakElapsedMs(today, fetchedAt, now) ?? 0) / 60_000);
  return Math.max(saved, Math.round((now - +new Date(today.check_in_at)) / 60_000) - (today.break_minutes ?? 0) - runningBreak - (today.away_minutes ?? 0));
}

/** The month's worked time. The server adds a day at its check-out, so today's running time is put in here. */
export function monthHours(month: MonthAttendance, today: Today | undefined, todayMinutes: number) {
  const inMonth = !!today && today.date.startsWith(month.month);
  const others = inMonth ? month.days.filter((d) => d.date !== today.date) : month.days;
  const live = inMonth ? todayMinutes : 0;
  return {
    minutes: others.reduce((sum, d) => sum + d.worked_minutes, live),
    days: others.filter((d) => d.worked_minutes > 0).length + (live > 0 ? 1 : 0),
  };
}
