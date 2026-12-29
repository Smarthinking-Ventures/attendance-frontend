"use client";

import { useEffect, useState } from "react";
import { Coffee } from "lucide-react";

import { Badge, Card, CardHeader, Table, Td, Th, Tr } from "@/components/shared/ui";
import type { DayBreakDto } from "@/lib/api";
import { fmtMinutes, fmtTime } from "@/lib/format";

const pad = (n: number) => String(n).padStart(2, "0");

/** Time since `since`, counted every second: 12:05 or 1:02:05. */
function LiveClock({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const s = Math.max(0, Math.floor((now - Date.parse(since)) / 1000));
  const h = Math.floor(s / 3600);
  return (
    <span className="font-semibold tabular-nums text-[#a86a10]">
      {h ? `${h}:` : ""}
      {pad(Math.floor(s / 60) % 60)}:{pad(s % 60)}
    </span>
  );
}

export function BreakDuration({ value: b }: { value: DayBreakDto }) {
  if (!b.end_at) return <LiveClock since={b.start_at} />;
  return <>{b.minutes ? fmtMinutes(b.minutes) : "Under 1 min"}</>;
}

export function BreakStatus({ value: b }: { value: DayBreakDto }) {
  if (!b.end_at) return <Badge tone="amber" dot>On break</Badge>;
  return b.ended_by === "CHECK_OUT" ? <Badge tone="grey">Ended at check-out</Badge> : <Badge tone="green">Ended</Badge>;
}

/** W4: every break of the day with its start, end and length. */
export function DayBreaksCard({ breaks, totalMinutes }: { breaks: DayBreakDto[]; totalMinutes: number }) {
  return (
    <Card className="mt-6 overflow-hidden">
      <CardHeader
        title="Breaks"
        subtitle={breaks.length ? `${breaks.length} ${breaks.length === 1 ? "break" : "breaks"} · ${fmtMinutes(totalMinutes)} finished (not counted as worked)` : "No break was taken on this day"}
        icon={<Coffee size={18} />}
      />
      {breaks.length > 0 && (
        <Table>
          <thead>
            <tr>
              <Th>Break</Th>
              <Th>Start</Th>
              <Th>End</Th>
              <Th>Duration</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {breaks.map((b, i) => (
              <Tr key={b.id}>
                <Td className="text-muted">{i + 1}</Td>
                <Td className="font-medium">{fmtTime(b.start_at)}</Td>
                <Td className="font-medium">{fmtTime(b.end_at)}</Td>
                <Td><BreakDuration value={b} /></Td>
                <Td><BreakStatus value={b} /></Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
