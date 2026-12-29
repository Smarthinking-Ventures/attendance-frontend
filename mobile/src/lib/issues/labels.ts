import type { IssueCategory, IssueStatus } from '@/types/api';

export const ISSUE_CATEGORIES: { value: IssueCategory; label: string }[] = [
  { value: 'APP_PROBLEM', label: 'App problem' },
  { value: 'ATTENDANCE', label: 'Attendance' },
  { value: 'LOCATION', label: 'Location' },
  { value: 'DEVICE', label: 'Phone / device' },
  { value: 'OTHER', label: 'Other' },
];
export const ISSUE_CATEGORY_LABEL = Object.fromEntries(ISSUE_CATEGORIES.map((c) => [c.value, c.label])) as Record<IssueCategory, string>;

export const ISSUE_STATUS: Record<IssueStatus, { label: string; tone: 'amber' | 'blue' | 'green' }> = {
  OPEN: { label: 'Open', tone: 'amber' },
  IN_PROGRESS: { label: 'Being worked on', tone: 'blue' },
  RESOLVED: { label: 'Resolved', tone: 'green' },
};
