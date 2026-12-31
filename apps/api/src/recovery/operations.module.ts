import { Module } from '@nestjs/common';
import { AppointmentsController } from '../booking/appointments.controller';
import { AppointmentsService } from '../booking/appointments.service';
import { DiaryService } from '../booking/diary.service';
import { CustomersController, CustomersService } from '../customers/customers.controller';
import { DeliveryChannel, SimulatedChannel } from '../delivery/channel';
import { DeliveryService } from '../delivery/delivery.service';
import { PublicController, PublicQueries } from '../public/public.controller';
import { StudioController, StudioService } from '../studio/studio.controller';
import { WaitlistController } from '../waitlist/waitlist.controller';
import { WaitlistService } from '../waitlist/waitlist.service';
import { RecoveriesController } from './recoveries.controller';
import { RecoveryQueries } from './recovery.queries';
import { RecoveryScheduler } from './recovery.scheduler';
import { RecoveryService } from './recovery.service';

/** Bookings, waitlist and recovery share transactions, so they form one module. */
@Module({
  controllers: [AppointmentsController, CustomersController, StudioController, WaitlistController, RecoveriesController, PublicController],
  providers: [
    AppointmentsService, DiaryService, CustomersService, StudioService, WaitlistService, RecoveryService, RecoveryQueries, RecoveryScheduler,
    PublicQueries, DeliveryService, { provide: DeliveryChannel, useClass: SimulatedChannel },
  ],
  exports: [AppointmentsService, RecoveryService, RecoveryQueries, DeliveryService],
})
export class OperationsModule {}
