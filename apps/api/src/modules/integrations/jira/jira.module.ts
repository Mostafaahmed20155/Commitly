import { Module } from '@nestjs/common';
import { JiraService } from './jira.service';
import { JiraController } from './jira.controller';
import { EncryptionService } from '../../../shared/encryption/encryption.service';

@Module({
  controllers: [JiraController],
  providers: [JiraService, EncryptionService],
  exports: [JiraService],
})
export class JiraModule {}
