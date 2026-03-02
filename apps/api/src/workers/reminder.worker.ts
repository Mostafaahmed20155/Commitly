import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, Injectable } from '@nestjs/common';
import { Job } from 'bullmq';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../database/prisma.service';
import { EmailService } from '../shared/email/email.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { ConfigService } from '@nestjs/config';
import {
  QUEUE_REMINDERS,
  JOB_REMINDER_DAILY_DIGEST,
  JOB_REMINDER_DUE_TOMORROW,
  JOB_REMINDER_OVERDUE,
} from '../shared/queue/queue.module';
import { ActionItemStatus, ReminderStatus } from '@prisma/client';
import { startOfDay, endOfDay, addDays } from 'date-fns';

export type ReminderJobData =
  | { type: 'daily-digest'; userId: string; organizationId: string }
  | { type: 'due-tomorrow'; userId: string; organizationId: string }
  | { type: 'overdue'; userId: string; organizationId: string };

/**
 * Reminder Engine
 *
 * Two parts:
 * 1. ReminderScheduler — runs cron jobs to fan out per-user reminder jobs into the queue.
 * 2. ReminderWorker — processes individual user reminder jobs from the queue.
 *
 * This architecture:
 * - Scales horizontally (multiple workers can process user jobs in parallel)
 * - Doesn't block on single slow email sends
 * - Respects user notification preferences
 * - Records reminder delivery status for audit
 */

/**
 * Scheduler: fans out reminder jobs to the queue.
 * Runs cron jobs to enqueue per-user reminder tasks.
 */
@Injectable()
export class ReminderScheduler {
  private readonly logger = new Logger(ReminderScheduler.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(QUEUE_REMINDERS) private readonly queue: Queue,
  ) {}

  /**
   * Daily digest: sent at 8 AM UTC every day.
   * Enqueues one job per user who has notifyDailyDigest enabled.
   */
  @Cron('0 8 * * *', { name: 'daily-digest-fanout' })
  async scheduleDailyDigest(): Promise<void> {
    this.logger.log('Scheduling daily digest jobs...');

    const users = await this.prisma.user.findMany({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        notifyDailyDigest: true,
        notifyEmailEnabled: true,
      },
      select: { id: true, organizationId: true },
    });

    const jobs = users.map((user) => ({
      name: JOB_REMINDER_DAILY_DIGEST,
      data: { type: 'daily-digest', userId: user.id, organizationId: user.organizationId },
    }));

    await this.queue.addBulk(jobs);
    this.logger.log(`Enqueued ${jobs.length} daily digest jobs`);
  }

  /**
   * Due-tomorrow alerts: sent at 6 PM UTC every day.
   */
  @Cron('0 18 * * *', { name: 'due-tomorrow-fanout' })
  async scheduleDueTomorrow(): Promise<void> {
    const users = await this.prisma.user.findMany({
      where: { deletedAt: null, status: 'ACTIVE', notifyDueTomorrow: true, notifyEmailEnabled: true },
      select: { id: true, organizationId: true },
    });

    const jobs = users.map((user) => ({
      name: JOB_REMINDER_DUE_TOMORROW,
      data: { type: 'due-tomorrow', userId: user.id, organizationId: user.organizationId },
    }));

    await this.queue.addBulk(jobs);
  }

  /**
   * Overdue alerts: sent at 9 AM UTC every weekday.
   */
  @Cron('0 9 * * 1-5', { name: 'overdue-fanout' })
  async scheduleOverdue(): Promise<void> {
    const users = await this.prisma.user.findMany({
      where: { deletedAt: null, status: 'ACTIVE', notifyOverdue: true, notifyEmailEnabled: true },
      select: { id: true, organizationId: true },
    });

    const jobs = users.map((user) => ({
      name: JOB_REMINDER_OVERDUE,
      data: { type: 'overdue', userId: user.id, organizationId: user.organizationId },
    }));

    await this.queue.addBulk(jobs);
  }
}

/**
 * Worker: processes individual user reminder jobs.
 */
@Injectable()
@Processor(QUEUE_REMINDERS)
export class ReminderWorker extends WorkerHost {
  private readonly logger = new Logger(ReminderWorker.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
  ) {
    super();
  }

  async process(job: Job<ReminderJobData>): Promise<void> {
    const { type, userId, organizationId } = job.data;

    switch (type) {
      case 'daily-digest':
        return this.processDailyDigest(userId, organizationId);
      case 'due-tomorrow':
        return this.processDueTomorrow(userId, organizationId);
      case 'overdue':
        return this.processOverdue(userId, organizationId);
    }
  }

