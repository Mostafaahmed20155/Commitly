import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Readable } from 'stream';

export interface UploadOptions {
  key: string;
  body: Buffer | string;
  contentType?: string;
  metadata?: Record<string, string>;
  serverSideEncryption?: boolean;
}

/**
 * S3-compatible storage abstraction.
 * Supports AWS S3, MinIO, DigitalOcean Spaces via endpoint override.
 * All uploads use server-side encryption by default.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(private readonly config: ConfigService) {
    const awsConfig = this.config.get('aws');
    this.bucket = awsConfig.s3Bucket;

    this.client = new S3Client({
      region: awsConfig.region,
      credentials: {
        accessKeyId: awsConfig.accessKeyId,
        secretAccessKey: awsConfig.secretAccessKey,
      },
      // Override for local MinIO or Spaces
      ...(awsConfig.s3Endpoint
        ? {
            endpoint: awsConfig.s3Endpoint,
            forcePathStyle: true,
          }
        : {}),
    });
  }

  /**
   * Upload a transcript or file to S3 with server-side encryption.
   * Returns the S3 key for storage in the database.
   */
  async upload(options: UploadOptions): Promise<string> {
    const { key, body, contentType = 'application/json', metadata = {} } = options;

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      ServerSideEncryption: 'AES256',
      Metadata: metadata,
    });

    await this.client.send(command);
    this.logger.debug(`Uploaded to S3: ${key}`);
    return key;
  }

  /**
   * Download a file from S3 and return as a Buffer.
   */
  async download(key: string): Promise<Buffer> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });

    const response = await this.client.send(command);
    const stream = response.Body as Readable;

    return new Promise((resolve, reject) => {
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => resolve(Buffer.concat(chunks)));
      stream.on('error', reject);
    });
  }

  /**
   * Generate a pre-signed URL for temporary access (e.g., audio playback).
   * Default expiry: 1 hour.
   */
  async getSignedUrl(key: string, expiresInSeconds = 3600): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  /**
   * Delete a file from S3.
   */
  async delete(key: string): Promise<void> {
    const command = new DeleteObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });
    await this.client.send(command);
    this.logger.debug(`Deleted from S3: ${key}`);
  }

  /**
   * Check if a key exists in S3.
   */
  async exists(key: string): Promise<boolean> {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Generate a consistent S3 key for transcript storage.
   * Format: transcripts/{organizationId}/{meetingId}/{date}.json
   */
  transcriptKey(organizationId: string, meetingId: string): string {
    const date = new Date().toISOString().split('T')[0];
    return `transcripts/${organizationId}/${meetingId}/${date}.json`;
  }
}
