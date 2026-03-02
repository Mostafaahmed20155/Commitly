import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../database/prisma.service';
import { EncryptionService } from '../../../shared/encryption/encryption.service';
import axios from 'axios';
import { IntegrationStatus } from '@prisma/client';

const ZOOM_TOKEN_URL = 'https://zoom.us/oauth/token';

@Injectable()
export class ZoomIntegrationService {
  private readonly logger = new Logger(ZoomIntegrationService.name);
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly redirectUri: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly config: ConfigService,
  ) {
    this.clientId = this.config.get<string>('zoom.clientId')!;
    this.clientSecret = this.config.get<string>('zoom.clientSecret')!;
    this.redirectUri = this.config.get<string>('zoom.redirectUri')!;
  }

  getAuthorizationUrl(organizationId: string): string {
    const state = Buffer.from(JSON.stringify({ organizationId })).toString('base64');
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      state,
    });
    return `https://zoom.us/oauth/authorize?${params.toString()}`;
  }

  async handleCallback(code: string, organizationId: string): Promise<void> {
    const credentials = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');
    const response = await axios.post<{
      access_token: string;
      refresh_token: string;
      expires_in: number;
    }>(ZOOM_TOKEN_URL, new URLSearchParams({
      code,
      redirect_uri: this.redirectUri,
      grant_type: 'authorization_code',
    }).toString(), {
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });

    const { access_token, refresh_token, expires_in } = response.data;
    const expiresAt = new Date(Date.now() + expires_in * 1000);

    await this.prisma.integration.upsert({
      where: { organizationId_type: { organizationId, type: 'ZOOM' } },
      create: {
        organizationId,
        type: 'ZOOM',
        status: IntegrationStatus.ACTIVE,
        accessTokenEnc: this.encryption.encrypt(access_token),
        refreshTokenEnc: this.encryption.encrypt(refresh_token),
        tokenExpiresAt: expiresAt,
      },
      update: {
        status: IntegrationStatus.ACTIVE,
        accessTokenEnc: this.encryption.encrypt(access_token),
        refreshTokenEnc: this.encryption.encrypt(refresh_token),
        tokenExpiresAt: expiresAt,
      },
    });

    this.logger.log(`Zoom integration connected for org: ${organizationId}`);
  }

  async isConnected(organizationId: string): Promise<boolean> {
    const integration = await this.prisma.integration.findUnique({
      where: { organizationId_type: { organizationId, type: 'ZOOM' } },
      select: { status: true },
    });
    return integration?.status === IntegrationStatus.ACTIVE;
  }

  async disconnect(organizationId: string): Promise<void> {
    await this.prisma.integration.updateMany({
      where: { organizationId, type: 'ZOOM' },
      data: { status: IntegrationStatus.REVOKED, revokedAt: new Date() },
    });
    this.logger.log(`Zoom integration revoked for org: ${organizationId}`);
  }
}
