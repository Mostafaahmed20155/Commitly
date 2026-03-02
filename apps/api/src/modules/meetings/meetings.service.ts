import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { StorageService } from '../../shared/storage/storage.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QUEUE_AI_EXTRACTION, JOB_EXTRACT_ACTION_ITEMS } from '../../shared/queue/queue.module';
import { MeetingSource, MeetingStatus, TranscriptStatus } from '@prisma/client';
import { IsString, IsOptional, IsDateString, IsEnum, IsArray } from 'class-validator';
import { TranscriptSegment } from '../ai/types/extraction.types';

export class CreateMeetingDto {
  @IsString() title!: string;
  @IsOptional() @IsString() description?: string;
  @IsEnum(MeetingSource) source!: MeetingSource;
  @IsDateString() startTime!: string;
  @IsOptional() @IsDateString() endTime?: string;
  @IsOptional() @IsString() externalId?: string;
  @IsOptional() @IsArray() attendees?: Array<{ name: string; email?: string }>;
}

@Injectable()
export class MeetingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    @InjectQueue(QUEUE_AI_EXTRACTION) private readonly aiQueue: Queue,
  ) {}

  async create(organizationId: string, userId: string, dto: CreateMeetingDto) {
    return this.prisma.meeting.create({
      data: {
        organizationId,
        organizerId: userId,
        title: dto.title,
        description: dto.description,
        source: dto.source,
        startTime: new Date(dto.startTime),
        endTime: dto.endTime ? new Date(dto.endTime) : undefined,
        externalId: dto.externalId,
        attendees: dto.attendees ?? [],
      },
    });
  }

  async findAll(organizationId: string, page = 1, limit = 20) {
    const [meetings, total] = await Promise.all([
      this.prisma.meeting.findMany({
        where: { organizationId, deletedAt: null },
        include: {
          organizer: { select: { id: true, name: true, avatarUrl: true } },
          _count: { select: { actionItems: true } },
        },
        orderBy: { startTime: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.meeting.count({ where: { organizationId, deletedAt: null } }),
    ]);

    return { meetings, pagination: { total, page, limit, pages: Math.ceil(total / limit) } };
  }

  async findOne(id: string, organizationId: string) {
    const meeting = await this.prisma.meeting.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: {
        organizer: { select: { id: true, name: true, email: true, avatarUrl: true } },
        transcript: { select: { id: true, status: true, durationSeconds: true, rawWordCount: true } },
        actionItems: {
          where: { deletedAt: null },
          include: { assignee: { select: { id: true, name: true, avatarUrl: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!meeting) throw new NotFoundException('Meeting not found');
    return meeting;
  }

  /**
   * Ingest a transcript for an existing meeting.
   * Stores raw content to S3, creates Transcript record, enqueues AI extraction.
   */
  async ingestTranscript(
    meetingId: string,
    organizationId: string,
    segments: TranscriptSegment[],
  ) {
    const meeting = await this.prisma.meeting.findFirst({
      where: { id: meetingId, organizationId, deletedAt: null },
    });

    if (!meeting) throw new NotFoundException('Meeting not found');

    const totalChars = segments.reduce((sum, s) => sum + s.text.length, 0);
    const isLargeTranscript = totalChars > 100_000;

    // For large transcripts, store in S3 instead of inline
    let s3Key: string | undefined;
    let inlineSegments = segments;

    if (isLargeTranscript) {
      s3Key = this.storage.transcriptKey(organizationId, meetingId);
      await this.storage.upload({
        key: s3Key,
        body: JSON.stringify({ segments }),
        contentType: 'application/json',
        metadata: { meetingId, organizationId },
      });
      inlineSegments = []; // Don't store inline
    }

    // Create or update transcript record
    const transcript = await this.prisma.transcript.upsert({
      where: { meetingId },
      create: {
        meetingId,
        status: TranscriptStatus.PENDING,
        s3Key,
        speakerSegments: (isLargeTranscript ? [] : segments) as object[],
        rawWordCount: segments.reduce((sum, s) => sum + s.text.split(' ').length, 0),
        durationSeconds: segments.length > 0
          ? Math.round((segments[segments.length - 1].endMs - segments[0].startMs) / 1000)
          : undefined,
      },
      update: {
        status: TranscriptStatus.PROCESSING,
        s3Key,
        speakerSegments: (isLargeTranscript ? [] : segments) as object[],
        processingError: null,
      },
    });

    // Update meeting status
    await this.prisma.meeting.update({
      where: { id: meetingId },
      data: { status: MeetingStatus.PROCESSING },
    });

    // Enqueue AI extraction
    await this.aiQueue.add(JOB_EXTRACT_ACTION_ITEMS, {
      transcriptId: transcript.id,
      meetingId,
      organizationId,
    });

    return { transcriptId: transcript.id, status: 'processing' };
  }

  async softDelete(id: string, organizationId: string, userId: string) {
    const meeting = await this.prisma.meeting.findFirst({
      where: { id, organizationId, deletedAt: null },
    });

    if (!meeting) throw new NotFoundException('Meeting not found');
    if (meeting.organizerId !== userId) {
      throw new ForbiddenException('Only the meeting organizer can delete it');
    }

    return this.prisma.meeting.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }
}
