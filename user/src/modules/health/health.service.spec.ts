import { ServiceUnavailableException } from '@nestjs/common';
import type { Connection } from 'mongoose';

import type { RabbitMQService } from '../rabbitmq/rabbitmq.service';
import { HealthService } from './health.service';

describe('HealthService', () => {
  const build = (mongo: boolean, rabbitmq: boolean) =>
    new HealthService(
      { readyState: mongo ? 1 : 0 } as unknown as Connection,
      { isReady: () => rabbitmq } as unknown as RabbitMQService,
    );

  it('liveness luôn ok', () => {
    expect(build(false, false).getLiveness()).toEqual({
      status: 'ok',
      service: 'user',
    });
  });

  it('ready khi MongoDB và RabbitMQ đều hoạt động', () => {
    expect(build(true, true).getReadiness()).toEqual({
      status: 'ok',
      service: 'user',
      dependencies: { mongodb: 'up', rabbitmq: 'up' },
    });
  });

  it.each([
    [false, true],
    [true, false],
  ])('trả 503 khi mongo=%s, rabbitmq=%s', (mongo, rabbitmq) => {
    expect(() => build(mongo, rabbitmq).getReadiness()).toThrow(
      ServiceUnavailableException,
    );
  });
});
