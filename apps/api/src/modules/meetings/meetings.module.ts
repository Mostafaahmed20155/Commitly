import { Module } from '@nestjs/common';
import { MeetingsController } from './meetings.controller';
import { MeetingsService } from './meetings.service';
import { StorageService } from '../../shared/storage/storage.service';

@Module({
  controllers: [MeetingsController],
  providers: [MeetingsService, StorageService],
  exports: [MeetingsService],
})
export class MeetingsModule {}
