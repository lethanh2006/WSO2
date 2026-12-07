import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import {
  ProfileSyncState,
  ProfileSyncStateSchema,
} from '../../schemas/profile-sync-state.schema';
import { User, UserSchema } from '../../schemas/user.schema';
import { ProfileSyncRepository } from './profile-sync.repository';
import { ProfileSyncService } from './profile-sync.service';
import { UserProfileSyncConsumer } from './user-profile-sync.consumer';
import { UserController } from './user.controller';
import { UserRepository } from './user.repository';
import { UserService } from './user.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: ProfileSyncState.name, schema: ProfileSyncStateSchema },
    ]),
  ],
  controllers: [UserController],
  providers: [
    ProfileSyncRepository,
    ProfileSyncService,
    UserRepository,
    UserService,
    UserProfileSyncConsumer,
  ],
})
export class UserModule {}
