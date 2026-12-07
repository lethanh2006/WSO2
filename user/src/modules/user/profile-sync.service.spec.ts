import type { ProfileSyncRepository } from './profile-sync.repository';
import {
  InvalidProfileSyncMessage,
  ProfileSyncService,
} from './profile-sync.service';

describe('ProfileSyncService', () => {
  const message = {
    eventId: 'event-3',
    version: 3,
    userId: '507f1f77bcf86cd799439011',
    action: 'UPDATE_ROLE',
    email: 'new@example.com',
    role: 'ADMIN',
    username: 'Tên ban đầu',
  };
  function setup() {
    const repository = {
      apply: jest.fn().mockResolvedValue(undefined),
      ensureIndexes: jest.fn().mockResolvedValue(undefined),
    };
    return {
      service: new ProfileSyncService(
        repository as unknown as ProfileSyncRepository,
      ),
      repository,
    };
  }

  it('chuẩn hóa snapshot và giao cho repository', async () => {
    const { service, repository } = setup();

    await service.handle(message);

    expect(repository.apply).toHaveBeenCalledWith({
      userId: message.userId,
      eventId: 'event-3',
      version: 3,
      snapshot: {
        username: 'Tên ban đầu',
        email: 'new@example.com',
        role: 'admin',
      },
    });
  });

  it('DELETE không cần snapshot', async () => {
    const { service, repository } = setup();

    await service.handle({
      eventId: 'event-4',
      version: 4,
      userId: message.userId,
      action: 'DELETE',
    });

    expect(repository.apply).toHaveBeenCalledWith(
      expect.objectContaining({ snapshot: null }),
    );
  });

  it('tạo index lúc khởi động', async () => {
    const { service, repository } = setup();

    await service.onModuleInit();

    expect(repository.ensureIndexes).toHaveBeenCalledTimes(1);
  });

  it.each([
    { version: 0 },
    { version: '3' },
    { userId: 'invalid' },
    { email: '' },
    { action: 'UNKNOWN' },
  ])('từ chối event không hợp lệ %j', async (changes) => {
    const { service, repository } = setup();

    await expect(
      service.handle({ ...message, ...changes }),
    ).rejects.toBeInstanceOf(InvalidProfileSyncMessage);
    expect(repository.apply).not.toHaveBeenCalled();
  });
});