  private async processDailyDigest(userId: string, organizationId: string): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
    });
    if (!user) return;

    const now = new Date();
    const webUrl = this.config.get<string>('webUrl')!;

    // Open tasks assigned to this user
    const openTasks = await this.prisma.actionItem.findMany({
      where: {
        organizationId,
        assigneeId: userId,
        status: { in: [ActionItemStatus.APPROVED, ActionItemStatus.EDITED, ActionItemStatus.PUSH_FAILED] },
        deletedAt: null,
      },
      include: { meeting: { select: { title: true } } },
      orderBy: { deadline: 'asc' },
      take: 20,
    });

    // Overdue tasks
    const overdueTasks = await this.prisma.actionItem.findMany({
      where: {
        organizationId,
        assigneeId: userId,
        status: { in: [ActionItemStatus.APPROVED, ActionItemStatus.EDITED] },
        deadline: { lt: startOfDay(now) },
        deletedAt: null,
      },
      include: { meeting: { select: { title: true } } },
      orderBy: { deadline: 'asc' },
    });

    // Skip if nothing to report
    if (openTasks.length === 0 && overdueTasks.length === 0) return;

    await this.email.sendDailyDigest(user.email, {
      userName: user.name.split(' ')[0],
      openTasks: openTasks.map((t) => ({
        title: t.title,
        deadline: t.deadline?.toLocaleDateString(),
        meetingTitle: t.meeting?.title ?? 'Unknown meeting',
      })),
      overdueTasks: overdueTasks.map((t) => ({
        title: t.title,
        deadline: t.deadline!.toLocaleDateString(),
        meetingTitle: t.meeting?.title ?? 'Unknown meeting',
      })),
      dashboardUrl: `${webUrl}/dashboard`,
    });

    await this.recordDelivery(userId, 'DAILY_DIGEST');
  }

  private async processDueTomorrow(userId: string, organizationId: string): Promise<void> {
    const user = await this.prisma.user.findFirst({ where: { id: userId, deletedAt: null } });
    if (!user) return;

    const tomorrow = addDays(new Date(), 1);
    const webUrl = this.config.get<string>('webUrl')!;

    const tasks = await this.prisma.actionItem.findMany({
      where: {
        organizationId,
        assigneeId: userId,
        status: { in: [ActionItemStatus.APPROVED, ActionItemStatus.EDITED] },
        deadline: {
          gte: startOfDay(tomorrow),
          lte: endOfDay(tomorrow),
        },
        deletedAt: null,
      },
      include: { meeting: { select: { title: true } } },
    });

    if (tasks.length === 0) return;

    await this.email.sendDueTomorrowAlert(user.email, {
      userName: user.name.split(' ')[0],
      tasks: tasks.map((t) => ({
        title: t.title,
        meetingTitle: t.meeting?.title ?? 'Unknown meeting',
        taskUrl: t.asanaTaskUrl ?? undefined,
      })),
      dashboardUrl: `${webUrl}/dashboard`,
    });

    await this.recordDelivery(userId, 'DUE_TOMORROW');
  }

  private async processOverdue(userId: string, organizationId: string): Promise<void> {
    const user = await this.prisma.user.findFirst({ where: { id: userId, deletedAt: null } });
    if (!user) return;

    const webUrl = this.config.get<string>('webUrl')!;

    const tasks = await this.prisma.actionItem.findMany({
      where: {
        organizationId,
        assigneeId: userId,
        status: { in: [ActionItemStatus.APPROVED, ActionItemStatus.EDITED] },
        deadline: { lt: startOfDay(new Date()) },
        deletedAt: null,
      },
      include: { meeting: { select: { title: true } } },
      orderBy: { deadline: 'asc' },
    });

    if (tasks.length === 0) return;

    await this.email.sendOverdueAlert(user.email, {
      userName: user.name.split(' ')[0],
      tasks: tasks.map((t) => ({
        title: t.title,
        meetingTitle: t.meeting?.title ?? 'Unknown meeting',
        taskUrl: t.asanaTaskUrl ?? undefined,
      })),
      dashboardUrl: `${webUrl}/dashboard`,
    });

    await this.recordDelivery(userId, 'OVERDUE');
  }

  private async recordDelivery(
    userId: string,
    type: 'DAILY_DIGEST' | 'DUE_TOMORROW' | 'OVERDUE',
  ): Promise<void> {
    await this.prisma.reminder.create({
      data: {
        userId,
        type,
        status: ReminderStatus.SENT,
        scheduledFor: new Date(),
        sentAt: new Date(),
      },
    });
  }
}
