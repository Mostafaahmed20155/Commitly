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
import { ActionItemsService } from './action-items.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import {
  ApproveActionItemDto,
  BulkActionDto,
  ActionItemFilterDto,
} from './dto/action-item.dto';

@ApiTags('action-items')
@Controller('action-items')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ActionItemsController {
  constructor(private readonly service: ActionItemsService) {}

  @Get()
  @ApiOperation({ summary: 'List action items with filters' })
  findAll(@CurrentUser() user: AuthenticatedUser, @Query() filters: ActionItemFilterDto) {
    return this.service.findAll(user.organizationId, filters);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get single action item' })
  findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.findOne(id, user.organizationId);
  }

  @Post(':id/approve')
  @ApiOperation({ summary: 'Approve (with optional edit) an action item' })
  approve(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ApproveActionItemDto,
  ) {
    return this.service.approve(id, user, dto);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject an action item' })
  reject(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.reject(id, user);
  }

  @Post('bulk')
  @ApiOperation({ summary: 'Bulk approve or reject action items' })
  bulkAction(@CurrentUser() user: AuthenticatedUser, @Body() dto: BulkActionDto) {
    return this.service.bulkAction(user, dto);
  }

  @Post(':id/push-to-asana')
  @ApiOperation({ summary: 'Push approved item to Asana' })
  pushToAsana(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { asanaProjectGid: string },
  ) {
    return this.service.pushToAsana(id, user, body.asanaProjectGid);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete action item' })
  remove(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.service.remove(id, user);
  }
}
