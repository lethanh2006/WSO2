import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';

import { User, type UserDocument } from '../../schemas/user.schema';

/** Hai mức dữ liệu danh bạ: công khai (id, tên) và đầy đủ cho admin. */
const FIELDS = {
  public: { _id: 1, username: 1 },
  directory: { _id: 1, username: 1, email: 1, role: 1 },
} as const;
export type UserFields = keyof typeof FIELDS;

export interface NewUser {
  _id: string;
  username: string;
  email: string;
  role?: 'admin' | 'user';
}

/** Toàn bộ truy vấn collection `users`. */
@Injectable()
export class UserRepository {
  constructor(
    @InjectModel(User.name) private readonly model: Model<UserDocument>,
  ) {}

  async exists(id: string): Promise<boolean> {
    return (await this.model.exists({ _id: id })) !== null;
  }

  create(data: NewUser): Promise<UserDocument> {
    return this.model.create(data);
  }

  findLeanById(id: string) {
    return this.model.findById(id).lean().exec();
  }

  findPublicById(id: string) {
    return this.model.findById(id).select(FIELDS.public).lean().exec();
  }

  findByIds(ids: string[], fields: UserFields) {
    return this.model
      .find({ _id: { $in: ids } })
      .select(FIELDS[fields])
      .lean()
      .exec();
  }

  /** Toàn bộ người dùng theo tên; danh bạ nội bộ nên chưa phân trang. */
  listAll(fields: UserFields) {
    return this.model
      .find()
      .select(FIELDS[fields])
      .sort({ username: 1, _id: 1 })
      .lean()
      .exec();
  }

  /** Trả hồ sơ sau khi đổi tên, hoặc null nếu không có hồ sơ. */
  updateUsername(id: string, username: string): Promise<UserDocument | null> {
    return this.model.findByIdAndUpdate(
      id,
      { $set: { username } },
      { new: true, runValidators: true },
    );
  }

  /** Trả hồ sơ sau khi đổi quyền, hoặc null nếu không có hồ sơ. */
  updateRole(id: string, role: string): Promise<UserDocument | null> {
    return this.model.findByIdAndUpdate(
      id,
      { $set: { role } },
      { new: true, runValidators: true },
    );
  }

  async setEmail(id: string, email: string): Promise<void> {
    await this.setField(id, { email });
  }

  async setRole(id: string, role: string): Promise<void> {
    await this.setField(id, { role });
  }

  async deleteById(id: string): Promise<void> {
    await this.model.findByIdAndDelete(id).exec();
  }

  private async setField(
    id: string,
    fields: { email: string } | { role: string },
  ): Promise<void> {
    await this.model
      .updateOne({ _id: id }, { $set: fields }, { runValidators: true })
      .exec();
  }
}
