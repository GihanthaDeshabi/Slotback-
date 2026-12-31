import { Global, Module } from '@nestjs/common';
import { Realtime } from './realtime.gateway';

@Global()
@Module({ providers: [Realtime], exports: [Realtime] })
export class RealtimeModule {}
