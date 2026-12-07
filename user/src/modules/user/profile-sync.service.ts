import { Injectable, OnModuleInit } from '@nestjs/common';

import {
  type ProfileSnapshot,
  ProfileSyncRepository,
} from './profile-sync.repository';

export class InvalidProfileSyncMessage extends Error {}

const ACTIONS = ['CREATE', 'UPDATE_EMAIL', 'UPDATE_ROLE', 'DELETE'];

/** Kiểm tra sự kiện outbox từ Auth rồi giao cho repository ghi theo version. */
@Injectable()
export class ProfileSyncService implements OnModuleInit {
  constructor(private readonly profileSyncs: ProfileSyncRepository) {}

  onModuleInit(): Promise<void> {
    return this.profileSyncs.ensureIndexes();
  }

  async handle(value: unknown): Promise<void> {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      throw new InvalidProfileSyncMessage('Invalid event');
    const message = value as Record<string, unknown>;
    const userId = requiredString(message.userId);
    const eventId = requiredString(message.eventId);
    const action = requiredString(message.action);
    const version = message.version;
    if (
      !/^[a-f0-9]{24}$/i.test(userId) ||
      typeof version !== 'number' ||
      !Number.isSafeInteger(version) ||
      version < 1 ||
      !ACTIONS.includes(action)
    ) {
      throw new InvalidProfileSyncMessage(
        'Invalid event identity/version/action',
      );
    }
    const snapshot: ProfileSnapshot | null =
      action === 'DELETE'
        ? null
        : {
            username: requiredString(message.username),
            email: requiredString(message.email),
            role: normalizeUserRole(message.role),
          };
    await this.profileSyncs.apply({ userId, eventId, version, snapshot });
  }
}

function requiredString(value: unknown): string {
  if (typeof value !== 'string' || !value.trim())
    throw new InvalidProfileSyncMessage('Missing event field');
  return value;
}

export function normalizeUserRole(role: unknown): 'admin' | 'user' {
  return typeof role === 'string' && role.trim().toLowerCase() === 'admin'
    ? 'admin'
    : 'user';
}
