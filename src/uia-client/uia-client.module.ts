import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UiaConfig } from '../config/uia.config';
import { UiaClientService } from './uia-client.service';

@Module({
  imports: [
    HttpModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const config = configService.getOrThrow<UiaConfig>('uia');
        return {
          baseURL: config.baseUrl,
          timeout: config.httpTimeoutMs,
          // Never follow redirects on a POST carrying credentials/tokens.
          maxRedirects: 0,
          headers: { 'Content-Type': 'application/json' },
        };
      },
    }),
  ],
  providers: [UiaClientService],
  exports: [UiaClientService],
})
export class UiaClientModule {}
