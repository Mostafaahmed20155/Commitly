import { Module, Global } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';

// Queue names as constants — avoids magic strings across the codebase
export const QUEUE_TRANSCRIPT_PROCESSING = 'transcript-processing';
export const QUEUE_AI_EXTRACTION = 'ai-extraction';
export const QUEUE_ASANA_PUSH = 'asana-push';
export const QUEUE_REMINDERS = 'reminders';

// Job names
export const JOB_PROCESS_TRANSCRIPT = 'process-transcript';
export const JOB_EXTRACT_ACTION_ITEMS = 'extract-action-items';
export const JOB_PUSH_TO_ASANA = 'push-to-asana';
export const JOB_REMINDER_DAILY_DIGEST = 'reminder-daily-digest';
export const JOB_REMINDER_DUE_TOMORROW = 'reminder-due-tomorrow';
export const JOB_REMINDER_OVERDUE = 'reminder-overdue';

@Global()
@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('redis.host'),
          port: config.get<number>('redis.port'),
          password: config.get<string>('redis.password'),
          tls: config.get<string>('nodeEnv') === 'production' ? {} : undefined,
          maxRetriesPerRequest: null,
          retryStrategy: (times: number) => Math.min(times * 100, 3000),
        },
        defaultJobOptions: {
          removeOnComplete: { count: 100 },
          removeOnFail: { count: 500 },
          attempts: 3,
          backoff: {
            type: 'exponential',
            delay: 2000,
          },
        },
      }),
      inject: [ConfigService],
    }),
    BullModule.registerQueue(
      { name: QUEUE_TRANSCRIPT_PROCESSING },
      { name: QUEUE_AI_EXTRACTION },
      { name: QUEUE_ASANA_PUSH },
      { name: QUEUE_REMINDERS },
    ),
  ],
  exports: [BullModule],
})
export class QueueModule {}
