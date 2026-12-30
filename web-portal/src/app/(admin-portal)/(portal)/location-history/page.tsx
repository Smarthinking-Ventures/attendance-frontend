"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { MapPinOff, Maximize2, Route as RouteIcon, UsersRound } from "lucide-react";

import { PageHeader } from "@/components/shared/layout/PageHeader";
import { Button, Card, EmptyState, Input, PersonCell, SearchInput } from "@/components/shared/ui";
import { PUNCH_TYPE_META } from "@/components/shared/ui/status";
import { GeoMap, type MapFence, type MapPin } from "@/components/shared/map/GeoMap";
import { LoadState } from "@/components/admin-portal/PageNotice";
import { dayStops, gapsOf } from "@/components/admin-portal/location-history/stops";
import { getDayRoute, listAttendance } from "@/lib/admin-portal/api";
import { useRefData } from "@/lib/admin-portal/ref-data";
import type { RoutePointDto } from "@/lib/api";
import { cn } from "@/lib/cn";
import { fmtLongDate, fmtTime } from "@/lib/format";
import { useToday } from "@/lib/today";
import type { PunchType } from "@/lib/types";
import { useAsync } from "@/lib/use-async";

const REFRESH_MS = 60_000;
const PING_COLOR = "#2864c5";
const DELAYED_COLOR = "#a86a10";

const isPing = (p: RoutePointDto) => p.kind === "PING";
const colorOf = (p: RoutePointDto) => (isPing(p) ? (p.delayed ? DELAYED_COLOR : PING_COLOR) : PUNCH_TYPE_META[p.kind as PunchType].color);
const nameOf = (p: RoutePointDto) => (isPing(p) ? "Location" : PUNCH_TYPE_META[p.kind as PunchType].label);

