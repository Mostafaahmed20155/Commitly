import {
  Controller,
  Get,
  Post,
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
import { AsanaService, AsanaProject } from './asana.service';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../../../common/decorators/current-user.decorator';

@ApiTags('integrations/asana')
@Controller('integrations/asana')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class AsanaController {
  constructor(
    private readonly asanaService: AsanaService,
    private readonly config: ConfigService,
  ) {}

  @Get('connect')
  @ApiOperation({ summary: 'Start Asana OAuth flow' })
  connect(@CurrentUser() user: AuthenticatedUser, @Res() res: Response): void {
    const url = this.asanaService.getAuthorizationUrl(user.organizationId);
    res.redirect(url);
  }

  @Get('callback')
  @ApiOperation({ summary: 'Asana OAuth callback' })
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() res: Response,
  ): Promise<void> {
    const { organizationId } = JSON.parse(Buffer.from(state, 'base64').toString('utf8'));
    await this.asanaService.handleCallback(code, organizationId);
    const webUrl = this.config.get<string>('webUrl');
    res.redirect(`${webUrl}/settings?connected=asana`);
  }

  @Get('status')
  @ApiOperation({ summary: 'Check Asana connection status' })
  async status(@CurrentUser() user: AuthenticatedUser): Promise<{ connected: boolean }> {
    const connected = await this.asanaService.isConnected(user.organizationId);
    return { connected };
  }

  @Get('projects')
  @ApiOperation({ summary: 'List Asana projects for org' })
  listProjects(@CurrentUser() user: AuthenticatedUser): Promise<AsanaProject[]> {
    return this.asanaService.listProjects(user.organizationId);
  }

  @Delete('disconnect')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Disconnect Asana integration' })
  disconnect(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    return this.asanaService.disconnect(user.organizationId);
  }
}
