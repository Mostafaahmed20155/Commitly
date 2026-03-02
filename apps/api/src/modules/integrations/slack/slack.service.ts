import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../database/prisma.service';
import { EncryptionService } from '../../../shared/encryption/encryption.service';
import axios from 'axios';
import { IntegrationStatus } from '@prisma/client';

@Injectable()
export class SlackService {
  private readonly logger = new Logger(SlackService.name);
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly redirectUri: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly config: ConfigService,
  ) {
    this.clientId = this.config.get<string>('slack.clientId')!;
    this.clientSecret = this.config.get<string>('slack.clientSecret')!;
    this.redirectUri = this.config.get<string>('slack.redirectUri')!;
  }

  getAuthorizationUrl(organizationId: string): string {
    const state = Buffer.from(JSON.stringify({ organizationId })).toString('base64');
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      scope: 'channels:read,chat:write',
      state,
    });
    return `https://slack.com/oauth/v2/authorize?${params.toString()}`;
  }

  async handleCallback(code: string, organizationId: string): Promise<void> {
    const response = await axios.post<{
      access_token: string;
      expires_in?: number;
    }>('https://slack.com/api/oauth.v2.access', new URLSearchParams({
      code,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      redirect_uri: this.redirectUri,
    }).toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });

    const { access_token, expires_in } = response.data;
    const expiresAt = expires_in ? new Date(Date.now() + expires_in * 1000) : undefined;

    await this.prisma.integration.upsert({
      where: { organizationId_type: { organizationId, type: 'SLACK' } },
      create: {
        organizationId,
        type: 'SLACK',
        status: IntegrationStatus.ACTIVE,
        accessTokenEnc: this.encryption.encrypt(access_token),
        tokenExpiresAt: expiresAt,
      },
      update: {
        status: IntegrationStatus.ACTIVE,
        accessTokenEnc: this.encryption.encrypt(access_token),
        tokenExpiresAt: expiresAt,
      },
    });

    this.logger.log(`Slack integration connected for org: ${organizationId}`);
  }

  async isConnected(organizationId: string): Promise<boolean> {
    const integration = await this.prisma.integration.findUnique({
      where: { organizationId_type: { organizationId, type: 'SLACK' } },
      select: { status: true },
    });
    return integration?.status === IntegrationStatus.ACTIVE;
  }

  async disconnect(organizationId: string): Promise<void> {
    await this.prisma.integration.updateMany({
      where: { organizationId, type: 'SLACK' },
      data: { status: IntegrationStatus.REVOKED, revokedAt: new Date() },
    });
    this.logger.log(`Slack integration revoked for org: ${organizationId}`);
  }
}
