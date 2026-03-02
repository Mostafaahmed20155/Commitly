import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

/**
 * AES-256-GCM encryption for sensitive data at rest.
 * Used for OAuth access/refresh tokens stored in the database.
 *
 * Each encryption call produces a unique IV, preventing pattern analysis.
 * GCM provides authenticated encryption — data integrity is verified on decrypt.
 */
@Injectable()
export class EncryptionService {
  private readonly logger = new Logger(EncryptionService.name);
  private readonly algorithm = 'aes-256-gcm';
  private readonly key: Buffer;

  constructor(private readonly config: ConfigService) {
    const keyHex = this.config.get<string>('encryption.key');
    if (!keyHex || keyHex.length < 64) {
      throw new Error('ENCRYPTION_KEY must be at least 64 hex characters (32 bytes)');
    }
    this.key = Buffer.from(keyHex, 'hex');
  }

  /**
   * Encrypt plaintext using AES-256-GCM.
   * Returns base64-encoded string: IV:AuthTag:CipherText
   */
  encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(this.algorithm, this.key, iv);

    const encrypted = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ]);

    const authTag = cipher.getAuthTag();

    // Format: base64(iv):base64(authTag):base64(ciphertext)
    return [
      iv.toString('base64'),
      authTag.toString('base64'),
      encrypted.toString('base64'),
    ].join(':');
  }

  /**
   * Decrypt ciphertext produced by encrypt().
   * Throws on authentication failure (tampered data).
   */
  decrypt(ciphertext: string): string {
    const parts = ciphertext.split(':');
    if (parts.length !== 3) {
      throw new Error('Invalid ciphertext format');
    }

    const [ivBase64, authTagBase64, encryptedBase64] = parts;
    const iv = Buffer.from(ivBase64, 'base64');
    const authTag = Buffer.from(authTagBase64, 'base64');
    const encrypted = Buffer.from(encryptedBase64, 'base64');

    const decipher = crypto.createDecipheriv(this.algorithm, this.key, iv);
    decipher.setAuthTag(authTag);

    try {
      const decrypted = Buffer.concat([
        decipher.update(encrypted),
        decipher.final(),
      ]);
      return decrypted.toString('utf8');
    } catch {
      // Don't leak details about why decryption failed
      throw new Error('Decryption failed: data may be corrupted or tampered');
    }
  }

  /**
   * Safely encrypt — returns null if input is null/undefined.
   * Convenient for optional token fields.
   */
  encryptOptional(value: string | null | undefined): string | null {
    if (!value) return null;
    return this.encrypt(value);
  }

  /**
   * Safely decrypt — returns null if input is null/undefined.
   */
  decryptOptional(value: string | null | undefined): string | null {
    if (!value) return null;
    return this.decrypt(value);
  }
}
