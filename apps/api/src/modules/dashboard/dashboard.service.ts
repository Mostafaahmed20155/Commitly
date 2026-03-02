import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ActionItemStatus } from '@prisma/client';
import { subDays, startOfDay } from 'date-fns';

export interface DashboardMetrics {
  openTasks: number;
  overdueTasks: number;
  completionRate7d: number;
  totalThisWeek: number;
  completedThisWeek: number;
  tasksByOwner: Array<{ ownerId: string; ownerName: string; count: number; completedCount: number }>;
  tasksByStatus: Array<{ status: string; count: number }>;
  recentMeetings: Array<{
    id: string;
    title: string;
    startTime: Date;
    actionItemCount: number;
    pendingCount: number;
  }>;
}

/**
 * Dashboard service with optimized SQL queries.
 * All queries are scoped to organizationId for multi-tenant isolation.
 * Heavy use of aggregation at database level rather than in-memory to support scale.
 */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getMetrics(organizationId: string): Promise<DashboardMetrics> {
    const now = new Date();
    const sevenDaysAgo = subDays(startOfDay(now), 7);

    // Run all queries in parallel for sub-2s response time
    const [
      openTasks,
      overdueTasks,
      weekStats,
      tasksByOwner,
      tasksByStatus,
      recentMeetings,
    ] = await Promise.all([
      // Open tasks: approved or edited, no deadline yet passed
      this.prisma.actionItem.count({
        where: {
          organizationId,
          status: { in: [ActionItemStatus.APPROVED, ActionItemStatus.EDITED, ActionItemStatus.PUSHED] },
          deletedAt: null,
        },
      }),

      // Overdue: approved/edited with past deadline
      this.prisma.actionItem.count({
        where: {
          organizationId,
          status: { in: [ActionItemStatus.APPROVED, ActionItemStatus.EDITED] },
          deadline: { lt: startOfDay(now) },
          deletedAt: null,
        },
      }),

      // 7-day completion stats
      this.prisma.actionItem.groupBy({
        by: ['status'],
        where: {
          organizationId,
          deletedAt: null,
          createdAt: { gte: sevenDaysAgo },
          status: { in: [ActionItemStatus.APPROVED, ActionItemStatus.EDITED, ActionItemStatus.PUSHED, ActionItemStatus.REJECTED] },
        },
        _count: { _all: true },
      }),

      // Tasks by owner — optimized with aggregation
      this.prisma.$queryRaw<Array<{
        owner_id: string;
        owner_name: string;
        count: bigint;
        completed_count: bigint;
      }>>`
        SELECT
          u.id AS owner_id,
          u.name AS owner_name,
          COUNT(ai.id) AS count,
          COUNT(CASE WHEN ai.status IN ('PUSHED', 'APPROVED', 'EDITED') THEN 1 END) AS completed_count
        FROM action_items ai
        JOIN users u ON u.id = ai."assigneeId"
        WHERE
          ai."organizationId" = ${organizationId}
          AND ai."deletedAt" IS NULL
          AND ai."assigneeId" IS NOT NULL
        GROUP BY u.id, u.name
        ORDER BY count DESC
        LIMIT 10
      `,

      // Tasks by status
      this.prisma.actionItem.groupBy({
        by: ['status'],
        where: { organizationId, deletedAt: null },
        _count: { _all: true },
        orderBy: { _count: { status: 'desc' } },
      }),

      // Recent meetings with action item counts
      this.prisma.$queryRaw<Array<{
        id: string;
        title: string;
        startTime: Date;
        action_item_count: bigint;
        pending_count: bigint;
      }>>`
        SELECT
          m.id,
          m.title,
          m."startTime",
          COUNT(ai.id) AS action_item_count,
          COUNT(CASE WHEN ai.status = 'PENDING_REVIEW' THEN 1 END) AS pending_count
        FROM meetings m
        LEFT JOIN action_items ai ON ai."meetingId" = m.id AND ai."deletedAt" IS NULL
        WHERE
          m."organizationId" = ${organizationId}
          AND m."deletedAt" IS NULL
          AND m.status = 'COMPLETED'
        GROUP BY m.id, m.title, m."startTime"
        ORDER BY m."startTime" DESC
        LIMIT 10
      `,
    ]);

    // Calculate 7-day completion rate
    const totalThisWeek = weekStats.reduce((sum, s) => sum + Number(s._count._all), 0);
    const completedThisWeek = weekStats
      .filter((s) => ([ActionItemStatus.PUSHED, ActionItemStatus.APPROVED, ActionItemStatus.EDITED] as string[]).includes(s.status))
      .reduce((sum, s) => sum + Number(s._count._all), 0);
    const completionRate7d = totalThisWeek > 0 ? Math.round((completedThisWeek / totalThisWeek) * 100) : 0;

    return {
      openTasks,
      overdueTasks,
      completionRate7d,
      totalThisWeek,
      completedThisWeek,
      tasksByOwner: tasksByOwner.map((r) => ({
        ownerId: r.owner_id,
        ownerName: r.owner_name,
        count: Number(r.count),
        completedCount: Number(r.completed_count),
      })),
      tasksByStatus: tasksByStatus.map((s) => ({
        status: s.status,
        count: Number(s._count._all),
      })),
      recentMeetings: recentMeetings.map((m) => ({
        id: m.id,
        title: m.title,
        startTime: m.startTime,
        actionItemCount: Number(m.action_item_count),
        pendingCount: Number(m.pending_count),
      })),
    };
  }

  /**
   * Get tasks filtered by meeting for the meeting detail view.
   */
  async getTasksByMeeting(meetingId: string, organizationId: string) {
    return this.prisma.actionItem.findMany({
      where: { meetingId, organizationId, deletedAt: null },
      include: {
        assignee: { select: { id: true, name: true, email: true, avatarUrl: true } },
      },
      orderBy: [{ status: 'asc' }, { deadline: 'asc' }],
    });
  }
}
