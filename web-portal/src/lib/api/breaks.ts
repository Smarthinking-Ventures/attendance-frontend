/** Break payloads. Used by the Breaks page and the attendance day detail. */

import type { DateRangeQuery, Id, IsoDate, IsoDateTime, ListQuery, SiteRef, UserRef } from "./common";

/** One break of a day. A running break has no end and no minutes yet. */
export interface DayBreakDto {
  /** The punch that started the break. */
  id: Id;
  start_at: IsoDateTime;
  end_at: IsoDateTime | null;
  minutes: number | null;
  /** CHECK_OUT: the employee checked out without ending the break. */
  ended_by: "BREAK_IN" | "CHECK_OUT" | null;
}

/* ---------- GET /breaks  (from / to: the dates the breaks started on; default today) ---------- */

export interface BreakListQuery extends ListQuery, DateRangeQuery {
  user_id?: Id;
  site_id?: Id;
  department_id?: Id;
}

export interface BreakDto extends DayBreakDto {
  attendance_day_id: Id;
  date: IsoDate;
  user: UserRef;
  department: { id: Id; name: string } | null;
  site: SiteRef | null;
}
