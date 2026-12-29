"use client";

/** Issue tickets from the employee app (GET /issues, GET /issues/:id, POST /issues/:id/messages and /status). */

import type { Role } from "@/lib/types";

import { adminApi as api } from "./session";

export type IssueStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED";
export type IssueCategory = "APP_PROBLEM" | "ATTENDANCE" | "LOCATION" | "DEVICE" | "OTHER";

export const ISSUE_CATEGORY_LABEL: Record<IssueCategory, string> = {
  APP_PROBLEM: "App problem",
  ATTENDANCE: "Attendance",
  LOCATION: "Location",
  DEVICE: "Phone / device",
  OTHER: "Other",
};

type Person = { id: string; full_name: string; employee_code: string; phone: string | null };
interface MessageDto {
  id: string;
  author: { id: string; full_name: string; role: Role } | null;
  from_employee: boolean;
  body: string | null;
  status: IssueStatus | null;
  created_at: string;
}
export interface IssueDto {
  id: string;
  ticket_no: number;
  user: Person;
  category: IssueCategory;
  description: string;
  status: IssueStatus;
  platform: string | null;
  device_model: string | null;
  os_version: string | null;
  app_version: string | null;
  admin_remark: string | null;
  handled_by: Person | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  message_count: number;
  last_message: MessageDto | null;
}

/** One line of a ticket: a message, a change of status, or both. */
export interface IssueMessage {
  id: string;
  author: string | null;
  authorRole: Role | null;
  fromEmployee: boolean;
  body: string | null;
  status: IssueStatus | null;
  createdAt: string;
}

export interface IssueRow {
  id: string;
  ticketNo: number;
  user: { id: string; fullName: string; employeeCode: string; phone: string | null };
  category: IssueCategory;
  description: string;
  status: IssueStatus;
  device: string;
  appVersion: string | null;
  handledBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  messageCount: number;
  lastMessage: IssueMessage | null;
  /** The employee wrote last on a ticket that is not resolved: it is the admin's turn. */
  awaitingReply: boolean;
}
export type IssueTicket = IssueRow & { messages: IssueMessage[] };

const toMessage = (m: MessageDto): IssueMessage => ({
  id: m.id,
  author: m.author?.full_name ?? null,
  authorRole: m.author?.role ?? null,
  fromEmployee: m.from_employee,
  body: m.body,
  status: m.status,
  createdAt: m.created_at,
});

export const toIssueRow = (i: IssueDto): IssueRow => ({
  id: i.id,
  ticketNo: i.ticket_no,
  user: { id: i.user.id, fullName: i.user.full_name, employeeCode: i.user.employee_code, phone: i.user.phone },
  category: i.category,
  description: i.description,
  status: i.status,
  device: [i.device_model, i.platform && i.os_version ? `${i.platform === "IOS" ? "iOS" : i.platform === "ANDROID" ? "Android" : i.platform} ${i.os_version}` : i.platform]
    .filter(Boolean).join(" · "),
  appVersion: i.app_version,
  handledBy: i.handled_by?.full_name ?? null,
  resolvedAt: i.resolved_at,
  createdAt: i.created_at,
  updatedAt: i.updated_at,
  messageCount: i.message_count,
  lastMessage: i.last_message && toMessage(i.last_message),
  awaitingReply: i.status !== "RESOLVED" && !!i.last_message?.from_employee,
});

type TicketDto = IssueDto & { messages: MessageDto[] };
const toTicket = (i: TicketDto): IssueTicket => ({ ...toIssueRow(i), messages: i.messages.map(toMessage) });

/** Reports from the people the signed-in admin oversees, newest first. */
export const listIssues = async () => (await api.all<IssueDto>("/issues")).map(toIssueRow);

/** Open reports, for the top-bar bell. */
export async function openIssuesSummary(limit = 3) {
  const res = await api.page<IssueDto>("/issues", { status: "OPEN", page: 1, limit });
  return { total: res.meta.total, latest: res.data.map(toIssueRow) };
}

/** A remark is required to resolve; the employee sees it. */
export async function updateIssueStatus(id: string, status: IssueStatus, remark: string) {
  const text = remark.trim();
  return toTicket(await api.post<TicketDto>(`/issues/${id}/status`, { status, ...(text ? { remark: text } : {}) }));
}

/** One ticket with its conversation, oldest first. */
export const getIssueTicket = async (id: string) => toTicket(await api.get<TicketDto>(`/issues/${id}`));

/** Writes to the employee; the status stays as it is. They are notified. */
export const sendIssueMessage = async (id: string, message: string) => toTicket(await api.post<TicketDto>(`/issues/${id}/messages`, { message: message.trim() }));
