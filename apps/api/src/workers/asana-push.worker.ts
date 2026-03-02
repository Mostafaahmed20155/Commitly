import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger, Injectable } from '@nestjs/common';
import { Job } from 'bullmq';
import { PrismaService } from '../database/prisma.service';
import { AsanaService } from '../modules/integrations/asana/asana.service';
import { QUEUE_ASANA_PUSH, JOB_PUSH_TO_ASANA } from '../shared/queue/queue.module';
import { ActionItemStatus } from '@prisma/client';

export interface AsanaPushJobData {
  actionItemId: string;
  organizationId: string;
  asanaProjectGid: string;
}

@Injectable()
@Processor(QUEUE_ASANA_PUSH)
export class AsanaPushWorker extends WorkerHost {
  private readonly logger = new Logger(AsanaPushWorker.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly asana: AsanaService,
  ) {
    super();
  }

  async process(job: Job<AsanaPushJobData>): Promise<void> {
    const { actionItemId, organizationId, asanaProjectGid } = job.data;

    this.logger.log(`Processing Asana push for action item: ${actionItemId}`);

    const item = await this.prisma.actionItem.findFirst({
      where: { id: actionItemId, organizationId },
      include: {
        meeting: { select: { title: true, startTime: true } },
      },
    });

    if (!item) throw new Error(`Action item ${actionItemId} not found`);

    if (item.asanaTaskId) {
      this.logger.warn(`Action item ${actionItemId} already pushed to Asana`);
      return;
    }

    const { taskGid, taskUrl } = await this.asana.createTask(
      organizationId,
      {
        name: item.title,
        notes: [
          item.description || '',
          item.meeting ? `\nMeeting: ${item.meeting.title}` : '',
          item.transcriptReference ? `\nSource: "${item.transcriptReference}"` : '',
          '\n\nCreated by Commitly',
        ].join(''),
        due_on: item.deadline ? item.deadline.toISOString().split('T')[0] : undefined,
        projects: [asanaProjectGid],
      },
    );

    await this.prisma.actionItem.update({
      where: { id: actionItemId },
      data: {
        status: ActionItemStatus.PUSHED,
        asanaTaskId: taskGid,
        asanaTaskUrl: taskUrl,
        pushedAt: new Date(),
        pushError: null,
      },
    });

    this.logger.log(`Action item ${actionItemId} pushed to Asana: ${taskGid}`);
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<AsanaPushJobData>, error: Error): Promise<void> {
    this.logger.error(`Asana push failed for ${job.data.actionItemId}: ${error.message}`);

    await this.prisma.actionItem.update({
      where: { id: job.data.actionItemId },
      data: {
        status: ActionItemStatus.PUSH_FAILED,
        pushError: error.message,
      },
    });
  }
}
