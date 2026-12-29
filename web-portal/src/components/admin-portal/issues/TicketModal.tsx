"use client";

import { useEffect, useRef, useState } from "react";
import { CircleCheck, RotateCcw, Send, Wrench } from "lucide-react";

import { LoadState } from "@/components/admin-portal/PageNotice";
import { Badge, Button, Field, Modal, Textarea } from "@/components/shared/ui";
import { notifyAlertsChanged } from "@/lib/alerts-store";
import { getIssueTicket, ISSUE_CATEGORY_LABEL, sendIssueMessage, updateIssueStatus, type IssueMessage, type IssueStatus, type IssueTicket } from "@/lib/admin-portal/issues";
import { readNotices } from "@/lib/admin-portal/notices";
import { useCurrentAdmin } from "@/lib/admin-portal/session";
import { errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { fmtDateTime, fmtRole } from "@/lib/format";
import { useAsync } from "@/lib/use-async";

/** A new answer from the employee shows this soon while the ticket is open. */
const REFRESH_MS = 10_000;

export const ISSUE_STATUS: Record<IssueStatus, { label: string; tone: "amber" | "blue" | "green" }> = {
  OPEN: { label: "Open", tone: "amber" },
  IN_PROGRESS: { label: "In progress", tone: "blue" },
  RESOLVED: { label: "Resolved", tone: "green" },
};
export function IssueStatusBadge({ status }: { status: IssueStatus }) {
  return (
    <Badge tone={ISSUE_STATUS[status].tone} dot>
      {ISSUE_STATUS[status].label}
    </Badge>
  );
}

const EVENT: Record<IssueStatus, string> = { OPEN: "reopened the ticket", IN_PROGRESS: "marked it in progress", RESOLVED: "marked it resolved" };

/** One ticket: the report, the conversation with the employee, and a box to write, resolve or reopen. */
export function TicketModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const me = useCurrentAdmin();
  const { data, error, loading, reload } = useAsync(() => getIssueTicket(id), [id]);
  const [saved, setSaved] = useState<{ ticket: IssueTicket; over: IssueTicket | null } | null>(null);
  // what the last action returned, until a newer load arrives
  const ticket = saved && saved.over === data ? saved.ticket : data;
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState<IssueStatus | "send" | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const lines = ticket?.messages.length ?? -1;

  useEffect(() => {
    const timer = setInterval(reload, REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload]);

  // The newest message is at the bottom. Its notice leaves the bell: it was read here.
  useEffect(() => {
    if (lines < 0) return;
    list.current?.scrollTo({ top: list.current.scrollHeight });
    readNotices("ISSUE_MESSAGE", (n) => n.data.issue_id === id).then(
      (read) => read > 0 && notifyAlertsChanged(),
      () => undefined,
    );
  }, [id, lines]);

  const run = async (action: IssueStatus | "send") => {
    if (!text.trim() && (action === "send" || action === "RESOLVED")) {
      setProblem(action === "send" ? "Write a message first" : "Tell the employee what was done");
      return;
    }
    setSaving(action);
    setProblem("");
    try {
      const result = action === "send" ? await sendIssueMessage(id, text) : await updateIssueStatus(id, action, text);
      setSaved({ ticket: result, over: data });
      setText("");
      reload(); // drops an older refresh that is still under way
      onChanged();
      notifyAlertsChanged();
    } catch (e) {
      setProblem(errorMessage(e, "Couldn't save. Try again."));
    } finally {
      setSaving(null);
    }
  };

  const own = ticket?.user.id === me.id;
  const status = ticket?.status;

  return (
    <Modal
      open
      onClose={onClose}
      width={640}
      title={
        ticket ? (
          <span className="flex flex-wrap items-center gap-2">
            Ticket #{ticket.ticketNo} <IssueStatusBadge status={ticket.status} />
          </span>
        ) : (
          "Ticket"
        )
      }
      subtitle={ticket && `${ticket.user.fullName} · ${ticket.user.employeeCode}${ticket.user.phone ? ` · ${ticket.user.phone}` : ""}`}
      footer={
        ticket && !own ? (
          <>
            {status === "OPEN" && (
              <Button variant="secondary" onClick={() => run("IN_PROGRESS")} disabled={!!saving}>
                <Wrench size={15} /> {saving === "IN_PROGRESS" ? "Saving…" : "Mark in progress"}
              </Button>
            )}
            {status === "RESOLVED" ? (
              <Button variant="secondary" onClick={() => run("OPEN")} disabled={!!saving}>
                <RotateCcw size={15} /> {saving === "OPEN" ? "Saving…" : "Reopen"}
              </Button>
            ) : (
              <Button variant="success" onClick={() => run("RESOLVED")} disabled={!!saving}>
                <CircleCheck size={15} /> {saving === "RESOLVED" ? "Saving…" : "Resolve"}
              </Button>
            )}
            <Button onClick={() => run("send")} disabled={!!saving}>
              <Send size={15} /> {saving === "send" ? "Sending…" : "Send message"}
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      {!ticket ? (
        <LoadState loading={loading} error={error} onRetry={reload} label="the ticket" />
      ) : (
        <div className="grid gap-4">
          <p className="text-[13px] text-muted">
            <span className="font-medium text-ink">{ISSUE_CATEGORY_LABEL[ticket.category]}</span>
            {ticket.device && ` · ${ticket.device}`}
            {ticket.appVersion && ` · app ${ticket.appVersion}`}
          </p>
          <div ref={list} className="grid max-h-[42vh] gap-3 overflow-y-auto rounded-[var(--radius-control)] bg-porcelain p-3">
            <Bubble employee name={ticket.user.fullName} text={ticket.description} at={ticket.createdAt} />
            {ticket.messages.map((m) => (
              <Line key={m.id} m={m} employee={ticket.user.fullName} />
            ))}
          </div>
          {own ? (
            <p className="text-[13px] text-muted">This is your own ticket. Another admin answers it; you can write on it in the app.</p>
          ) : (
            <Field label="Message to the employee" error={problem || undefined} hint="The employee is notified and sees it in the app. Needed to resolve.">
              <Textarea
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setProblem("");
                }}
                maxLength={1000}
                placeholder="e.g. Which phone do you use? / Fixed, please try again"
              />
            </Field>
          )}
        </div>
      )}
    </Modal>
  );
}

function Line({ m, employee }: { m: IssueMessage; employee: string }) {
  const name = m.fromEmployee ? employee : `${m.author ?? "Admin"}${m.authorRole ? ` (${fmtRole(m.authorRole)})` : ""}`;
  return (
    <>
      {m.status && (
        <p className="text-center text-[12.5px] text-muted">
          {name} {EVENT[m.status]}
          {!m.body && ` · ${fmtDateTime(m.createdAt)}`}
        </p>
      )}
      {m.body && <Bubble employee={m.fromEmployee} name={name} text={m.body} at={m.createdAt} />}
    </>
  );
}

/** The employee's messages on the left, the admins' on the right. */
function Bubble({ employee, name, text, at }: { employee: boolean; name: string; text: string; at: string }) {
  return (
    <div className={cn("max-w-[85%] rounded-[var(--radius-control)] px-3 py-2", employee ? "justify-self-start border border-line bg-white" : "justify-self-end bg-primary-soft")}>
      <p className="text-[12.5px] font-semibold text-primary">{name}</p>
      <p className="whitespace-pre-wrap break-words text-[14px] text-ink">{text}</p>
      <p className="mt-0.5 text-right text-[11.5px] text-muted">{fmtDateTime(at)}</p>
    </div>
  );
}
