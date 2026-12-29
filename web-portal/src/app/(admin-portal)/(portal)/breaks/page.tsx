"use client";

import { useEffect, useMemo, useState } from "react";
import { Coffee, Download, Eye, RotateCcw, Timer, Users } from "lucide-react";

import { PageHeader } from "@/components/shared/layout/PageHeader";
import {
  Button,
  Card,
  EmptyState,
  KpiCard,
  LinkButton,
  Pagination,
  PersonCell,
  SearchInput,
  Select,
  Table,
  Td,
  Th,
  Tr,
} from "@/components/shared/ui";
import { BreakDuration, BreakStatus } from "@/components/admin-portal/attendance/BreakParts";
import { DateRangeInput, FilterChip, PageSizeSelect, SortTh, useSort } from "@/components/admin-portal/attendance/controls";
import { compare, istDate } from "@/components/admin-portal/attendance/utils";
import { LoadState } from "@/components/admin-portal/PageNotice";
import { downloadFile, listBreaks, listUsers } from "@/lib/admin-portal/api";
import { useDeptScope } from "@/lib/admin-portal/dept-scope";
import { useRefData } from "@/lib/admin-portal/ref-data";
import { errorMessage, type BreakDto } from "@/lib/api";
import { fmtDate, fmtMinutes, fmtTime } from "@/lib/format";
import { useToday } from "@/lib/today";
import { useAsync } from "@/lib/use-async";

const REFRESH_MS = 30_000;

type SortKey = "start" | "employee" | "minutes";
const SORT_VALUE: Record<SortKey, (b: BreakDto) => string | number | null> = {
  start: (b) => b.start_at,
  employee: (b) => b.user.full_name,
  minutes: (b) => b.minutes,
};

