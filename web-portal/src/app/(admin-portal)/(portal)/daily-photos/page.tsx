"use client";

import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, Images, RotateCcw } from "lucide-react";

import { PageHeader } from "@/components/shared/layout/PageHeader";
import { Button, Card, EmptyState, IconButton, KeyValue, LinkButton, Modal, Pagination, PersonCell, SearchInput, Select } from "@/components/shared/ui";
import { PUNCH_TYPE_META, PunchTypeBadge, ReviewBadge } from "@/components/shared/ui/status";
import { DateRangeInput, FilterChip } from "@/components/admin-portal/attendance/controls";
import { addDays, istDate } from "@/components/admin-portal/attendance/utils";
import { LoadState } from "@/components/admin-portal/PageNotice";
import { listPhotos, listUsers, signedUrl } from "@/lib/admin-portal/api";
import type { PunchDto } from "@/lib/api";
import { cn } from "@/lib/cn";
import { fmtLongDate, fmtTime } from "@/lib/format";
import { useToday } from "@/lib/today";
import { useAsync } from "@/lib/use-async";

const PER_PAGE = 20;

/** One employee's photos of one date, in the order they were taken. */
type PhotoDay = { key: string; date: string; user: PunchDto["user"]; photos: PunchDto[] };

function groupByDay(photos: PunchDto[]): PhotoDay[] {
  const days = new Map<string, PhotoDay>();
  for (const p of photos) {
    const date = istDate(p.server_time);
    const key = `${date}/${p.user.id}`;
    const day = days.get(key) ?? { key, date, user: p.user, photos: [] };
    day.photos.push(p);
    days.set(key, day);
  }
  const list = [...days.values()];
  for (const d of list) d.photos.sort((a, b) => a.server_time.localeCompare(b.server_time));
  return list.sort((a, b) => b.date.localeCompare(a.date) || a.user.full_name.localeCompare(b.user.full_name));
}

/** The link lasts 5 minutes: a photo first shown after that asks for a new one. */
function Photo({ punch, className, lazy }: { punch: PunchDto; className?: string; lazy?: boolean }) {
  const [fresh, setFresh] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const renew = () => {
    if (fresh || !punch.selfie_key) return setFailed(true);
    signedUrl(punch.selfie_key).then(setFresh, () => setFailed(true));
  };
  if (failed) return <span className={cn("flex items-center justify-center bg-porcelain text-[12px] text-subtle", className)}>Photo not available</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- signed link to private storage, not an optimisable asset
    <img
      src={fresh ?? punch.selfie_url}
      alt={`${PUNCH_TYPE_META[punch.punch_type].label} photo of ${punch.user.full_name}, ${fmtTime(punch.server_time)}`}
      loading={lazy ? "lazy" : undefined}
      onError={renew}
      className={cn("bg-porcelain object-cover", className)}
    />
  );
}

