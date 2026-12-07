import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { type Connection, ConnectionStates } from 'mongoose';

import { RabbitMQService } from '../rabbitmq/rabbitmq.service';

export interface Health {
  status: 'ok' | 'error';
  service: 'user';
  dependencies?: Record<string, 'up' | 'down'>;
}

@Injectable()
export class HealthService {
  constructor(
    @InjectConnection() private readonly mongo: Connection,
    private readonly rabbitMQ: RabbitMQService,
  ) {}

  getLiveness(): Health {
    return { status: 'ok', service: 'user' };
  }

  getReadiness(): Health {
    const dependencies: Record<string, 'up' | 'down'> = {
      mongodb:
        this.mongo.readyState === ConnectionStates.connected ? 'up' : 'down',
      rabbitmq: this.rabbitMQ.isReady() ? 'up' : 'down',
    };
    const ready = Object.values(dependencies).every((state) => state === 'up');
    const result: Health = {
      status: ready ? 'ok' : 'error',
      service: 'user',
      dependencies,
    };
    if (!ready) throw new ServiceUnavailableException(result);
    return result;
  }
}
