import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { databaseConfig } from './config/database.config';
import { envValidationSchema } from './config/env.validation';
import { smtpConfig } from './config/smtp.config';
import { syncConfig } from './config/sync.config';
import { uiaConfig } from './config/uia.config';
import { KyselyModule } from './database/kysely.module';
import { SchedulerModule } from './scheduler/scheduler.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [uiaConfig, databaseConfig, syncConfig, smtpConfig],
      validationSchema: envValidationSchema,
      validationOptions: { abortEarly: false },
    }),
    KyselyModule,
    SchedulerModule,
  ],
})
export class AppModule {}
