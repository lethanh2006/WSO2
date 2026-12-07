import type { UserRepository } from './user.repository';
import { UserService } from './user.service';

describe('UserService', () => {
  const userId = '507f1f77bcf86cd799439012';

  function createService() {
    const users = {
      findLeanById: jest.fn(),
      updateUsername: jest.fn(),
      updateRole: jest.fn(),
      exists: jest.fn(),
      create: jest.fn(),
      setEmail: jest.fn(),
      setRole: jest.fn(),
      deleteById: jest.fn(),
    };
    const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
    const service = new UserService(users as unknown as UserRepository, logger);
    return { service, users, logger };
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('gộp lượt đọc đồng thời, cache 5 giây rồi xoá khi có ghi', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000);
    const { service, users } = createService();
    let resolveRead!: (profile: unknown) => void;
    users.findLeanById.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRead = resolve;
      }),
    );

    const first = service.getMyProfile(userId);
    const second = service.getMyProfile(userId);
    expect(users.findLeanById).toHaveBeenCalledTimes(1);

    const profile = { _id: userId, username: 'tester' };
    resolveRead(profile);
    await expect(Promise.all([first, second])).resolves.toEqual([
      { user: profile },
      { user: profile },
    ]);

    await expect(service.getMyProfile(userId)).resolves.toEqual({
      user: profile,
    });
    expect(users.findLeanById).toHaveBeenCalledTimes(1);

    users.updateUsername.mockResolvedValue({
      _id: userId,
      username: 'updated',
      email: 'tester@example.test',
      role: 'user',
    });
    await service.updateName(userId, { username: 'updated' });

    const updatedProfile = { _id: userId, username: 'updated' };
    users.findLeanById.mockResolvedValueOnce(updatedProfile);
    await expect(service.getMyProfile(userId)).resolves.toEqual({
      user: updatedProfile,
    });
    expect(users.findLeanById).toHaveBeenCalledTimes(2);

    now.mockReturnValue(6_500);
    const refreshedProfile = { _id: userId, username: 'refreshed' };
    users.findLeanById.mockResolvedValueOnce(refreshedProfile);
    await expect(service.getMyProfile(userId)).resolves.toEqual({
      user: refreshedProfile,
    });
    expect(users.findLeanById).toHaveBeenCalledTimes(3);
  });

  it('báo 401 và không cache khi hồ sơ không còn', async () => {
    const { service, users } = createService();
    users.findLeanById.mockResolvedValue(null);

    await expect(service.getMyProfile(userId)).rejects.toMatchObject({
      status: 401,
    });
    await expect(service.getMyProfile(userId)).rejects.toMatchObject({
      status: 401,
    });
    expect(users.findLeanById).toHaveBeenCalledTimes(2);
  });

  describe('updateName', () => {
    it('đổi tên và trả về hồ sơ mới', async () => {
      const { service, users } = createService();
      users.updateUsername.mockResolvedValue({
        _id: userId,
        username: 'Mới',
        email: 'a@example.test',
        role: 'user',
        updatedAt: 'khong-tra-ve',
      });

      await expect(
        service.updateName(userId, { username: 'Mới' }),
      ).resolves.toEqual({
        message: 'Username updated successfully.',
        user: {
          _id: userId,
          username: 'Mới',
          email: 'a@example.test',
          role: 'user',
        },
      });
    });

    it('không ghi gì khi tên rỗng nhưng vẫn trả hồ sơ hiện tại', async () => {
      const { service, users } = createService();
      users.findLeanById.mockResolvedValue({
        _id: userId,
        username: 'Cũ',
        email: 'a@example.test',
        role: 'user',
      });

      await service.updateName(userId, { username: '' });

      expect(users.updateUsername).not.toHaveBeenCalled();
    });

    it('báo 404 khi không có hồ sơ', async () => {
      const { service, users } = createService();
      users.updateUsername.mockResolvedValue(null);

      await expect(
        service.updateName(userId, { username: 'Mới' }),
      ).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('createProfile', () => {
    it('từ chối khi hồ sơ đã tồn tại', async () => {
      const { service, users } = createService();
      users.exists.mockResolvedValue(true);

      await expect(
        service.createProfile({
          userId,
          username: 'a',
          email: 'a@example.test',
        }),
      ).rejects.toMatchObject({ status: 400 });
      expect(users.create).not.toHaveBeenCalled();
    });
  });

  describe('handleProfileSync (định dạng cũ)', () => {
    const metadata = { queueName: 'user-profile-sync' } as never;

    it('CREATE tạo hồ sơ mới và bỏ qua khi đã có', async () => {
      const { service, users } = createService();
      users.exists.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
      const message = {
        action: 'CREATE',
        userId,
        username: 'An',
        email: 'an@example.test',
        role: 'ADMIN',
      };

      await service.handleProfileSync(message, metadata);
      await service.handleProfileSync(message, metadata);

      expect(users.create).toHaveBeenCalledTimes(1);
      expect(users.create).toHaveBeenCalledWith({
        _id: userId,
        username: 'An',
        email: 'an@example.test',
        role: 'admin',
      });
    });

    it('UPDATE_EMAIL và UPDATE_ROLE chỉ ghi khi hồ sơ còn tồn tại', async () => {
      const { service, users, logger } = createService();
      users.exists.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

      await service.handleProfileSync(
        { action: 'UPDATE_EMAIL', userId, email: 'moi@example.test' },
        metadata,
      );
      await service.handleProfileSync(
        { action: 'UPDATE_ROLE', userId, role: 'admin' },
        metadata,
      );

      expect(users.setEmail).toHaveBeenCalledWith(userId, 'moi@example.test');
      expect(users.setRole).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledWith(
        'rabbitmq_message_rejected',
        expect.objectContaining({ reason: 'profile_not_found' }),
      );
    });

    it('DELETE xoá hồ sơ và bỏ qua action lạ', async () => {
      const { service, users } = createService();

      await service.handleProfileSync({ action: 'DELETE', userId }, metadata);
      await service.handleProfileSync({ action: 'LA', userId }, metadata);

      expect(users.deleteById).toHaveBeenCalledTimes(1);
      expect(users.deleteById).toHaveBeenCalledWith(userId);
    });

    it('từ chối userId sai định dạng', async () => {
      const { service } = createService();

      await expect(
        service.handleProfileSync(
          { action: 'DELETE', userId: 'khong-hop-le' },
          metadata,
        ),
      ).rejects.toThrow('Invalid userId');
    });
  });
});
