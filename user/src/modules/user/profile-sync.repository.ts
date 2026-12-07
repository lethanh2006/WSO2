import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';

import {
  ProfileSyncState,
  type ProfileSyncStateDocument,
} from '../../schemas/profile-sync-state.schema';
import { User, type UserDocument } from '../../schemas/user.schema';

export interface ProfileSnapshot {
  username: string;
  email: string;
  role: 'admin' | 'user';
}

export interface ProfileSyncEvent {
  userId: string;
  eventId: string;
  version: number;
  /** null nghĩa là xoá hồ sơ. */
  snapshot: ProfileSnapshot | null;
}

/** Ghi sự kiện đồng bộ từ Auth vào `users` và `user_profile_sync_states`. */
@Injectable()
export class ProfileSyncRepository {
  constructor(
    @InjectModel(User.name) private readonly users: Model<UserDocument>,
    @InjectModel(ProfileSyncState.name)
    private readonly states: Model<ProfileSyncStateDocument>,
  ) {}

  async ensureIndexes(): Promise<void> {
    await this.users.init();
    await this.states.init();
  }

  /** Bỏ qua sự kiện có version nhỏ hơn hoặc bằng version đã xử lý. */
  async apply({
    userId,
    eventId,
    version,
    snapshot,
  }: ProfileSyncEvent): Promise<void> {
    await this.users.db.transaction(
      async (session) => {
        const state = await this.states
          .findById(userId)
          .session(session)
          .lean()
          .exec();
        if (state && state.version >= version) return;
        // Ghi version và profile chung transaction. Concurrent consumer gây write conflict
        // sẽ retry transaction và đọc lại version mới nhất.
        await this.states
          .updateOne(
            { _id: userId },
            { $set: { version, eventId } },
            { upsert: true, session },
          )
          .exec();
        if (!snapshot) {
          await this.users.deleteOne({ _id: userId }, { session }).exec();
        } else {
          // Snapshot đầy đủ xử lý được UPDATE tới trước CREATE, giữ username đã chỉnh ở User.
          await this.users
            .updateOne(
              { _id: userId },
              {
                $set: { email: snapshot.email, role: snapshot.role },
                $setOnInsert: { username: snapshot.username },
              },
              { upsert: true, session, runValidators: true },
            )
            .exec();
        }
      },
      { writeConcern: { w: 'majority' } },
    );
  }
}
