import { Module } from '@nestjs/common';
import { GoogleCalendarService } from './google-calendar.service';
import { GoogleCalendarController } from './google-calendar.controller';
import { EncryptionService } from '../../../shared/encryption/encryption.service';

@Module({
  controllers: [GoogleCalendarController],
  providers: [GoogleCalendarService, EncryptionService],
  exports: [GoogleCalendarService],
})
export class GoogleCalendarModule {}