/** Where an employee was from check-in to check-out: a dot with its time for every reading (one each 15 minutes). */
export default function LocationHistoryPage() {
  const TODAY = useToday();
  const params = useSearchParams();
  const [dateState, setDate] = useState<string | null>(params.get("date"));
  const date = dateState ?? TODAY;
  const [picked, setPicked] = useState<string | null>(params.get("user"));
  const [query, setQuery] = useState("");
  const [focus, setFocus] = useState<number | null>(null);
  const { siteById } = useRefData();

  const { data: days, error, loading, reload } = useAsync(
    () => (date ? listAttendance({ from: date, to: date }).then((rows) => ({ date, rows: rows.filter((d) => d.checkInAt) })) : new Promise<never>(() => {})),
    [date],
  );
  const everyone = useMemo(() => (days?.date === date ? [...days.rows].sort((a, b) => a.user.fullName.localeCompare(b.user.fullName)) : []), [days, date]);
  const q = query.trim().toLowerCase();
  const people = everyone.filter((d) => !q || `${d.user.fullName} ${d.user.employeeCode}`.toLowerCase().includes(q));
  const userId = picked ?? everyone[0]?.user.id ?? null;
  const day = everyone.find((d) => d.user.id === userId);

  const routeKey = userId && date ? `${userId}/${date}` : null;
  const { data: loaded, error: routeError, loading: routeLoading, reload: reloadRoute } = useAsync(
    () => (userId && routeKey ? getDayRoute(userId, date).then((r) => ({ ...r, key: routeKey })) : Promise.resolve(null)),
    [routeKey],
  );
  const route = loaded && loaded.key === routeKey ? loaded : null;

  // Today's dots keep coming in.
  useEffect(() => {
    if (!TODAY || date !== TODAY) return;
    const id = setInterval(() => {
      reload();
      reloadRoute();
    }, REFRESH_MS);
    return () => clearInterval(id);
  }, [TODAY, date, reload, reloadRoute]);

  const readings = useMemo(() => route?.readings ?? [], [route]);
  const gaps = useMemo(() => gapsOf(readings, route?.ping_interval_min ?? 15), [readings, route]);
  const tags = useMemo(() => dayStops(readings, (p) => fmtTime(p.at)), [readings]);
  const placed = readings.filter((p) => p.latitude != null && p.longitude != null);

  const pins: MapPin[] = readings.flatMap((p, i) =>
    p.latitude == null || p.longitude == null
      ? []
      : [{
          id: String(i),
          position: { lat: p.latitude, lng: p.longitude },
          color: colorOf(p),
          radius: i === focus ? 12 : isPing(p) ? 6 : 9,
          accuracyM: i === focus ? p.accuracy_m : null,
          tag: focus === null ? tags.get(i) : i === focus ? [fmtTime(p.at)] : undefined,
          label: `${nameOf(p)} · ${fmtTime(p.at)}${p.battery_pct != null ? ` · battery ${p.battery_pct}%` : ""}${p.delayed ? " · sent later (no network)" : ""}`,
        }],
  );
  const site = siteById(day?.checkInSiteId);
  const fences: MapFence[] = site ? [{ id: site.id, name: site.name, type: site.geofenceType, center: site.center, radiusM: site.radiusM, polygon: site.polygon, fit: !placed.length }] : [];
  const focused = focus !== null ? pins.find((p) => p.id === String(focus)) : undefined;

  const choose = (id: string) => {
    setPicked(id);
    setFocus(null);
  };

  return (
    <>
      <PageHeader
        title="Location history"
        subtitle="Where each employee was from check-in to check-out, one dot about every 15 minutes"
        breadcrumbs={[{ label: "Attendance", href: "/attendance" }, { label: "Location history" }]}
        actions={
          <Input
            type="date"
            aria-label="Date"
            value={date}
            max={TODAY}
            onChange={(e) => {
              if (!e.target.value) return;
              setDate(e.target.value);
              setFocus(null);
            }}
            className="w-44"
          />
        }
      />

      {error && <LoadState loading={loading} error={error} onRetry={reload} label="the employees of this day" />}
      {!error && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[240px_minmax(0,1fr)] min-[87.5rem]:grid-cols-[240px_minmax(0,1fr)_280px]">
          {/* Employees who checked in that day */}
          <Card className="flex max-h-[640px] flex-col lg:h-[640px]">
            <div className="border-b border-line p-3">
              <SearchInput value={query} onChange={setQuery} placeholder="Search name or code" />
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              {days?.date !== date ? (
                <p className="px-4 py-6 text-[13px] text-muted">Loading…</p>
              ) : !people.length ? (
                <EmptyState icon={<UsersRound size={26} />} title="No one to show" text={q ? "No employee matches this search." : "No one checked in on this day."} />
              ) : (
                people.map((d) => (
                  <button
                    key={d.user.id}
                    type="button"
                    aria-pressed={d.user.id === userId}
                    onClick={() => choose(d.user.id)}
                    className={cn("block w-full border-b border-line px-3 py-2.5 text-left", d.user.id === userId ? "bg-primary-soft" : "hover:bg-[#f9fbfe]")}
                  >
                    <PersonCell name={d.user.fullName} sub={`${fmtTime(d.checkInAt)} – ${d.checkOutAt ? fmtTime(d.checkOutAt) : "checked in"}`} size={30} />
                  </button>
                ))
              )}
            </div>
          </Card>

          {/* Map */}
          <Card className="relative h-[640px] overflow-hidden">
            <GeoMap
              fences={fences}
              pins={pins}
              paths={placed.length > 1 ? [{ id: "route", points: placed.map((p) => ({ lat: p.latitude!, lng: p.longitude! })), color: "#9db8e4", dashed: true }] : []}
              fitBounds={!focused}
              center={focused?.position}
              zoom={17}
              onPinClick={(id) => setFocus(focus === Number(id) ? null : Number(id))}
            />
            <div className="pointer-events-none absolute right-3 top-3 z-[500] space-y-1 rounded-[var(--radius-control)] border border-line bg-white/95 px-3 py-2 text-[12px] shadow-sm">
              {[
                [PUNCH_TYPE_META.CHECK_IN.color, "Check-in"],
                [PING_COLOR, "Location"],
                [DELAYED_COLOR, "Sent later (no network)"],
                [PUNCH_TYPE_META.BREAK_OUT.color, "Break start"],
                [PUNCH_TYPE_META.BREAK_IN.color, "Break end"],
                [PUNCH_TYPE_META.CHECK_OUT.color, "Check-out"],
              ].map(([color, label]) => (
                <p key={label} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} /> {label}</p>
              ))}
            </div>
            {focused && (
              <Button variant="secondary" size="sm" className="absolute bottom-3 left-3 z-[500]" onClick={() => setFocus(null)}>
                <Maximize2 size={14} /> Show the whole day
              </Button>
            )}
            {routeKey && !route && (
              <div className="absolute inset-0 z-[600] flex items-center justify-center bg-white/70 p-6">
                <LoadState loading={routeLoading} error={routeError} onRetry={reloadRoute} label="the locations" />
              </div>
            )}
          </Card>

          {/* Every reading with its time */}
          <Card className="flex max-h-[640px] flex-col lg:col-span-2 min-[87.5rem]:col-span-1 min-[87.5rem]:h-[640px]">
            <div className="border-b border-line px-4 py-3">
              <h3 className="text-[15px] font-semibold">{day?.user.fullName ?? "Timeline"}</h3>
              <p className="mt-0.5 text-[12.5px] text-muted">
                {date && fmtLongDate(date)}
                {route && ` · ${placed.length} on the map`}
              </p>
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              {route && !readings.length && (
                <EmptyState icon={<RouteIcon size={26} />} title="No location" text="This employee did not check in on this day, or no location was received. Locations come from the mobile app only." />
              )}
              {readings.map((p, i) => {
                const known = p.latitude != null;
                const at = siteById(p.inside_site_id);
                return (
                  <div key={i}>
                    {gaps.has(i) && (
                      <p className="border-b border-line bg-warning-soft px-4 py-2 text-[12px] text-[#8f5a0c]">
                        No location received from {fmtTime(readings[i - 1].at)} to {fmtTime(p.at)}
                      </p>
                    )}
                    <button
                      type="button"
                      disabled={!known}
                      onClick={() => setFocus(i === focus ? null : i)}
                      className={cn("flex w-full items-center gap-3 border-b border-line px-4 py-2 text-left text-[13px]", i === focus ? "bg-primary-soft" : known && "hover:bg-[#f9fbfe]")}
                    >
                      {known ? <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colorOf(p) }} /> : <MapPinOff size={13} className="-mx-px shrink-0 text-subtle" />}
                      <span className="w-[68px] shrink-0 font-medium tabular-nums">{fmtTime(p.at)}</span>
                      <span className="min-w-0 truncate text-muted">
                        {!isPing(p) && <span className="font-medium text-ink">{nameOf(p)} · </span>}
                        {!known ? (p.location_enabled === false ? "Location was off" : "Position not reliable") : at ? at.name : "Outside the site"}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}
    </>
  );
}
