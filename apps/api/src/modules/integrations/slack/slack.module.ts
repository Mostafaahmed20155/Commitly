import { Module } from '@nestjs/common';
import { SlackService } from './slack.service';
import { SlackController } from './slack.controller';
import { EncryptionService } from '../../../shared/encryption/encryption.service';

@Module({
  controllers: [SlackController],
  providers: [SlackService, EncryptionService],
  exports: [SlackService],
})
export class SlackModule {}
