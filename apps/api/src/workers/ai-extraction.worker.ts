import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger, Injectable } from '@nestjs/common';
import { Job } from 'bullmq';
import { PrismaService } from '../database/prisma.service';
import { AiService } from '../modules/ai/ai.service';
import { StorageService } from '../shared/storage/storage.service';
import { QUEUE_AI_EXTRACTION, JOB_EXTRACT_ACTION_ITEMS } from '../shared/queue/queue.module';
import { TranscriptSegment, ExtractionInput } from '../modules/ai/types/extraction.types';
import { ActionItemStatus, TranscriptStatus } from '@prisma/client';

export interface AiExtractionJobData {
  transcriptId: string;
  meetingId: string;
  organizationId: string;
}

/**
 * AI Extraction Worker
 *
 * Processes transcripts from the queue and extracts action items using the AI service.
 * This runs as a separate process/thread from the main API to avoid blocking requests.
 *
 * Flow:
 * 1. Load transcript (from DB or S3 for large ones)
 * 2. Load meeting metadata and attendee list
 * 3. Call AiService.extractActionItems()
 * 4. Persist extracted items to DB with PENDING_REVIEW status
 * 5. Update transcript status to READY
 *
 * On failure: marks transcript as FAILED with error details.
 */
@Injectable()
@Processor(QUEUE_AI_EXTRACTION)
export class AiExtractionWorker extends WorkerHost {
  private readonly logger = new Logger(AiExtractionWorker.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly storage: StorageService,
  ) {
    super();
  }

  async process(job: Job<AiExtractionJobData>): Promise<void> {
    const { transcriptId, meetingId, organizationId } = job.data;

    this.logger.log(`Processing AI extraction job ${job.id} for transcript: ${transcriptId}`);

    // Load transcript
    const transcript = await this.prisma.transcript.findFirst({
      where: { id: transcriptId, meetingId },
    });

    if (!transcript) {
      throw new Error(`Transcript ${transcriptId} not found`);
    }

    // Load meeting with attendees
    const meeting = await this.prisma.meeting.findFirst({
      where: { id: meetingId, organizationId },
      include: { organizer: { select: { name: true, email: true } } },
    });

    if (!meeting) {
      throw new Error(`Meeting ${meetingId} not found`);
    }

    // Load segments: from S3 for large transcripts, inline for small
    let segments: TranscriptSegment[];
    if (transcript.s3Key) {
      const buffer = await this.storage.download(transcript.s3Key);
      const data = JSON.parse(buffer.toString('utf8'));
      segments = data.segments as TranscriptSegment[];
    } else {
      segments = transcript.speakerSegments as unknown as TranscriptSegment[];
    }

    if (!segments || segments.length === 0) {
      throw new Error(`No segments found in transcript ${transcriptId}`);
    }

    // Build attendee list
    const attendeeList = [
      { name: meeting.organizer.name, email: meeting.organizer.email },
      ...(meeting.attendees as Array<{ name: string; email?: string }>),
    ];

    const extractionInput: ExtractionInput = {
      meetingTitle: meeting.title,
      meetingDate: meeting.startTime.toISOString().split('T')[0],
      attendees: attendeeList,
      segments,
    };

    // Run extraction
    await job.updateProgress(20);
    const result = await this.ai.extractActionItems(extractionInput);
    await job.updateProgress(80);

    // Persist action items in a transaction
    await this.prisma.$transaction(async (tx) => {
      // Create action items
      if (result.actionItems.length > 0) {
        await tx.actionItem.createMany({
          data: result.actionItems.map((item) => ({
            organizationId,
            meetingId,
            transcriptId,
            title: item.title,
            description: item.description,
            assigneeName: item.assigneeName,
            assigneeEmail: item.assigneeEmail,
            deadline: item.deadline ? new Date(item.deadline) : null,
            status: ActionItemStatus.PENDING_REVIEW,
            confidenceScore: item.confidence,
            promptVersion: result.promptVersion,
            transcriptReference: item.transcriptReference,
            extractedAt: result.extractedAt,
          })),
        });
      }

      // Mark transcript as READY
      await tx.transcript.update({
        where: { id: transcriptId },
        data: {
          status: TranscriptStatus.READY,
          processedAt: new Date(),
          extractionJobId: String(job.id),
        },
      });

      // Update meeting status
      await tx.meeting.update({
        where: { id: meetingId },
        data: { status: 'COMPLETED' },
      });
    });

    await job.updateProgress(100);
    this.logger.log(
      `Extraction complete: ${result.actionItems.length} items from transcript ${transcriptId}`,
    );
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<AiExtractionJobData>, error: Error): Promise<void> {
    this.logger.error(
      `AI extraction job ${job.id} failed after ${job.attemptsMade} attempts: ${error.message}`,
      error.stack,
    );

    // Mark transcript as failed
    await this.prisma.transcript.update({
      where: { id: job.data.transcriptId },
      data: {
        status: TranscriptStatus.FAILED,
        processingError: error.message,
      },
    });

    await this.prisma.meeting.update({
      where: { id: job.data.meetingId },
      data: { status: 'FAILED' },
    });
  }
}
