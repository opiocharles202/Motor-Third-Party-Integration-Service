import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { NotificationsModule } from '../notifications/notifications.module';
import { PaymentsSyncModule } from '../payments-sync/payments-sync.module';
import { PaymentsSyncScheduler } from './payments-sync.scheduler';

@Module({
  imports: [ScheduleModule.forRoot(), PaymentsSyncModule, NotificationsModule],
  providers: [PaymentsSyncScheduler],
})
export class SchedulerModule {}
