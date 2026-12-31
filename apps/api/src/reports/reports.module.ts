import { Controller, Get, Module, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { type Caller, Me, OwnerOnly } from '../auth/auth.guard';
import { OperationsModule } from '../recovery/operations.module';
import { OverviewQuery, OverviewView, ReportQuery, ReportView } from './reports.dto';
import { ReportsService } from './reports.service';

@ApiTags('Overview and reports')
@Controller()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}
  @Get('overview') overview(@Me() me: Caller, @Query() query: OverviewQuery): Promise<OverviewView> { return this.reports.overview(me, query.date); }
  @OwnerOnly() @Get('reports') report(@Me() me: Caller, @Query() query: ReportQuery): Promise<ReportView> { return this.reports.report(me.businessId, query); }
}

@Module({ imports: [OperationsModule], controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
