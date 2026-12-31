import { Body, Controller, Delete, Get, Injectable, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { trim } from '../auth/auth.dto';
import { type Caller, Me } from '../auth/auth.guard';
import { appointmentView } from '../booking/appointments.service';
import { Clock } from '../core/clock';
import { Realtime } from '../realtime/realtime.gateway';
import { Database } from '../core/database';
import { conflict, notFound } from '../core/errors';
import { PageQuery, slice } from '../core/paging.dto';
import type { Customer } from '../generated/prisma/client';

const blankToNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value);

export class CustomerDto {
  @Transform(trim) @IsString() @Length(2, 80, { message: 'Enter a name.' }) name: string;
  @IsOptional() @Transform(blankToNull) @Matches(/^\+?[0-9 ()-]{7,20}$/, { message: 'Enter a valid phone number.' }) phone?: string | null;
  @IsOptional() @Transform(blankToNull) @IsEmail({}, { message: 'Enter a valid email address.' }) email?: string | null;
  @IsOptional() @Transform(blankToNull) @IsString() @MaxLength(1000) notes?: string | null;
}
export class CustomerPatchDto extends PartialType(CustomerDto) {}

const view = (c: Customer) => ({ id: c.id, name: c.name, phone: c.phone, email: c.email, notes: c.notes, optedOut: c.optedOutAt !== null });

@Injectable()
export class CustomersService {
  constructor(private readonly db: Database, private readonly clock: Clock, private readonly realtime: Realtime) {}

  async list(businessId: string, query: PageQuery) {
    const text = query.q?.trim();
    const where = {
      businessId, archivedAt: null,
      ...(text ? { OR: [
        { name: { contains: text, mode: 'insensitive' as const } }, { phone: { contains: text } },
        { email: { contains: text, mode: 'insensitive' as const } },
      ] } : {}),
    };
    const now = await this.clock.now(businessId);
    const [rows, total] = await Promise.all([
      this.db.customer.findMany({
        where, orderBy: [{ name: 'asc' }, { id: 'asc' }], ...slice(query),
        include: {
          appointments: { where: { status: { in: ['BOOKED', 'COMPLETED'] } }, orderBy: { startsAt: 'desc' }, take: 20, select: { startsAt: true, status: true } },
          _count: { select: { appointments: { where: { status: 'COMPLETED' } } } },
        },
      }),
      this.db.customer.count({ where }),
    ]);
    return {
      items: rows.map((c) => ({
        ...view(c), visits: c._count.appointments,
        lastVisit: c.appointments.find((a) => a.status === 'COMPLETED')?.startsAt ?? null,
        nextVisit: c.appointments.filter((a) => a.status === 'BOOKED' && a.startsAt >= now).at(-1)?.startsAt ?? null,
      })),
      total, page: query.page, pageSize: query.pageSize,
    };
  }

  private async find(businessId: string, id: string) {
    const customer = await this.db.customer.findFirst({ where: { id, businessId, archivedAt: null } });
    if (!customer) throw notFound('That customer');
    return customer;
  }

  async get(businessId: string, id: string) {
    const customer = await this.find(businessId, id);
    const [appointments, waitlist] = await Promise.all([
      this.db.appointment.findMany({ where: { businessId, customerId: id }, include: { staff: true, service: true, customer: true }, orderBy: { startsAt: 'desc' }, take: 50 }),
      this.db.waitlistEntry.findMany({ where: { businessId, customerId: id, status: { in: ['ACTIVE', 'PAUSED'] } }, include: { service: true } }),
    ]);
    return { ...view(customer), appointments: appointments.map(appointmentView), waitlist: waitlist.map((w) => ({ id: w.id, serviceName: w.service.name, status: w.status })) };
  }

  async create(businessId: string, dto: CustomerDto) {
    const row = await this.db.customer.create({ data: { businessId, name: dto.name, phone: dto.phone, email: dto.email, notes: dto.notes } });
    this.realtime.changed(businessId);
    return view(row);
  }

  async update(businessId: string, id: string, dto: CustomerPatchDto) {
    await this.find(businessId, id);
    const row = await this.db.customer.update({ where: { id }, data: { name: dto.name, phone: dto.phone, email: dto.email, notes: dto.notes } });
    this.realtime.changed(businessId);
    return view(row);
  }

  /** Hides the customer and keeps visit history for reports. */
  async archive(businessId: string, id: string) {
    await this.find(businessId, id);
    const [booked, waiting] = await Promise.all([
      this.db.appointment.count({ where: { businessId, customerId: id, status: 'BOOKED' } }),
      this.db.waitlistEntry.count({ where: { businessId, customerId: id, status: { in: ['ACTIVE', 'PAUSED'] } } }),
    ]);
    if (booked || waiting) throw conflict('IN_USE', 'Cancel their upcoming visits and remove them from the waitlist first.');
    await this.db.customer.update({ where: { id }, data: { archivedAt: new Date() } });
    this.realtime.changed(businessId);
    return { ok: true };
  }
}

@ApiTags('Customers')
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}
  @Get() list(@Me() me: Caller, @Query() query: PageQuery) { return this.customers.list(me.businessId, query); }
  @Post() create(@Me() me: Caller, @Body() dto: CustomerDto) { return this.customers.create(me.businessId, dto); }
  @Get(':id') get(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string) { return this.customers.get(me.businessId, id); }
  @Patch(':id') update(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CustomerPatchDto) { return this.customers.update(me.businessId, id, dto); }
  @Delete(':id') archive(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string) { return this.customers.archive(me.businessId, id); }
}