/** Every check-in, check-out and break photo, by date and employee. */
export default function DailyPhotosPage() {
  const TODAY = useToday();
  const [userId, setUserId] = useState(useSearchParams().get("user") ?? "");
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);

  // Everyone: today. One employee: their last 30 days.
  const from = range?.from ?? (TODAY && userId ? addDays(TODAY, -29) : TODAY);
  const to = range?.to ?? TODAY;
  const { data, error, loading, reload } = useAsync(
    () => (from && to ? listPhotos({ from, to, user_id: userId || undefined }) : new Promise<PunchDto[]>(() => {})),
    [from, to, userId],
  );
  const { data: users } = useAsync(listUsers, []);
  const employees = useMemo(() => (users ?? []).filter((u) => u.isAttendanceTracked).sort((a, b) => a.fullName.localeCompare(b.fullName)), [users]);

  const days = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groupByDay((data ?? []).filter((p) => !q || `${p.user.full_name} ${p.user.employee_code}`.toLowerCase().includes(q)));
  }, [data, query]);
  const shown = useMemo(() => days.flatMap((d) => d.photos), [days]);
  const current = Math.min(page, Math.max(1, Math.ceil(days.length / PER_PAGE)));
  const pageDays = days.slice((current - 1) * PER_PAGE, current * PER_PAGE);

  const at = shown.findIndex((p) => p.id === openId);
  const open = at >= 0 ? shown[at] : null;

  const pickRange = (f: string, t: string) => {
    setRange({ from: f, to: t });
    setPage(1);
  };
  const isRange = (n: number) => !!TODAY && to === TODAY && from === addDays(TODAY, 1 - n);

  return (
    <>
      <PageHeader
        title="Daily photos"
        subtitle="The photos taken at every check-in, check-out and break, by date and employee"
        breadcrumbs={[{ label: "Attendance", href: "/attendance" }, { label: "Daily photos" }]}
      />

      <Card>
        <div className="flex flex-wrap items-center gap-3 px-4 py-4">
          <Select
            value={userId}
            onChange={(e) => {
              setUserId(e.target.value);
              setPage(1);
            }}
            className="w-60"
            aria-label="Employee"
          >
            <option value="">All employees</option>
            {employees.map((u) => (
              <option key={u.id} value={u.id}>{u.fullName} ({u.employeeCode})</option>
            ))}
          </Select>
          <DateRangeInput from={from} to={to} max={TODAY} onChange={pickRange} />
          {([[1, "Today"], [7, "7 days"], [30, "30 days"]] as const).map(([n, label]) => (
            <FilterChip key={n} active={isRange(n)} onClick={() => pickRange(addDays(TODAY, 1 - n), TODAY)}>{label}</FilterChip>
          ))}
          <SearchInput value={query} onChange={(v) => { setQuery(v); setPage(1); }} placeholder="Search name or code" className="w-full max-w-60" />
          {(userId || range || query) && (
            <Button variant="ghost" size="sm" onClick={() => { setUserId(""); setRange(null); setQuery(""); setPage(1); }}>
              <RotateCcw size={14} /> Reset
            </Button>
          )}
          <span className="ml-auto text-[13px] text-muted" aria-live="polite">
            {loading ? "Loading…" : `${shown.length} ${shown.length === 1 ? "photo" : "photos"}`}
          </span>
        </div>
      </Card>

      {error && <div className="mt-4"><LoadState loading={loading} error={error} onRetry={reload} label="the photos" /></div>}
      {!data && !error && <div className="mt-4"><LoadState loading error={null} onRetry={reload} label="the photos" /></div>}
      {data && !error && !days.length && !loading && (
        <Card className="mt-4">
          <EmptyState icon={<Images size={28} />} title="No photos" text="No check-in, check-out or break photo was taken on these dates. Old photos are deleted after the time set in Settings." />
        </Card>
      )}

      {pageDays.map((d, i) => (
        <div key={d.key}>
          {d.date !== pageDays[i - 1]?.date && <h2 className="mb-2 mt-6 text-[15px] font-semibold">{fmtLongDate(d.date)}</h2>}
          <Card className="mb-3">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <PersonCell name={d.user.full_name} sub={d.user.employee_code} size={32} href={`/users/${d.user.id}`} />
              <LinkButton href={`/attendance/${d.photos[0].attendance_day_id}`} variant="secondary" size="sm">
                <Eye size={14} /> View day
              </LinkButton>
            </div>
            <div className="flex flex-wrap gap-4 px-4 py-4">
              {d.photos.map((p) => (
                <button key={p.id} type="button" onClick={() => setOpenId(p.id)} className="group w-[132px] text-left">
                  <Photo punch={p} lazy className="h-[164px] w-[132px] rounded-[10px] ring-1 ring-line group-hover:ring-2 group-hover:ring-primary" />
                  <span className="mt-2 flex items-center justify-between gap-1">
                    <PunchTypeBadge type={p.punch_type} />
                  </span>
                  <span className="mt-1 block text-[13px] font-medium">{fmtTime(p.server_time)}</span>
                  <span className="block truncate text-[12px] text-muted">{p.site?.name ?? "–"}</span>
                </button>
              ))}
            </div>
          </Card>
        </div>
      ))}
      {days.length > PER_PAGE && <Card><Pagination page={current} pageSize={PER_PAGE} total={days.length} onPage={setPage} /></Card>}

      <Modal
        open={!!open}
        onClose={() => setOpenId(null)}
        title={open?.user.full_name}
        subtitle={open && `${open.user.employee_code} · ${fmtLongDate(istDate(open.server_time))}`}
        width={460}
      >
        {open && (
          <>
            <div className="relative">
              <Photo key={open.id} punch={open} className="h-[min(56vh,520px)] w-full rounded-[10px] !object-contain" />
              <IconButton aria-label="Previous photo" disabled={at === 0} onClick={() => setOpenId(shown[at - 1].id)} className="absolute left-2 top-1/2 bg-white/90 disabled:opacity-30">
                <ChevronLeft size={18} />
              </IconButton>
              <IconButton aria-label="Next photo" disabled={at === shown.length - 1} onClick={() => setOpenId(shown[at + 1].id)} className="absolute right-2 top-1/2 bg-white/90 disabled:opacity-30">
                <ChevronRight size={18} />
              </IconButton>
            </div>
            <div className="mt-3 divide-y divide-line">
              <KeyValue label="Taken at" value={<span className="inline-flex items-center gap-2"><PunchTypeBadge type={open.punch_type} /> {fmtTime(open.server_time)}</span>} />
              <KeyValue label="Site" value={open.site?.name ?? "–"} />
              {open.review_status !== "NONE" && <KeyValue label="Review" value={<ReviewBadge review={open.review_status} />} />}
            </div>
          </>
        )}
      </Modal>
    </>
  );
}
