import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../database/prisma.service';
import { EncryptionService } from '../../../shared/encryption/encryption.service';
import axios from 'axios';
import { IntegrationStatus } from '@prisma/client';

const GCAL_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GCAL_TOKEN_URL = 'https://oauth2.googleapis.com/token';

@Injectable()
export class GoogleCalendarService {
  private readonly logger = new Logger(GoogleCalendarService.name);
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly callbackUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly config: ConfigService,
  ) {
    this.clientId = this.config.get<string>('google.clientId')!;
    this.clientSecret = this.config.get<string>('google.clientSecret')!;
    this.callbackUrl = this.config.get<string>('googleCalendar.callbackUrl')!;
  }

  getAuthorizationUrl(organizationId: string): string {
    const state = Buffer.from(JSON.stringify({ organizationId })).toString('base64');
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.callbackUrl,
      response_type: 'code',
      scope: 'https://www.googleapis.com/auth/calendar.readonly',
      access_type: 'offline',
      prompt: 'consent',
      state,
    });
    return `${GCAL_AUTH_URL}?${params.toString()}`;
  }

  async handleCallback(code: string, organizationId: string): Promise<void> {
    const response = await axios.post<{
      access_token: string;
      refresh_token?: string;
      expires_in: number;
    }>(GCAL_TOKEN_URL, new URLSearchParams({
      code,
      client_id: this.clientId,
      client_secret: this.clientSecret,
      redirect_uri: this.callbackUrl,
      grant_type: 'authorization_code',
    }).toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });

    const { access_token, refresh_token, expires_in } = response.data;
    const expiresAt = new Date(Date.now() + expires_in * 1000);

    await this.prisma.integration.upsert({
      where: { organizationId_type: { organizationId, type: 'GOOGLE_CALENDAR' } },
      create: {
        organizationId,
        type: 'GOOGLE_CALENDAR',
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

    this.logger.log(`Google Calendar integration connected for org: ${organizationId}`);
  }

  async isConnected(organizationId: string): Promise<boolean> {
    const integration = await this.prisma.integration.findUnique({
      where: { organizationId_type: { organizationId, type: 'GOOGLE_CALENDAR' } },
      select: { status: true },
    });
    return integration?.status === IntegrationStatus.ACTIVE;
  }

  async disconnect(organizationId: string): Promise<void> {
    await this.prisma.integration.updateMany({
      where: { organizationId, type: 'GOOGLE_CALENDAR' },
      data: { status: IntegrationStatus.REVOKED, revokedAt: new Date() },
    });
    this.logger.log(`Google Calendar integration revoked for org: ${organizationId}`);
  }
}