/** Breaks: who is on break now, and the start and end of every break taken. */
export default function BreaksPage() {
  const TODAY = useToday();
  const [fromState, setFrom] = useState<string | null>(null);
  const [toState, setTo] = useState<string | null>(null);
  const from = fromState ?? TODAY;
  const to = toState ?? TODAY;
  const { data, error, loading, reload } = useAsync(
    () => (from && to ? listBreaks({ from, to }) : new Promise<BreakDto[]>(() => {})),
    [from, to],
  );
  const { sites, departments } = useRefData();
  const { data: allUsers } = useAsync(listUsers, []);
  const trackedUsers = useMemo(() => (allUsers ?? []).filter((u) => u.isAttendanceTracked), [allUsers]);
  const [deptId, setDeptId] = useDeptScope(); // shared with the top-bar department filter
  const [query, setQuery] = useState("");
  const [userId, setUserId] = useState("");
  const [siteId, setSiteId] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const { sort, onSort } = useSort<SortKey>("start");
  const [exportError, setExportError] = useState("");

  // People start and end breaks while this page is open.
  useEffect(() => {
    const id = setInterval(reload, REFRESH_MS);
    return () => clearInterval(id);
  }, [reload]);

  const matching = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data ?? []).filter(
      (b) =>
        (!userId || b.user.id === userId) &&
        (!siteId || b.site?.id === siteId) &&
        (!deptId || b.department?.id === deptId) &&
        (!q || `${b.user.full_name} ${b.user.employee_code}`.toLowerCase().includes(q)),
    );
  }, [data, query, userId, siteId, deptId]);
  const running = matching.filter((b) => !b.end_at).length;
  const people = new Set(matching.map((b) => b.user.id)).size;
  const totalMinutes = matching.reduce((sum, b) => sum + (b.minutes ?? 0), 0);

  const rows = useMemo(() => {
    const get = SORT_VALUE[sort.key];
    return matching.filter((b) => !openOnly || !b.end_at).sort((a, b) => (sort.dir === "asc" ? 1 : -1) * compare(get(a), get(b)));
  }, [matching, openOnly, sort]);
  // The list refreshes by itself and can get shorter than the page being looked at.
  const current = Math.min(page, Math.max(1, Math.ceil(rows.length / pageSize)));
  const pageRows = rows.slice((current - 1) * pageSize, current * pageSize);

  const p1 = <T,>(fn: (v: T) => void) => (v: T) => {
    fn(v);
    setPage(1);
  };
  const filtersActive = query || userId || siteId || deptId || openOnly || from !== TODAY || to !== TODAY;
  const reset = () => {
    setFrom(null);
    setTo(null);
    setQuery("");
    setUserId("");
    setSiteId("");
    setDeptId("");
    setOpenOnly(false);
    setPage(1);
  };

  /** GET /breaks/export: every break in the range for the chosen employee, site and search. */
  const exportBreaks = async () => {
    setExportError("");
    try {
      await downloadFile("/breaks/export", `breaks_${from}_${to}.xlsx`, {
        from,
        to,
        user_id: userId || undefined,
        site_id: siteId || undefined,
        department_id: deptId || undefined,
        search: query.trim() || undefined,
      });
    } catch (e) {
      setExportError(errorMessage(e, "Couldn't export breaks."));
    }
  };

  return (
    <>
      <PageHeader
        title="Breaks"
        subtitle="Who is on break now, and when every break started and ended"
        breadcrumbs={[{ label: "Attendance", href: "/attendance" }, { label: "Breaks" }]}
        actions={
          <Button onClick={exportBreaks} disabled={!matching.length}>
            <Download size={16} /> Export
          </Button>
        }
      />

      {exportError && <p role="alert" className="mb-3 text-[13px] text-danger">{exportError}</p>}
      {!data && <LoadState loading={loading || !TODAY} error={error} onRetry={reload} label="breaks" />}
      {data && error && <p role="alert" className="mb-3 text-[13px] text-danger">{errorMessage(error, "Couldn't refresh.")} Showing the last loaded breaks.</p>}

      {/* Without an answer from the server there are no numbers to show: 0 would look like a real count. */}
      {data && <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <KpiCard
          label="On break now"
          value={running}
          sub={openOnly ? "Showing only these" : "Click to show only these"}
          icon={<Coffee size={18} />}
          tone="amber"
          active={openOnly}
          onClick={() => p1(setOpenOnly)(!openOnly)}
        />
        <KpiCard label="Breaks taken" value={matching.length} sub={`By ${people} ${people === 1 ? "employee" : "employees"}`} icon={<Users size={18} />} />
        <KpiCard label="Total break time" value={fmtMinutes(totalMinutes)} sub="Finished breaks" icon={<Timer size={18} />} tone="purple" />
      </div>}

      {data && <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-4">
          <SearchInput value={query} onChange={p1(setQuery)} placeholder="Search employee name or code" className="w-full max-w-sm" />
          <DateRangeInput from={from} to={to} max={TODAY} onChange={(f, t) => { setFrom(f); setTo(t); setPage(1); }} />
        </div>
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <Select value={userId} onChange={(e) => p1(setUserId)(e.target.value)} className="w-52" aria-label="Employee">
            <option value="">All employees</option>
            {trackedUsers.map((u) => (
              <option key={u.id} value={u.id}>{u.fullName} ({u.employeeCode})</option>
            ))}
          </Select>
          <Select value={deptId} onChange={(e) => p1(setDeptId)(e.target.value)} className="w-44" aria-label="Department">
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </Select>
          <Select value={siteId} onChange={(e) => p1(setSiteId)(e.target.value)} className="w-44" aria-label="Site">
            <option value="">All sites</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
          <FilterChip active={openOnly} onClick={() => p1(setOpenOnly)(!openOnly)}>On break now</FilterChip>
          {filtersActive && (
            <Button variant="ghost" size="sm" onClick={reset}>
              <RotateCcw size={14} /> Reset
            </Button>
          )}
          <div className="ml-auto flex items-center gap-2 text-[13px] text-muted">
            {rows.length} {rows.length === 1 ? "break" : "breaks"}
            <PageSizeSelect value={pageSize} onChange={(n) => { setPageSize(n); setPage(1); }} options={[15, 30, 50]} />
          </div>
        </div>

        {!pageRows.length ? (
          <EmptyState icon={<Coffee size={28} />} title="No breaks found" text="Breaks show here as soon as an employee starts one in the app." />
        ) : (
          <Table>
            <thead>
              <tr>
                <SortTh label="Employee" sortKey="employee" sort={sort} onSort={onSort} />
                <Th>Department</Th>
                <Th>Date</Th>
                <SortTh label="Break start" sortKey="start" sort={sort} onSort={onSort} />
                <Th>Break end</Th>
                <SortTh label="Duration" sortKey="minutes" sort={sort} onSort={onSort} />
                <Th>Status</Th>
                <Th>Site</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((b) => (
                <Tr key={b.id}>
                  <Td>
                    <PersonCell name={b.user.full_name} sub={b.user.employee_code} size={30} href={`/users/${b.user.id}`} />
                  </Td>
                  <Td className="text-muted">{b.department?.name ?? "–"}</Td>
                  <Td>{fmtDate(istDate(b.start_at))}</Td>
                  <Td className="font-medium">{fmtTime(b.start_at)}</Td>
                  <Td className="font-medium">{fmtTime(b.end_at)}</Td>
                  <Td><BreakDuration value={b} /></Td>
                  <Td><BreakStatus value={b} /></Td>
                  <Td className="text-muted">{b.site?.name ?? "–"}</Td>
                  <Td className="text-right">
                    <LinkButton href={`/attendance/${b.attendance_day_id}`} variant="secondary" size="sm">
                      <Eye size={14} /> View day
                    </LinkButton>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        <Pagination page={current} pageSize={pageSize} total={rows.length} onPage={setPage} />
      </Card>}
    </>
  );
}
