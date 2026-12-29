"use client";

/** The signed-in person's own inbox (GET /me/notifications), for the news in the top-bar bell. */

import { adminApi as api } from "./session";

export interface InboxNotice {
  id: string;
  title: string;
  text: string;
  data: Record<string, string | undefined>;
  createdAt: string;
}

/** Notices of one type that were not read yet, newest first. */
export async function unreadNotices(type: string, limit: number) {
  const res = await api.page<{ id: string; title: string; body: string; data: Record<string, string | undefined> | null; created_at: string }>("/me/notifications", {
    type,
    unread: true,
    page: 1,
    limit,
  });
  return { total: res.meta.total, latest: res.data.map((n): InboxNotice => ({ id: n.id, title: n.title, text: n.body, data: n.data ?? {}, createdAt: n.created_at })) };
}

export const readNotice = (id: string) => api.post(`/me/notifications/${id}/read`);

/** Marks the unread notices of a type as read; with `match`, only those it accepts. Returns how many. */
export async function readNotices(type: string, match: (n: InboxNotice) => boolean = () => true) {
  const unread = (await unreadNotices(type, 100)).latest.filter(match);
  await Promise.all(unread.map((n) => readNotice(n.id)));
  return unread.length;
}
