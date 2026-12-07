import { ProfileSyncRepository } from './profile-sync.repository';

describe('ProfileSyncRepository.apply', () => {
  const userId = '507f1f77bcf86cd799439011';
  function event(changes: Record<string, unknown> = {}) {
    return {
      userId,
      eventId: 'event-3',
      version: 3,
      snapshot: {
        username: 'Tên ban đầu',
        email: 'new@example.com',
        role: 'user' as const,
      },
      ...changes,
    };
  }
  function setup(currentVersion?: number) {
    const session = {};
    const users = {
      db: {
        transaction: jest.fn((fn: (s: unknown) => Promise<unknown>) =>
          fn(session),
        ),
      },
      updateOne: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
      deleteOne: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
    };
    const states = {
      findById: jest.fn().mockReturnValue({
        session: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest
              .fn()
              .mockResolvedValue(
                currentVersion === undefined
                  ? null
                  : { version: currentVersion },
              ),
          }),
        }),
      }),
      updateOne: jest
        .fn()
        .mockReturnValue({ exec: jest.fn().mockResolvedValue({}) }),
    };
    return {
      repository: new ProfileSyncRepository(users as never, states as never),
      users,
      states,
      session,
    };
  }
  it.each([3, 4])(
    'bỏ qua event trùng/cũ khi đã xử lý version %s',
    async (version) => {
      const { repository, users, states } = setup(version);
      await repository.apply(event());
      expect(users.updateOne).not.toHaveBeenCalled();
      expect(states.updateOne).not.toHaveBeenCalled();
    },
  );
  it('UPDATE tới trước CREATE vẫn tạo được snapshot, giữ tên profile đã chỉnh', async () => {
    const { repository, users, states, session } = setup();
    await repository.apply(event());
    expect(states.updateOne).toHaveBeenCalledWith(
      { _id: userId },
      { $set: { version: 3, eventId: 'event-3' } },
      { upsert: true, session },
    );
    expect(users.updateOne).toHaveBeenCalledWith(
      { _id: userId },
      {
        $set: { email: 'new@example.com', role: 'user' },
        $setOnInsert: { username: 'Tên ban đầu' },
      },
      { upsert: true, session, runValidators: true },
    );
  });
  it('DELETE lưu tombstone cùng transaction với xóa profile', async () => {
    const { repository, users, states, session } = setup(2);
    await repository.apply(event({ snapshot: null }));
    expect(states.updateOne).toHaveBeenCalled();
    expect(users.deleteOne).toHaveBeenCalledWith({ _id: userId }, { session });
  });
  it('CREATE cũ không hồi sinh profile sau DELETE', async () => {
    const { repository, users } = setup(4);
    await repository.apply(event({ version: 1 }));
    expect(users.updateOne).not.toHaveBeenCalled();
  });
});
