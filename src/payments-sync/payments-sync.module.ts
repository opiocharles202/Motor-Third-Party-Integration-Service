import { Module } from '@nestjs/common';
import { UiaClientModule } from '../uia-client/uia-client.module';
import { PaymentsRepository } from './payments.repository';
import { PaymentsSyncService } from './payments-sync.service';

@Module({
  imports: [UiaClientModule],
  providers: [PaymentsSyncService, PaymentsRepository],
  exports: [PaymentsSyncService],
})
export class PaymentsSyncModule {}
