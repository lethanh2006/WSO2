import { Global, MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';

import { GlobalExceptionFilter } from '../common/filters/global-exception.filter';
import { LoggerLifecycleService } from '../common/logging/logger';
import { RequestIdMiddleware } from '../common/middleware/request-id.middleware';
import { GatewaySignatureService } from '../common/security/gateway-signature.service';
import { Wso2JwtService } from '../common/security/wso2-jwt.service';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    GatewaySignatureService,
    Wso2JwtService,
    LoggerLifecycleService,
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
  ],
  exports: [GatewaySignatureService, Wso2JwtService],
})
export class CoreModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
