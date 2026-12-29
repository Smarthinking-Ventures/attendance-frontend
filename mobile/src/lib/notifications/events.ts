import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { markNotificationRead } from '@/lib/api/endpoints';
import { keys, refreshAttendance } from '@/lib/api/queries';
import { queryClient } from '@/lib/api/query-client';

/** The screen a notification is about, or null when it only has its text. */
export function noticeRoute(type: string, data?: Record<string, unknown> | null) {
  if (type === 'LEAVE_DECIDED') return { pathname: '/requests', params: { tab: 'leave' } } as const;
  if (type === 'REGULARIZATION_DECIDED') return { pathname: '/requests', params: { tab: 'corrections' } } as const;
  if (type === 'TRAVEL_DECIDED') return { pathname: '/requests', params: { tab: 'travel' } } as const;
  if (type === 'ISSUE_UPDATED') return typeof data?.issue_id === 'string' ? ({ pathname: '/issue/[id]', params: { id: data.issue_id } } as const) : ('/issue/report' as const);
  if (type === 'FACE_DECIDED' || type === 'LEFT_SITE') return '/home' as const;
  return null;
}

const dataOf = (n: Notifications.Notification) => (n.request.content.data ?? {}) as Record<string, unknown>;

/** A push arrived with the app open: update the bell and the screen it is about now, not at the next refresh. */
function refreshFor(type: unknown) {
  const refresh = (queryKey: readonly unknown[]) => void queryClient.invalidateQueries({ queryKey });
  refresh(keys.notifications);
  if (type === 'LEAVE_DECIDED') {
    refresh(keys.leaveRequests);
    refresh(['leave-balances']);
  }
  if (type === 'REGULARIZATION_DECIDED') refresh(keys.regularizations);
  if (type === 'TRAVEL_DECIDED') {
    refresh(keys.travel);
    refresh(keys.travelToday);
  }
  if (type === 'ISSUE_UPDATED') refresh(keys.issues);
  if (type === 'LEAVE_DECIDED' || type === 'REGULARIZATION_DECIDED' || type === 'TRAVEL_DECIDED' || type === 'FACE_DECIDED') refreshAttendance();
}

function openTapped(response: Notifications.NotificationResponse) {
  const data = dataOf(response.notification);
  const { type, notification_id: id } = data;
  // Only the server's inbox notifications: not the sign-in code or the "Turn on location" reminder.
  if (typeof id !== 'string' || typeof type !== 'string') return;
  Notifications.clearLastNotificationResponse(); // once: not again after the next sign-in
  markNotificationRead(id)
    .catch(() => undefined)
    .finally(() => refreshFor(type));
  router.navigate(noticeRoute(type, data) ?? '/notifications');
}

/** Mount once inside the signed-in part of the app. Also handles the tap that started the app. */
export function useNotificationEvents() {
  useEffect(() => {
    const received = Notifications.addNotificationReceivedListener((n) => refreshFor(dataOf(n).type));
    const tapped = Notifications.addNotificationResponseReceivedListener(openTapped);
    const first = Notifications.getLastNotificationResponse();
    if (first) openTapped(first);
    return () => {
      received.remove();
      tapped.remove();
    };
  }, []);
}
