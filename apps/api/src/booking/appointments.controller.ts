import { Body, Controller, Delete, Get, Headers, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { actorOf, type Caller, Me } from '../auth/auth.guard';
import { invalid } from '../core/errors';
import { RecoveryService } from '../recovery/recovery.service';
import { AppointmentsService } from './appointments.service';
import { AppointmentView, BlockDto, CancelDto, CreateAppointmentDto, FreeTimesQuery, OutcomeDto, RangeQuery, UpdateAppointmentDto } from './booking.dto';

@ApiTags('Appointments')
@Controller()
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService, private readonly recovery: RecoveryService) {}

  @Get('calendar') calendar(@Me() me: Caller, @Query() query: RangeQuery) { return this.appointments.calendar(me.businessId, query); }

  @Get('availability') freeTimes(@Me() me: Caller, @Query() query: FreeTimesQuery) { return this.appointments.freeTimes(me.businessId, query); }
  @Post('availability/blocks') addBlock(@Me() me: Caller, @Body() dto: BlockDto) { return this.appointments.addBlock(me.businessId, dto); }
  @Delete('availability/blocks/:id')
  removeBlock(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string) { return this.appointments.removeBlock(me.businessId, id); }

  @ApiHeader({ name: 'Idempotency-Key', required: false, description: 'Same key, same booking' })
  @Post('appointments')
  create(@Me() me: Caller, @Body() dto: CreateAppointmentDto, @Headers('idempotency-key') key?: string): Promise<AppointmentView> {
    if (key && key.length > 100) throw invalid('Idempotency-Key', 'The idempotency key is too long.');
    return this.appointments.create(me.businessId, dto, key, actorOf(me));
  }

  @Get('appointments/:id') get(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string) { return this.appointments.get(me.businessId, id); }

  @Patch('appointments/:id')
  update(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAppointmentDto): Promise<AppointmentView> {
    return this.appointments.update(me.businessId, id, dto, actorOf(me));
  }

  /** Idempotent: a repeated request returns the same opening. */
  @HttpCode(200) @Post('appointments/:id/cancel')
  cancel(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelDto) {
    return this.recovery.cancelAppointment(me.businessId, id, actorOf(me), dto);
  }

  @HttpCode(200) @Post('appointments/:id/outcome')
  outcome(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string, @Body() dto: OutcomeDto): Promise<AppointmentView> {
    return this.appointments.outcome(me.businessId, id, dto, actorOf(me));
  }
}
