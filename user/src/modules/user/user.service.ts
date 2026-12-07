import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { StructuredLoggerService } from '../../common/logging/structured-logger.service';
import { ReadCache } from '../../common/utils/read-cache';
import type { RabbitMessageMetadata } from '../rabbitmq/rabbitmq.service';
import type { CreateProfileDto } from './dto/create-profile.dto';
import type { UpdateNameDto } from './dto/update-name.dto';
import type { UpdateRoleDto } from './dto/update-role.dto';
import {
  InvalidProfileSyncMessage,
  normalizeUserRole,
} from './profile-sync.service';
import { type UserFields, UserRepository } from './user.repository';

interface ProfileSyncMessage {
  action?: unknown;
  userId?: unknown;
  username?: unknown;
  email?: unknown;
  role?: unknown;
}

const PROFILE_CACHE_TTL_MS = 5_000;

const fieldsFor = (viewer: AuthenticatedUser): UserFields =>
  viewer.role?.toLowerCase() === 'admin' ? 'directory' : 'public';

@Injectable()
export class UserService {
  private readonly profileReads = new ReadCache<unknown>(PROFILE_CACHE_TTL_MS);

  constructor(
    private readonly users: UserRepository,
    private readonly logger: StructuredLoggerService,
  ) {}

  async createProfile(dto: CreateProfileDto) {
    if (await this.users.exists(dto.userId)) {
      throw this.httpError(
        HttpStatus.BAD_REQUEST,
        'User profile already exists.',
      );
    }

    const user = await this.users.create({
      _id: dto.userId,
      username: dto.username,
      email: dto.email,
    });
    this.profileReads.invalidate();
    return {
      message: 'User profile created successfully.',
      user,
    };
  }

  async getMyProfile(userId: string) {
    const generation = this.profileReads.generation;
    const user = await this.profileReads.read(
      `${generation}:${userId}`,
      generation,
      async () => {
        const profile = await this.users.findLeanById(userId);
        if (!profile) {
          throw this.httpError(
            HttpStatus.UNAUTHORIZED,
            'Phiên đăng nhập không còn hợp lệ.',
          );
        }
        return profile;
      },
    );
    return { user };
  }

  getPublicUsers(ids: string[]) {
    return this.getDirectoryUsers(ids, { _id: '', role: 'user' });
  }

  async getDirectoryUsers(ids: string[], viewer: AuthenticatedUser) {
    if (ids.length === 0) return { users: [] };
    const fields = fieldsFor(viewer);
    const users = await this.users.findByIds(ids, fields);
    return {
      users: users.map(({ _id, username, email, role }) =>
        fields === 'directory'
          ? { _id, username, email, role }
          : { _id, username },
      ),
    };
  }

  async updateName(userId: string, dto: UpdateNameDto) {
    const user = dto.username
      ? await this.users.updateUsername(userId, dto.username)
      : await this.users.findLeanById(userId);
    if (!user) {
      throw this.httpError(HttpStatus.NOT_FOUND, 'User not found.');
    }
    if (dto.username) this.profileReads.invalidate();

    return {
      message: 'Username updated successfully.',
      user: {
        _id: user._id,
        username: user.username,
        email: user.email,
        role: user.role,
      },
    };
  }

  async getAllUsers(viewer: AuthenticatedUser) {
    return { users: await this.users.listAll(fieldsFor(viewer)) };
  }

  async getUserById(userId: string) {
    const user = await this.users.findLeanById(userId);
    if (!user) {
      throw this.httpError(HttpStatus.NOT_FOUND, 'User not found.');
    }
    return { user };
  }

  async getPublicUserById(userId: string) {
    const user = await this.users.findPublicById(userId);
    if (!user) {
      throw this.httpError(HttpStatus.NOT_FOUND, 'User not found.');
    }
    return {
      user: {
        _id: user._id,
        username: user.username,
      },
    };
  }

  async updateRole(userId: string, dto: UpdateRoleDto) {
    const user = await this.users.updateRole(userId, dto.role);
    if (!user) {
      throw this.httpError(HttpStatus.NOT_FOUND, 'User profile not found.');
    }
    this.profileReads.invalidate();
    return {
      message: 'User role updated successfully.',
      user,
    };
  }

  /** Xử lý tin nhắn định dạng cũ (chưa có version/eventId), còn được nhận để tương thích. */
  async handleProfileSync(
    value: unknown,
    metadata: RabbitMessageMetadata,
  ): Promise<void> {
    const message = this.toSyncMessage(value);
    const action = typeof message.action === 'string' ? message.action : '';
    if (!['CREATE', 'UPDATE_EMAIL', 'UPDATE_ROLE', 'DELETE'].includes(action)) {
      return;
    }
    const rawUserId =
      typeof message.userId === 'string' ? message.userId : undefined;
    const logContext = {
      requestId: metadata.requestId ?? 'unknown',
      queueName: metadata.queueName,
      action,
      ...(rawUserId ? { userId: rawUserId } : {}),
    };

    const userId = this.requiredString(message.userId, 'userId');
    if (!/^[a-f0-9]{24}$/i.test(userId))
      throw new InvalidProfileSyncMessage('Invalid userId');

    if (action === 'CREATE') {
      if (await this.users.exists(userId)) {
        this.logger.info('rabbitmq_message_processed', {
          ...logContext,
          outcome: 'profile_already_exists',
        });
        return;
      }
      await this.users.create({
        _id: userId,
        username: this.requiredString(message.username, 'username'),
        email: this.requiredString(message.email, 'email'),
        role: normalizeUserRole(message.role),
      });
      this.profileReads.invalidate();
      this.logger.info('rabbitmq_message_processed', {
        ...logContext,
        outcome: 'profile_created',
      });
      return;
    }

    if (action === 'DELETE') {
      await this.users.deleteById(userId);
      this.profileReads.invalidate();
      this.logger.info('rabbitmq_message_processed', {
        ...logContext,
        outcome: 'profile_deleted',
      });
      return;
    }

    // UPDATE_EMAIL / UPDATE_ROLE: chỉ kiểm tra nội dung tin khi hồ sơ còn tồn tại.
    if (!(await this.users.exists(userId))) {
      this.logger.warn('rabbitmq_message_rejected', {
        ...logContext,
        reason: 'profile_not_found',
      });
      return;
    }
    if (action === 'UPDATE_EMAIL') {
      await this.users.setEmail(
        userId,
        this.requiredString(message.email, 'email'),
      );
    } else {
      await this.users.setRole(userId, normalizeUserRole(message.role));
    }
    this.profileReads.invalidate();
    this.logger.info('rabbitmq_message_processed', {
      ...logContext,
      outcome: action === 'UPDATE_EMAIL' ? 'email_updated' : 'role_updated',
    });
  }

  private toSyncMessage(value: unknown): ProfileSyncMessage {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new InvalidProfileSyncMessage(
        'RabbitMQ profile sync message must be an object',
      );
    }
    return value;
  }

  private requiredString(value: unknown, field: string): string {
    const normalized = typeof value === 'string' ? value : '';
    if (!normalized)
      throw new InvalidProfileSyncMessage(`${field} is required`);
    return normalized;
  }

  private httpError(status: HttpStatus, message: string): HttpException {
    return new HttpException({ message }, status);
  }
}
