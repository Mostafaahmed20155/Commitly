export type ActionItemStatus =
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'EDITED'
  | 'REJECTED'
  | 'PUSHED'
  | 'PUSH_FAILED';

export type MeetingStatus =
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'PROCESSING'
  | 'FAILED';

export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string;
  picture?: string;
  role: 'ADMIN' | 'MEMBER';
  organizationId: string;
  organizationName: string;
}

export interface Meeting {
  id: string;
  title: string;
  startTime: string;
  endTime?: string;
  status: MeetingStatus;
  source: string;
  organizer: { id: string; name: string; avatarUrl?: string };
  _count?: { actionItems: number };
}

export interface ActionItem {
  id: string;
  title: string;
  description?: string;
  status: ActionItemStatus;
  deadline?: string;
  assigneeName?: string;
  assigneeEmail?: string;
  assignee?: { id: string; name: string; email: string; avatarUrl?: string };
  meeting?: { id: string; title: string; startTime: string };
  confidenceScore: number;
  transcriptReference?: string;
  asanaTaskUrl?: string;
  createdAt: string;
}

export interface DashboardMetrics {
  openTasks: number;
  overdueTasks: number;
  completionRate7d: number;
  totalThisWeek: number;
  completedThisWeek: number;
  tasksByOwner: Array<{
    ownerId: string;
    ownerName: string;
    count: number;
    completedCount: number;
  }>;
  tasksByStatus: Array<{ status: string; count: number }>;
  recentMeetings: Array<{
    id: string;
    title: string;
    startTime: string;
    actionItemCount: number;
    pendingCount: number;
  }>;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: { total: number; page: number; limit: number; pages: number };
}
