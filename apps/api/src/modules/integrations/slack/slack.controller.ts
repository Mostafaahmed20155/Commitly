import {
  Controller,
  Get,
  Delete,
  Query,
  UseGuards,
  Res,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { SlackService } from './slack.service';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';

@ApiTags('integrations/slack')
@Controller('integrations/slack')
export class SlackController {
  constructor(
    private readonly slackService: SlackService,
    private readonly config: ConfigService,
  ) {}

  @Get('connect')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start Slack OAuth flow' })
  connect(@CurrentUser() user: AuthenticatedUser, @Res() res: Response): void {
    const url = this.slackService.getAuthorizationUrl(user.organizationId);
    res.redirect(url);
  }

  @Public()
  @Get('callback')
  @ApiOperation({ summary: 'Slack OAuth callback' })
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() res: Response,
  ): Promise<void> {
    const { organizationId } = JSON.parse(Buffer.from(state, 'base64').toString('utf8'));
    await this.slackService.handleCallback(code, organizationId);
    const webUrl = this.config.get<string>('webUrl');
    res.redirect(`${webUrl}/settings?connected=slack`);
  }

  @Get('status')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Check Slack connection status' })
  async status(@CurrentUser() user: AuthenticatedUser): Promise<{ connected: boolean }> {
    const connected = await this.slackService.isConnected(user.organizationId);
    return { connected };
  }

  @Delete('disconnect')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Disconnect Slack integration' })
  disconnect(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    return this.slackService.disconnect(user.organizationId);
  }
}
