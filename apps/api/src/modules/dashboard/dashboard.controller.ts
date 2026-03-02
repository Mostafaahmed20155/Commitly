import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { DashboardService } from './dashboard.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../../common/decorators/current-user.decorator';

@ApiTags('dashboard')
@Controller('dashboard')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  @ApiOperation({ summary: 'Get dashboard metrics' })
  getMetrics(@CurrentUser() user: AuthenticatedUser) {
    return this.dashboardService.getMetrics(user.organizationId);
  }

  @Get('meetings/:meetingId/tasks')
  @ApiOperation({ summary: 'Get tasks for a specific meeting' })
  getTasksByMeeting(
    @Param('meetingId') meetingId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.dashboardService.getTasksByMeeting(meetingId, user.organizationId);
  }
}
