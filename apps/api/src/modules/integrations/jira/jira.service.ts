import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../database/prisma.service';
import { EncryptionService } from '../../../shared/encryption/encryption.service';
import axios from 'axios';
import { IntegrationStatus } from '@prisma/client';

@Injectable()
export class JiraService {
  private readonly logger = new Logger(JiraService.name);
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly redirectUri: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly config: ConfigService,
  ) {
    this.clientId = this.config.get<string>('jira.clientId')!;
    this.clientSecret = this.config.get<string>('jira.clientSecret')!;
    this.redirectUri = this.config.get<string>('jira.redirectUri')!;
  }

  getAuthorizationUrl(organizationId: string): string {
    const state = Buffer.from(JSON.stringify({ organizationId })).toString('base64');
    const params = new URLSearchParams({
      audience: 'api.atlassian.com',
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: 'read:jira-work offline_access',
      prompt: 'consent',
      state,
    });
    return `https://auth.atlassian.com/authorize?${params.toString()}`;
  }

  async handleCallback(code: string, organizationId: string): Promise<void> {
    const response = await axios.post<{
      access_token: string;
      refresh_token?: string;
      expires_in: number;
    }>('https://auth.atlassian.com/oauth/token', {
      grant_type: 'authorization_code',
      client_id: this.clientId,
      client_secret: this.clientSecret,
      code,
      redirect_uri: this.redirectUri,
    });

    const { access_token, refresh_token, expires_in } = response.data;
    const expiresAt = new Date(Date.now() + expires_in * 1000);

    await this.prisma.integration.upsert({
      where: { organizationId_type: { organizationId, type: 'JIRA' } },
      create: {
        organizationId,
        type: 'JIRA',
        status: IntegrationStatus.ACTIVE,
        accessTokenEnc: this.encryption.encrypt(access_token),
        refreshTokenEnc: refresh_token ? this.encryption.encrypt(refresh_token) : undefined,
        tokenExpiresAt: expiresAt,
      },
      update: {
        status: IntegrationStatus.ACTIVE,
        accessTokenEnc: this.encryption.encrypt(access_token),
        refreshTokenEnc: refresh_token ? this.encryption.encrypt(refresh_token) : undefined,
        tokenExpiresAt: expiresAt,
      },
    });

    this.logger.log(`Jira integration connected for org: ${organizationId}`);
  }

  async isConnected(organizationId: string): Promise<boolean> {
    const integration = await this.prisma.integration.findUnique({
      where: { organizationId_type: { organizationId, type: 'JIRA' } },
      select: { status: true },
    });
    return integration?.status === IntegrationStatus.ACTIVE;
  }

  async disconnect(organizationId: string): Promise<void> {
    await this.prisma.integration.updateMany({
      where: { organizationId, type: 'JIRA' },
      data: { status: IntegrationStatus.REVOKED, revokedAt: new Date() },
    });
    this.logger.log(`Jira integration revoked for org: ${organizationId}`);
  }
}
