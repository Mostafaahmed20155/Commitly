import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AsanaService } from '../integrations/asana/asana.service';
import { ActionItemStatus } from '@prisma/client';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QUEUE_ASANA_PUSH, JOB_PUSH_TO_ASANA } from '../../shared/queue/queue.module';
import {
  ApproveActionItemDto,
  BulkActionDto,
  ActionItemFilterDto,
} from './dto/action-item.dto';
import { AuthenticatedUser } from '../../common/decorators/current-user.decorator';

@Injectable()
export class ActionItemsService {
  private readonly logger = new Logger(ActionItemsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly asana: AsanaService,
    @InjectQueue(QUEUE_ASANA_PUSH) private readonly asanaPushQueue: Queue,
  ) {}

  /**
   * List action items for an organization with filtering and pagination.
   * Enforces org-level tenant isolation on every query.
   */
  async findAll(organizationId: string, filters: ActionItemFilterDto) {
    const { status, meetingId, assigneeId, dueBefore, dueAfter, page = 1, limit = 50 } = filters;

    const where = {
      organizationId,
      deletedAt: null,
      ...(status && { status }),
      ...(meetingId && { meetingId }),
      ...(assigneeId && { assigneeId }),
      ...(dueBefore || dueAfter
        ? {
            deadline: {
              ...(dueBefore && { lte: new Date(dueBefore) }),
              ...(dueAfter && { gte: new Date(dueAfter) }),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.actionItem.findMany({
        where,
        include: {
          assignee: { select: { id: true, name: true, email: true, avatarUrl: true } },
          meeting: { select: { id: true, title: true, startTime: true } },
        },
        orderBy: [{ deadline: 'asc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.actionItem.count({ where }),
    ]);

    return {
      items,
      pagination: { total, page, limit, pages: Math.ceil(total / limit) },
    };
  }

  /**
   * Get a single action item, enforcing org isolation.
   */
  async findOne(id: string, organizationId: string) {
    const item = await this.prisma.actionItem.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: {
        assignee: { select: { id: true, name: true, email: true } },
        meeting: { select: { id: true, title: true, startTime: true } },
        transcript: { select: { id: true } },
      },
    });

    if (!item) throw new NotFoundException('Action item not found');
    return item;
  }

  /**
   * Approve an action item with optional edits.
   * Tracks edit history for analytics.
   * Optionally enqueues an Asana push job.
   */
  async approve(
    id: string,
    user: AuthenticatedUser,
    dto: ApproveActionItemDto,
  ) {
    const item = await this.findOne(id, user.organizationId);

    if (item.status !== ActionItemStatus.PENDING_REVIEW) {
      throw new BadRequestException(`Cannot approve item with status: ${item.status}`);
    }

    const hasEdits = dto.title || dto.description || dto.deadline || dto.assigneeId || dto.assigneeEmail;
    const newStatus = hasEdits ? ActionItemStatus.EDITED : ActionItemStatus.APPROVED;

    const updated = await this.prisma.actionItem.update({
      where: { id },
      data: {
        status: newStatus,
        // Save edits
        ...(dto.title && {
          originalTitle: item.title,
          title: dto.title,
        }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.deadline !== undefined && {
          originalDeadline: item.deadline,
          deadline: dto.deadline ? new Date(dto.deadline) : null,
        }),
        ...(dto.assigneeId && { assigneeId: dto.assigneeId }),
        ...(dto.assigneeEmail && { assigneeEmail: dto.assigneeEmail }),
        ...(dto.assigneeName && { assigneeName: dto.assigneeName }),
        ...(hasEdits && { editedAt: new Date(), editedByUserId: user.id }),
      },
    });

    this.logger.log(`Action item approved: ${id} by user: ${user.id}`);

    // If Asana project specified, enqueue push job
    if (dto.asanaProjectGid) {
      await this.asanaPushQueue.add(JOB_PUSH_TO_ASANA, {
        actionItemId: id,
        organizationId: user.organizationId,
        asanaProjectGid: dto.asanaProjectGid,
      });
      this.logger.debug(`Asana push job enqueued for action item: ${id}`);
    }

    return updated;
  }

  /**
   * Reject an action item — marks it as rejected, no external push.
   */
  async reject(id: string, user: AuthenticatedUser) {
    const item = await this.findOne(id, user.organizationId);

    if (item.status !== ActionItemStatus.PENDING_REVIEW) {
      throw new BadRequestException(`Cannot reject item with status: ${item.status}`);
    }

    return this.prisma.actionItem.update({
      where: { id },
      data: { status: ActionItemStatus.REJECTED },
    });
  }

  /**
   * Bulk approve or reject multiple items at once.
   * All items must belong to the user's organization.
   */
  async bulkAction(user: AuthenticatedUser, dto: BulkActionDto) {
    // Verify all items belong to this org
    const items = await this.prisma.actionItem.findMany({
      where: {
        id: { in: dto.ids },
        organizationId: user.organizationId,
        deletedAt: null,
        status: ActionItemStatus.PENDING_REVIEW,
      },
      select: { id: true },
    });

    if (items.length !== dto.ids.length) {
      throw new ForbiddenException('One or more items not found or already processed');
    }

    const newStatus =
      dto.action === 'APPROVED' ? ActionItemStatus.APPROVED : ActionItemStatus.REJECTED;

    await this.prisma.actionItem.updateMany({
      where: { id: { in: dto.ids } },
      data: { status: newStatus },
    });

    this.logger.log(`Bulk ${dto.action}: ${dto.ids.length} items by user: ${user.id}`);
    return { processed: dto.ids.length };
  }

  /**
   * Push an approved action item to Asana directly (synchronous).
   * Used for immediate push without queue.
   * For async push, use the queue worker.
   */
  async pushToAsana(
    id: string,
    user: AuthenticatedUser,
    asanaProjectGid: string,
  ) {
    const item = await this.findOne(id, user.organizationId);

    const pushableStatuses: string[] = [ActionItemStatus.APPROVED, ActionItemStatus.EDITED];
    if (!pushableStatuses.includes(item.status)) {
      throw new BadRequestException('Only approved items can be pushed to Asana');
    }

    if (item.asanaTaskId) {
      throw new BadRequestException('This item has already been pushed to Asana');
    }

    try {
      const { taskGid, taskUrl } = await this.asana.createTask(
        user.organizationId,
        {
          name: item.title,
          notes: this.buildTaskNotes(item),
          due_on: item.deadline ? item.deadline.toISOString().split('T')[0] : undefined,
          projects: [asanaProjectGid],
        },
      );

      return this.prisma.actionItem.update({
        where: { id },
        data: {
          status: ActionItemStatus.PUSHED,
          asanaTaskId: taskGid,
          asanaTaskUrl: taskUrl,
          pushedAt: new Date(),
        },
      });
    } catch (err: unknown) {
      const error = err as Error;
      await this.prisma.actionItem.update({
        where: { id },
        data: {
          status: ActionItemStatus.PUSH_FAILED,
          pushError: error.message,
        },
      });
      throw err;
    }
  }

  /**
   * Soft-delete an action item.
   */
  async remove(id: string, user: AuthenticatedUser) {
    await this.findOne(id, user.organizationId);
    return this.prisma.actionItem.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  private buildTaskNotes(item: { transcriptReference?: string | null; meeting?: { title?: string; startTime?: Date } | null }): string {
    const parts: string[] = [];
    if (item.meeting?.title) parts.push(`Meeting: ${item.meeting.title}`);
    if (item.meeting?.startTime) parts.push(`Date: ${item.meeting.startTime.toLocaleDateString()}`);
    if (item.transcriptReference) parts.push(`\nSource:\n"${item.transcriptReference}"`);
    parts.push('\n\nCreated by AMEE — AI Meeting Execution Engine');
    return parts.join('\n');
  }
}
