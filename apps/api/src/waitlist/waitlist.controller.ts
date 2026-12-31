import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { actorOf, type Caller, Me } from '../auth/auth.guard';
import { EntryActionDto, EntryPatchDto, StaffEntryDto, WaitlistQuery } from './waitlist.dto';
import { WaitlistService } from './waitlist.service';

@ApiTags('Waitlist')
@Controller('waitlist')
export class WaitlistController {
  constructor(private readonly waitlist: WaitlistService) {}
  @Get() list(@Me() me: Caller, @Query() query: WaitlistQuery) { return this.waitlist.list(me.businessId, query); }
  @Post() add(@Me() me: Caller, @Body() dto: StaffEntryDto) { return this.waitlist.add(me.businessId, dto, actorOf(me)); }
  @Patch(':id') edit(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EntryPatchDto) { return this.waitlist.edit(me.businessId, id, dto, actorOf(me)); }
  @HttpCode(200) @Post(':id/status')
  act(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EntryActionDto) { return this.waitlist.act(me.businessId, id, dto, actorOf(me)); }
}
