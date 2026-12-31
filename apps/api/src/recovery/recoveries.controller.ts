import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { actorOf, type Caller, Me } from '../auth/auth.guard';
import { ConflictDto, RecoveryDetail, RecoveryQuery } from './recovery.dto';
import { RecoveryQueries } from './recovery.queries';
import { RecoveryService } from './recovery.service';

@ApiTags('Recovery')
@Controller('recoveries')
export class RecoveriesController {
  constructor(private readonly recovery: RecoveryService, private readonly queries: RecoveryQueries) {}

  @Get() list(@Me() me: Caller, @Query() query: RecoveryQuery) { return this.queries.list(me.businessId, query); }
  @Get(':id') detail(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string): Promise<RecoveryDetail> { return this.queries.detail(me.businessId, id); }

  /** Rechecks the diary, then turns the hold into a booking. */
  @HttpCode(200) @Post(':id/confirm')
  confirm(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string) { return this.recovery.confirm(me.businessId, id, actorOf(me)); }

  @HttpCode(200) @Post(':id/conflict')
  async conflict(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConflictDto): Promise<RecoveryDetail> {
    await this.recovery.reportConflict(me.businessId, id, actorOf(me), dto.reason);
    return this.queries.detail(me.businessId, id);
  }
  /** After EXHAUSTED: look at the waitlist again. Nobody is asked twice. */
  @HttpCode(200) @Post(':id/search')
  async search(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string): Promise<RecoveryDetail> {
    await this.recovery.searchAgain(me.businessId, id, actorOf(me));
    return this.queries.detail(me.businessId, id);
  }
  @HttpCode(200) @Post(':id/close')
  async close(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string): Promise<RecoveryDetail> {
    await this.recovery.close(me.businessId, id, actorOf(me));
    return this.queries.detail(me.businessId, id);
  }
}
