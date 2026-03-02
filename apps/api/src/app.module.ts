import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { TerminusModule } from '@nestjs/terminus';

import { configurationFactory, validationSchema } from './config/configuration';
import { PrismaModule } from './database/prisma.module';
import { QueueModule } from './shared/queue/queue.module';

// Feature modules
import { AuthModule } from './modules/auth/auth.module';
import { MeetingsModule } from './modules/meetings/meetings.module';
import { ActionItemsModule } from './modules/action-items/action-items.module';
import { AiModule } from './modules/ai/ai.module';
import { AsanaModule } from './modules/integrations/asana/asana.module';
import { GoogleCalendarModule } from './modules/integrations/google-calendar/google-calendar.module';
import { ZoomIntegrationModule } from './modules/integrations/zoom/zoom.module';
import { SlackModule } from './modules/integrations/slack/slack.module';
import { JiraModule } from './modules/integrations/jira/jira.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';

// Workers
import { AiExtractionWorker } from './workers/ai-extraction.worker';
import { AsanaPushWorker } from './workers/asana-push.worker';
import { ReminderScheduler, ReminderWorker } from './workers/reminder.worker';

// Shared services
import { EncryptionService } from './shared/encryption/encryption.service';
import { StorageService } from './shared/storage/storage.service';
import { EmailService } from './shared/email/email.service';

// Health check
import { HealthController } from './health/health.controller';

@Module({
  imports: [
    // Configuration — validates env vars at startup
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configurationFactory],
      validationSchema,
      validationOptions: {
        allowUnknown: true,
        abortEarly: false,
      },
    }),

    // Rate limiting
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => [
        {
          ttl: config.get<number>('throttle.ttl')! * 1000,
          limit: config.get<number>('throttle.limit')!,
        },
      ],
      inject: [ConfigService],
    }),

    // Cron job scheduling for reminders
    ScheduleModule.forRoot(),

    // Health checks
    TerminusModule,

    // Database
    PrismaModule,

    // Queue infrastructure
    QueueModule,

    // Feature modules
    AuthModule,
    MeetingsModule,
    ActionItemsModule,
    AiModule,
    AsanaModule,
    GoogleCalendarModule,
    ZoomIntegrationModule,
    SlackModule,
    JiraModule,
    DashboardModule,
  ],
  controllers: [HealthController],
  providers: [
    // Shared infrastructure services
    EncryptionService,
    StorageService,
    EmailService,

    // Background workers
    AiExtractionWorker,
    AsanaPushWorker,
    ReminderScheduler,
    ReminderWorker,
  ],
})
export class AppModule {}
