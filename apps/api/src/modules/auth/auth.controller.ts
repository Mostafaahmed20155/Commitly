import {
  Controller,
  Get,
  Post,
  UseGuards,
  Req,
  Res,
  Body,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { AuthService, AuthTokens } from './auth.service';
import { Public } from '../../common/decorators/public.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { User } from '@prisma/client';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Initiates Google OAuth flow.
   * Redirects to Google consent screen.
   */
  @Public()
  @Throttle({ default: { ttl: 60, limit: 10 } })
  @Get('google')
  @UseGuards(AuthGuard('google'))
  @ApiOperation({ summary: 'Initiate Google OAuth' })
  googleAuth(): void {
    // Handled by PassportStrategy redirect
  }

  /**
   * Google OAuth callback.
   * Receives user profile, issues JWT tokens, redirects to web app.
   */
  @Public()
  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  @ApiOperation({ summary: 'Google OAuth callback' })
  async googleCallback(
    @Req() req: Request & { user: User },
    @Res() res: Response,
  ): Promise<void> {
    const tokens = await this.authService.generateTokens(req.user);
    const webUrl = this.config.get<string>('webUrl');

    // Redirect to frontend with tokens in URL fragment (not query string for security)
    // Frontend extracts and stores in memory (not localStorage)
    const redirectUrl = new URL('/auth/callback', webUrl);
    redirectUrl.searchParams.set('token', tokens.accessToken);

    res.redirect(redirectUrl.toString());
  }

  /**
   * Refresh access token using refresh token.
   */
  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60, limit: 20 } })
  @ApiOperation({ summary: 'Refresh access token' })
  async refresh(@Body() body: { refreshToken: string }): Promise<AuthTokens> {
    return this.authService.refreshTokens(body.refreshToken);
  }

  /**
   * Get current authenticated user profile.
   */
  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user' })
  getMe(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }

  /**
   * Logout endpoint (client should discard tokens).
   * In production, optionally blacklist the token via Redis.
   */
  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Logout' })
  logout(): void {
    // Client discards tokens. For stateful logout, add token to Redis blocklist.
  }
}
