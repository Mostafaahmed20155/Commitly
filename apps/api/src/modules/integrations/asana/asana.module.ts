import { Module } from '@nestjs/common';
import { AsanaService } from './asana.service';
import { AsanaController } from './asana.controller';
import { EncryptionService } from '../../../shared/encryption/encryption.service';

@Module({
  controllers: [AsanaController],
  providers: [AsanaService, EncryptionService],
  exports: [AsanaService],
})
export class AsanaModule {}
