import { Body, Controller, Delete, Get, Injectable, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type Caller, Me, OwnerOnly } from '../auth/auth.guard';
import { Clock } from '../core/clock';
import { Database, Tx } from '../core/database';
import { conflict, invalid, notFound } from '../core/errors';
import { Realtime } from '../realtime/realtime.gateway';
import { HoursDto, ServiceDto, StaffDto, StudioDto } from './studio.dto';

const MAX_PERIODS = 4;
/** Sorted working periods, or the reason they cannot be saved. */
export function checkHours(hours: HoursDto[]) {
  const sorted = [...hours].sort((a, b) => a.weekday - b.weekday || a.startMin - b.startMin);
  for (const [i, h] of sorted.entries()) {
    if (h.endMin <= h.startMin) throw invalid('hours', 'Closing time must be after opening time.');
    const previous = sorted[i - 1];
    if (previous?.weekday === h.weekday && h.startMin <= previous.endMin) throw invalid('hours', 'Leave a break between two working periods on the same day.');
    if (sorted.filter((x) => x.weekday === h.weekday).length > MAX_PERIODS) throw invalid('hours', `Use up to ${MAX_PERIODS} working periods a day.`);
  }
  return sorted;
}

@Injectable()
export class StudioService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly realtime: Realtime) {}

  async studio(businessId: string) {
    const b = await this.db.business.findUniqueOrThrow({ where: { id: businessId } });
    return {
      id: b.id, slug: b.slug, name: b.name, type: b.type, city: b.city, timezone: b.timezone, currency: b.currency, offerMinutes: b.offerMinutes,
      holdMinutes: b.holdMinutes, minNoticeMinutes: b.minNoticeMinutes, quietStartMin: b.quietStartMin, quietEndMin: b.quietEndMin,
    };
  }

  async updateStudio(businessId: string, dto: StudioDto) {
    const { name, type, city, timezone, currency, offerMinutes, holdMinutes, minNoticeMinutes, quietStartMin, quietEndMin } = dto;
    const current = await this.db.business.findUniqueOrThrow({ where: { id: businessId } });
    if (currency && currency !== current.currency) {
      const priced = (await this.db.service.count({ where: { businessId } })) + (await this.db.appointment.count({ where: { businessId } }));
      if (priced) throw invalid('currency', 'The currency cannot change once there are services or bookings.');
    }
    if (timezone && timezone !== current.timezone) {
      if (await this.db.appointment.count({ where: { businessId } })) throw invalid('timezone', 'The time zone cannot change once there are bookings.');
    }
    await this.db.business.update({
      where: { id: businessId }, data: { name, type, city, timezone, currency, offerMinutes, holdMinutes, minNoticeMinutes, quietStartMin, quietEndMin },
    });
    this.realtime.changed(businessId);
    return this.studio(businessId);
  }

  async staff(businessId: string) {
    const rows = await this.db.staff.findMany({
      where: { businessId, archivedAt: null }, include: { services: true, hours: { orderBy: [{ weekday: 'asc' }, { startMin: 'asc' }] } }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map((s) => ({
      id: s.id, name: s.name, color: s.color, serviceIds: s.services.map((x) => x.serviceId),
      hours: s.hours.map(({ weekday, startMin, endMin }) => ({ weekday, startMin, endMin })),
    }));
  }

  async saveStaff(businessId: string, id: string | null, dto: StaffDto) {
    const hours = checkHours(dto.hours);
    const serviceIds = [...new Set(dto.serviceIds)];
    await this.db.tx(async (tx) => {
      if ((await tx.service.count({ where: { businessId, archivedAt: null, id: { in: serviceIds } } })) !== serviceIds.length) {
        throw invalid('serviceIds', 'Choose services from your list.');
      }
      let staffId = id;
      if (staffId) {
        await this.liveStaff(tx, businessId, staffId);
        await tx.staff.update({ where: { id: staffId }, data: { name: dto.name, color: dto.color } });
        await tx.staffService.deleteMany({ where: { staffId } });
        await tx.staffHours.deleteMany({ where: { staffId } });
      } else {
        const sortOrder = await tx.staff.count({ where: { businessId } });
        ({ id: staffId } = await tx.staff.create({ data: { businessId, name: dto.name, color: dto.color, sortOrder } }));
      }
      const owner = staffId;
      await tx.staffService.createMany({ data: serviceIds.map((serviceId) => ({ businessId, staffId: owner, serviceId })) });
      await tx.staffHours.createMany({ data: hours.map(({ weekday, startMin, endMin }) => ({ businessId, staffId: owner, weekday, startMin, endMin })) });
    });
    this.realtime.changed(businessId);
    return this.staff(businessId);
  }

  private async liveStaff(tx: Tx, businessId: string, id: string) {
    const staff = await tx.staff.findFirst({ where: { id, businessId, archivedAt: null } });
    if (!staff) throw notFound('That team member');
    return staff;
  }

  async archiveStaff(businessId: string, id: string) {
    await this.liveStaff(this.db, businessId, id);
    const now = await this.clock.now(businessId);
    const [bookings, openings] = await Promise.all([
      this.db.reservation.count({ where: { businessId, staffId: id, endsAt: { gt: now } } }),
      this.db.opening.count({ where: { businessId, staffId: id, status: { in: ['WAITING', 'OFFERING', 'HELD'] } } }),
    ]);
    if (bookings || openings) throw conflict('IN_USE', 'Move or cancel their upcoming visits first.');
    await this.db.staff.update({ where: { id }, data: { archivedAt: new Date() } });
    this.realtime.changed(businessId);
    return this.staff(businessId);
  }

  async services(businessId: string) {
    const rows = await this.db.service.findMany({ where: { businessId, archivedAt: null }, orderBy: { name: 'asc' } });
    return rows.map((s) => ({ id: s.id, name: s.name, durationMin: s.durationMin, bufferMin: s.bufferMin, priceMinor: s.priceMinor, color: s.color }));
  }

  async saveService(businessId: string, id: string | null, dto: ServiceDto) {
    const data = { name: dto.name, durationMin: dto.durationMin, bufferMin: dto.bufferMin, priceMinor: dto.priceMinor, color: dto.color };
    if (id) {
      const { count } = await this.db.service.updateMany({ where: { id, businessId, archivedAt: null }, data });
      if (!count) throw notFound('That service');
    } else await this.db.service.create({ data: { ...data, businessId } });
    this.realtime.changed(businessId);
    return this.services(businessId);
  }

  async archiveService(businessId: string, id: string) {
    const waiting = await this.db.waitlistEntry.count({ where: { businessId, serviceId: id, status: { in: ['ACTIVE', 'PAUSED'] } } });
    if (waiting) throw conflict('IN_USE', 'People on the waitlist still want this service.');
    const { count } = await this.db.service.updateMany({ where: { id, businessId, archivedAt: null }, data: { archivedAt: new Date() } });
    if (!count) throw notFound('That service');
    this.realtime.changed(businessId);
    return this.services(businessId);
  }
}

@ApiTags('Business, team and services')
@Controller()
export class StudioController {
  constructor(private readonly studios: StudioService) {}

  @Get('studio') studio(@Me() me: Caller) { return this.studios.studio(me.businessId); }
  @OwnerOnly() @Patch('studio') update(@Me() me: Caller, @Body() dto: StudioDto) { return this.studios.updateStudio(me.businessId, dto); }

  @Get('staff') staff(@Me() me: Caller) { return this.studios.staff(me.businessId); }
  @OwnerOnly() @Post('staff') addStaff(@Me() me: Caller, @Body() dto: StaffDto) { return this.studios.saveStaff(me.businessId, null, dto); }
  @OwnerOnly() @Patch('staff/:id')
  editStaff(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StaffDto) { return this.studios.saveStaff(me.businessId, id, dto); }
  @OwnerOnly() @Delete('staff/:id')
  archiveStaff(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string) { return this.studios.archiveStaff(me.businessId, id); }

  @Get('services') services(@Me() me: Caller) { return this.studios.services(me.businessId); }
  @OwnerOnly() @Post('services') addService(@Me() me: Caller, @Body() dto: ServiceDto) { return this.studios.saveService(me.businessId, null, dto); }
  @OwnerOnly() @Patch('services/:id')
  editService(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ServiceDto) { return this.studios.saveService(me.businessId, id, dto); }
  @OwnerOnly() @Delete('services/:id')
  archiveService(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string) { return this.studios.archiveService(me.businessId, id); }
}
