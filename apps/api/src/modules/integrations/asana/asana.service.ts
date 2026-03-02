import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../database/prisma.service';
import { EncryptionService } from '../../../shared/encryption/encryption.service';
import axios, { AxiosInstance } from 'axios';
import { IntegrationStatus } from '@prisma/client';

const ASANA_API_BASE = 'https://app.asana.com/api/1.0';
const ASANA_TOKEN_URL = 'https://app.asana.com/-/oauth_token';

export interface AsanaTask {
  gid: string;
  name: string;
  permalink_url: string;
  due_on?: string;
  assignee?: { gid: string; name: string };
}

export interface AsanaProject {
  gid: string;
  name: string;
  workspace: { gid: string; name: string };
}

interface AsanaCreateTaskPayload {
  name: string;
  notes?: string;
  due_on?: string;
  assignee?: string;
  projects: string[];
  custom_fields?: Record<string, string>;
}

/**
 * Asana integration service.
 *
 * Responsibilities:
 * - OAuth2 flow (auth URL generation + token exchange)
 * - Token refresh
 * - Task creation with retry
 * - Project listing
 * - Cross-tenant isolation via organizationId
 */
@Injectable()
export class AsanaService {
  private readonly logger = new Logger(AsanaService.name);
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly redirectUri: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly config: ConfigService,
  ) {
    this.clientId = this.config.get<string>('asana.clientId')!;
    this.clientSecret = this.config.get<string>('asana.clientSecret')!;
    this.redirectUri = this.config.get<string>('asana.redirectUri')!;
  }

  /**
   * Step 1: Generate OAuth authorization URL.
   * State parameter contains organizationId to associate the token after callback.
   */
  getAuthorizationUrl(organizationId: string): string {
    const state = Buffer.from(JSON.stringify({ organizationId, ts: Date.now() })).toString('base64');
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      state,
    });
    return `https://app.asana.com/-/oauth_authorize?${params.toString()}`;
  }

  /**
   * Step 2: Exchange authorization code for tokens.
   * Encrypts and persists tokens to the integration record.
   */
  async handleCallback(code: string, organizationId: string): Promise<void> {
    const response = await axios.post<{
      access_token: string;
      refresh_token: string;
      expires_in: number;
    }>(ASANA_TOKEN_URL, {
      grant_type: 'authorization_code',
      client_id: this.clientId,
      client_secret: this.clientSecret,
      redirect_uri: this.redirectUri,
      code,
    });

    const { access_token, refresh_token, expires_in } = response.data;
    const expiresAt = new Date(Date.now() + expires_in * 1000);

    await this.prisma.integration.upsert({
      where: {
        organizationId_type: {
          organizationId,
          type: 'ASANA',
        },
      },
      create: {
        organizationId,
        type: 'ASANA',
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

    this.logger.log(`Asana integration connected for org: ${organizationId}`);
  }

  /**
   * List Asana projects for the authenticated organization.
   * Used in the UI to let users select a destination project.
   */
  async listProjects(organizationId: string): Promise<AsanaProject[]> {
    const client = await this.getAuthorizedClient(organizationId);

    const response = await client.get<{ data: AsanaProject[] }>('/projects', {
      params: {
        limit: 100,
        opt_fields: 'gid,name,workspace.gid,workspace.name',
      },
    });

    return response.data.data;
  }

  /**
   * Create a task in Asana from an approved action item.
   * Implements retry with exponential backoff.
   * Returns the created task's GID and URL.
   */
  async createTask(
    organizationId: string,
    payload: AsanaCreateTaskPayload,
    maxRetries = 3,
  ): Promise<{ taskGid: string; taskUrl: string }> {
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const client = await this.getAuthorizedClient(organizationId);

        const response = await client.post<{ data: AsanaTask }>('/tasks', {
          data: payload,
        });

        const task = response.data.data;
        this.logger.log(`Asana task created: ${task.gid} for org: ${organizationId}`);

        return {
          taskGid: task.gid,
          taskUrl: task.permalink_url,
        };
      } catch (err: unknown) {
        lastError = err as Error;
        const axiosError = err as { response?: { status?: number }; message?: string };

        this.logger.warn(
          `Asana task creation attempt ${attempt}/${maxRetries} failed: ${axiosError.message}`,
        );

        // 401/403: token issue, attempt refresh once
        if (axiosError.response?.status === 401 && attempt === 1) {
          await this.refreshTokenForOrg(organizationId);
          continue;
        }

        // 4xx (not 429): don't retry, it's a client error
        if (
          axiosError.response?.status &&
          axiosError.response.status >= 400 &&
          axiosError.response.status < 500 &&
          axiosError.response.status !== 429
        ) {
          break;
        }

        // 5xx or 429: exponential backoff
        if (attempt < maxRetries) {
          const delay = Math.pow(2, attempt) * 1000;
          await this.sleep(delay);
        }
      }
    }

    throw new Error(`Asana task creation failed after ${maxRetries} attempts: ${lastError?.message}`);
  }

  /**
   * Check whether Asana is actively connected for an organization.
   */
  async isConnected(organizationId: string): Promise<boolean> {
    const integration = await this.prisma.integration.findUnique({
      where: { organizationId_type: { organizationId, type: 'ASANA' } },
      select: { status: true },
    });
    return integration?.status === IntegrationStatus.ACTIVE;
  }

  /**
   * Revoke integration for an organization.
   */
  async disconnect(organizationId: string): Promise<void> {
    await this.prisma.integration.updateMany({
      where: { organizationId, type: 'ASANA' },
      data: { status: IntegrationStatus.REVOKED, revokedAt: new Date() },
    });
    this.logger.log(`Asana integration revoked for org: ${organizationId}`);
  }

  /**
   * Get an Axios instance pre-authorized with a fresh access token.
   * Transparently refreshes token if expired.
   */
  private async getAuthorizedClient(organizationId: string): Promise<AxiosInstance> {
    const integration = await this.prisma.integration.findUnique({
      where: {
        organizationId_type: { organizationId, type: 'ASANA' },
      },
    });

    if (!integration || integration.status === IntegrationStatus.REVOKED) {
      throw new NotFoundException('Asana integration not found. Please reconnect.');
    }

    // Refresh token if it expires within the next 5 minutes
    if (integration.tokenExpiresAt && integration.tokenExpiresAt < new Date(Date.now() + 5 * 60 * 1000)) {
      await this.refreshTokenForOrg(organizationId);
      return this.getAuthorizedClient(organizationId);
    }

    const accessToken = this.encryption.decrypt(integration.accessTokenEnc);

    return axios.create({
      baseURL: ASANA_API_BASE,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      timeout: 15_000,
    });
  }

  /**
   * Refresh the Asana access token using the stored refresh token.
   */
  private async refreshTokenForOrg(organizationId: string): Promise<void> {
    const integration = await this.prisma.integration.findUnique({
      where: { organizationId_type: { organizationId, type: 'ASANA' } },
    });

    if (!integration?.refreshTokenEnc) {
      throw new BadRequestException('No refresh token available. Please reconnect Asana.');
    }

    const refreshToken = this.encryption.decrypt(integration.refreshTokenEnc);

    const response = await axios.post<{
      access_token: string;
      expires_in: number;
    }>(ASANA_TOKEN_URL, {
      grant_type: 'refresh_token',
      client_id: this.clientId,
      client_secret: this.clientSecret,
      refresh_token: refreshToken,
    });

    const { access_token, expires_in } = response.data;
    const expiresAt = new Date(Date.now() + expires_in * 1000);

    await this.prisma.integration.update({
      where: { organizationId_type: { organizationId, type: 'ASANA' } },
      data: {
        accessTokenEnc: this.encryption.encrypt(access_token),
        tokenExpiresAt: expiresAt,
        status: IntegrationStatus.ACTIVE,
      },
    });
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
