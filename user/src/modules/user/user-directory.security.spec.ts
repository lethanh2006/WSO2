import { AUTHENTICATED_KEY } from '../../common/decorators/access.decorator';
import type { StructuredLoggerService } from '../../common/logging/structured-logger.service';
import { UserController } from './user.controller';
import type { UserRepository } from './user.repository';
import { UserService } from './user.service';

describe('User directory security', () => {
  function createService() {
    const users = { listAll: jest.fn().mockResolvedValue([]) };
    return {
      service: new UserService(
        users as unknown as UserRepository,
        {} as StructuredLoggerService,
      ),
      users,
    };
  }

  it('bắt buộc chữ ký Gateway cho danh bạ', () => {
    const handler = Object.getOwnPropertyDescriptor(
      UserController.prototype,
      'getAllUsers',
    )?.value as object;

    expect(Reflect.getMetadata(AUTHENTICATED_KEY, handler)).toBe(true);
  });

  it('chỉ admin nhận email và vai trò', async () => {
    const { service, users } = createService();

    await service.getAllUsers({ _id: 'admin-id', role: 'ADMIN' });

    expect(users.listAll).toHaveBeenCalledWith('directory');
  });

  it.each(['user'])('ẩn email và vai trò khỏi %s', async (role) => {
    const { service, users } = createService();

    await service.getAllUsers({ _id: 'viewer-id', role });

    expect(users.listAll).toHaveBeenCalledWith('public');
  });
});
