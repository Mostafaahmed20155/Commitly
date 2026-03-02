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
import { JiraService } from './jira.service';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../../../common/decorators/current-user.decorator';
import { Public } from '../../../common/decorators/public.decorator';

@ApiTags('integrations/jira')
@Controller('integrations/jira')
export class JiraController {
  constructor(
    private readonly jiraService: JiraService,
    private readonly config: ConfigService,
  ) {}

  @Get('connect')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Start Jira OAuth flow' })
  connect(@CurrentUser() user: AuthenticatedUser, @Res() res: Response): void {
    const url = this.jiraService.getAuthorizationUrl(user.organizationId);
    res.redirect(url);
  }

  @Public()
  @Get('callback')
  @ApiOperation({ summary: 'Jira OAuth callback' })
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() res: Response,
  ): Promise<void> {
    const { organizationId } = JSON.parse(Buffer.from(state, 'base64').toString('utf8'));
    await this.jiraService.handleCallback(code, organizationId);
    const webUrl = this.config.get<string>('webUrl');
    res.redirect(`${webUrl}/settings?connected=jira`);
  }

  @Get('status')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Check Jira connection status' })
  async status(@CurrentUser() user: AuthenticatedUser): Promise<{ connected: boolean }> {
    const connected = await this.jiraService.isConnected(user.organizationId);
    return { connected };
  }

  @Delete('disconnect')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Disconnect Jira integration' })
  disconnect(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    return this.jiraService.disconnect(user.organizationId);
  }
}
