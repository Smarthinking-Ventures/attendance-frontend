"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { LifeBuoy, MessageSquare } from "lucide-react";

import { IssueStatusBadge, TicketModal } from "@/components/admin-portal/issues/TicketModal";
import { LoadState } from "@/components/admin-portal/PageNotice";
import { PageHeader } from "@/components/shared/layout/PageHeader";
import { Badge, Button, Card, EmptyState, FilterBar, PersonCell, SearchInput, Table, Tabs, Td, Th, Tr } from "@/components/shared/ui";
import { ISSUE_CATEGORY_LABEL, listIssues, type IssueStatus } from "@/lib/admin-portal/issues";
import { useCurrentAdmin } from "@/lib/admin-portal/session";
import { fmtDateTime } from "@/lib/format";
import { seesEveryone } from "@/lib/types";
import { useAsync } from "@/lib/use-async";

type Tab = IssueStatus | "ALL";

/** Answers from employees show up without reloading the page. */
const REFRESH_MS = 30_000;

/**
 * Issue tickets: problems employees report from the app (app, attendance, location, phone). Their admin (or a Super
 * Admin) writes with the employee on the ticket and marks it in progress or resolved. ?ticket=<id> opens one (bell).
 */
export default function IssuesPage() {
  const router = useRouter();
  const linkedId = useSearchParams().get("ticket");
  const allEmployees = seesEveryone(useCurrentAdmin().role);
  const { data, error, loading, reload } = useAsync(listIssues, [linkedId]);
  useEffect(() => {
    const timer = setInterval(reload, REFRESH_MS);
    return () => clearInterval(timer);
  }, [reload]);
  const list = useMemo(() => data ?? [], [data]);
  const [tab, setTab] = useState<Tab>("OPEN");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const openId = picked ?? linkedId;
  const close = () => {
    setPicked(null);
    if (linkedId) router.replace("/issues", { scroll: false });
  };

  const searched = list.filter((i) => {
    const q = query.trim().toLowerCase();
    return !q || `#${i.ticketNo} ${i.user.fullName} ${i.user.employeeCode} ${ISSUE_CATEGORY_LABEL[i.category]} ${i.description} ${i.device}`.toLowerCase().includes(q);
  });
  const count = (s: Tab) => searched.filter((i) => s === "ALL" || i.status === s).length;
  const rows = searched.filter((i) => tab === "ALL" || i.status === tab);

  return (
    <>
      <PageHeader
        title="Issue Tickets"
        subtitle={allEmployees ? "Problems employees reported from the app" : "Problems the employees who work under you reported from the app"}
        breadcrumbs={[{ label: "Workflows" }, { label: "Issue Tickets" }]}
      />

      {!data ? (
        <LoadState loading={loading} error={error} onRetry={reload} label="issue tickets" />
      ) : (
        <Card>
          <Tabs
            className="px-4 pt-2"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "OPEN", label: "Open", count: count("OPEN") },
              { value: "IN_PROGRESS", label: "In progress", count: count("IN_PROGRESS") },
              { value: "RESOLVED", label: "Resolved", count: count("RESOLVED") },
              { value: "ALL", label: "All", count: count("ALL") },
            ]}
          />
          <FilterBar>
            <SearchInput value={query} onChange={setQuery} placeholder="Search ticket, employee, text or phone" className="w-full sm:w-72" />
          </FilterBar>
          <Table>
            <thead>
              <tr>
                <Th>Ticket</Th>
                <Th>Employee</Th>
                <Th>Type</Th>
                <Th>Issue</Th>
                <Th>Last message</Th>
                <Th>Status</Th>
                <Th>Opened</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <Td colSpan={8}>
                    <EmptyState icon={<LifeBuoy size={28} />} title="No tickets" text={tab === "OPEN" ? "Nothing is waiting for you." : "Try another tab or search."} />
                  </Td>
                </tr>
              ) : (
                rows.map((i) => (
                  <Tr key={i.id}>
                    <Td className="whitespace-nowrap text-[13px] font-semibold text-ink">#{i.ticketNo}</Td>
                    <Td>
                      <PersonCell name={i.user.fullName} sub={i.user.employeeCode} href={`/users/${i.user.id}`} />
                    </Td>
                    <Td className="whitespace-nowrap text-[13px]">{ISSUE_CATEGORY_LABEL[i.category]}</Td>
                    <Td className="max-w-[320px]">
                      <button type="button" onClick={() => setPicked(i.id)} className="line-clamp-2 text-left text-[13px] text-ink hover:text-primary">
                        {i.description}
                      </button>
                    </Td>
                    <Td className="max-w-[240px] text-[12.5px] text-muted">
                      {i.lastMessage ? (
                        <>
                          {i.awaitingReply && (
                            <Badge tone="red" dot>
                              Waiting for your reply
                            </Badge>
                          )}
                          <span className="line-clamp-2">
                            {i.lastMessage.fromEmployee ? "Employee" : (i.lastMessage.author ?? "Admin")}: {i.lastMessage.body}
                          </span>
                          <span className="text-subtle">{fmtDateTime(i.lastMessage.createdAt)}</span>
                        </>
                      ) : (
                        "–"
                      )}
                    </Td>
                    <Td>
                      <IssueStatusBadge status={i.status} />
                    </Td>
                    <Td className="whitespace-nowrap text-[13px] text-muted">{fmtDateTime(i.createdAt)}</Td>
                    <Td className="text-right">
                      <Button size="sm" variant="secondary" onClick={() => setPicked(i.id)}>
                        <MessageSquare size={14} /> View{i.messageCount > 0 ? ` (${i.messageCount})` : ""}
                      </Button>
                    </Td>
                  </Tr>
                ))
              )}
            </tbody>
          </Table>
          <div className="px-4 py-3 text-[13px] text-muted">
            {rows.length} of {list.length} {list.length === 1 ? "ticket" : "tickets"}
          </div>
        </Card>
      )}

      {openId && <TicketModal key={openId} id={openId} onClose={close} onChanged={reload} />}
    </>
  );
}
