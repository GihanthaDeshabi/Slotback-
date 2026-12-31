import { Global, Module } from '@nestjs/common';
import { Clock } from './clock';
import { AppConfig } from './config';
import { Database } from './database';
import { LinkTokens } from './tokens';

@Global()
@Module({
  providers: [AppConfig, Database, Clock, LinkTokens],
  exports: [AppConfig, Database, Clock, LinkTokens],
})
export class CoreModule {}
