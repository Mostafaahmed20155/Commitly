import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { MeetingsService, CreateMeetingDto } from './meetings.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { TranscriptSegment } from '../ai/types/extraction.types';

@ApiTags('meetings')
@Controller('meetings')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class MeetingsController {
  constructor(private readonly meetingsService: MeetingsService) {}

  @Get()
  @ApiOperation({ summary: 'List meetings with pagination' })
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.meetingsService.findAll(
      user.organizationId,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 20,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get meeting with action items' })
  findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.meetingsService.findOne(id, user.organizationId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a meeting record' })
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateMeetingDto) {
    return this.meetingsService.create(user.organizationId, user.id, dto);
  }

  @Post(':id/transcript')
  @ApiOperation({ summary: 'Ingest transcript and trigger AI extraction' })
  ingestTranscript(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { segments: TranscriptSegment[] },
  ) {
    return this.meetingsService.ingestTranscript(id, user.organizationId, body.segments);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a meeting' })
  remove(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.meetingsService.softDelete(id, user.organizationId, user.id);
  }
}
