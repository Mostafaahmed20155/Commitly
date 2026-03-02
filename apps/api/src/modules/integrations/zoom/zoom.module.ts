import { Module } from '@nestjs/common';
import { ZoomIntegrationService } from './zoom.service';
import { ZoomIntegrationController } from './zoom.controller';
import { EncryptionService } from '../../../shared/encryption/encryption.service';

@Module({
  controllers: [ZoomIntegrationController],
  providers: [ZoomIntegrationService, EncryptionService],
  exports: [ZoomIntegrationService],
})
export class ZoomIntegrationModule {}
