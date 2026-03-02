import { Injectable, Logger, ForbiddenException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { User, UserRole } from '@prisma/client';
import { JwtPayload } from './strategies/jwt.strategy';
import * as bcrypt from 'bcrypt';
import { RegisterDto } from './dto/auth.dto';
import { LoginDto } from './dto/auth.dto';

export interface GoogleUserPayload {
  googleId: string;
  email: string;
  name: string;
  avatarUrl?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    name: string;
    role: UserRole;
    organizationId: string;
    organizationName: string;
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Find or create a user from Google OAuth.
   * On first login, creates a personal organization for the user.
   * On subsequent logins, returns the existing user.
   *
   * If an organization already exists for the email domain,
   * the user joins that organization as MEMBER.
   */
  async findOrCreateGoogleUser(payload: GoogleUserPayload): Promise<User> {
    const { googleId, email, name, avatarUrl } = payload;

    // Check for existing user by Google ID
    let user = await this.prisma.user.findUnique({
      where: { googleId },
    });

    if (user) {
      // Update last login
      return this.prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date(), avatarUrl },
      });
    }

    // Check for existing user by email (invited user)
    const existingByEmail = await this.prisma.user.findFirst({
      where: { email, deletedAt: null },
    });

    if (existingByEmail) {
      return this.prisma.user.update({
        where: { id: existingByEmail.id },
        data: { googleId, lastLoginAt: new Date(), avatarUrl },
      });
    }

    // New user: create organization + user in a transaction
    const emailDomain = email.split('@')[1];
    const orgSlug = this.generateSlug(emailDomain || name);

    const result = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: `${name}'s Organization`,
          slug: orgSlug,
          domain: emailDomain,
        },
      });

      const newUser = await tx.user.create({
        data: {
          organizationId: org.id,
          email,
          name,
          avatarUrl,
          googleId,
          role: UserRole.ADMIN, // First user in org is admin
          lastLoginAt: new Date(),
        },
      });

      return newUser;
    });

    this.logger.log(`New user registered: ${email}`);
    return result;
  }

  /**
   * Issue JWT access + refresh tokens.
   */
  async generateTokens(user: User): Promise<AuthTokens> {
    const org = await this.prisma.organization.findUnique({
      where: { id: user.organizationId },
    });

    if (!org) throw new ForbiddenException('Organization not found');

    const payload: JwtPayload = {
      sub: user.id,
      orgId: user.organizationId,
      email: user.email,
      role: user.role,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        expiresIn: this.config.get<string>('jwt.expiresIn'),
      }),
      this.jwtService.signAsync(payload, {
        expiresIn: this.config.get<string>('jwt.refreshExpiresIn'),
        secret: `${this.config.get('jwt.secret')}_refresh`,
      }),
    ]);

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        organizationId: user.organizationId,
        organizationName: org.name,
      },
    };
  }

  async refreshTokens(refreshToken: string): Promise<AuthTokens> {
    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(refreshToken, {
        secret: `${this.config.get('jwt.secret')}_refresh`,
      });

      const user = await this.prisma.user.findFirst({
        where: { id: payload.sub, deletedAt: null, status: 'ACTIVE' },
      });

      if (!user) throw new ForbiddenException('User not found');
      return this.generateTokens(user);
    } catch {
      throw new ForbiddenException('Invalid or expired refresh token');
    }
  }

  /**
   * Register a new user with email + password.
   */
  async register(dto: RegisterDto): Promise<AuthTokens> {
    const existing = await this.prisma.user.findFirst({
      where: { email: dto.email, deletedAt: null },
    });
    if (existing) throw new ConflictException('Email already registered');

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const emailDomain = dto.email.split('@')[1];
    const orgSlug = this.generateSlug(emailDomain || dto.name);

    const user = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: `${dto.name}'s Organization`,
          slug: orgSlug,
          domain: emailDomain,
        },
      });
      return tx.user.create({
        data: {
          organizationId: org.id,
          email: dto.email,
          name: dto.name,
          passwordHash,
          role: UserRole.ADMIN,
          lastLoginAt: new Date(),
        },
      });
    });

    this.logger.log(`New user registered: ${dto.email}`);
    return this.generateTokens(user);
  }

  /**
   * Login with email + password.
   */
  async loginWithPassword(dto: LoginDto): Promise<AuthTokens> {
    const user = await this.prisma.user.findFirst({
      where: { email: dto.email, deletedAt: null, status: 'ACTIVE' },
    });

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const match = await bcrypt.compare(dto.password, user.passwordHash);
    if (!match) throw new UnauthorizedException('Invalid credentials');

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return this.generateTokens(user);
  }

  private generateSlug(base: string): string {
    const slug = base
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .substring(0, 50);

    const suffix = Math.random().toString(36).substring(2, 7);
    return `${slug}-${suffix}`;
  }
}
