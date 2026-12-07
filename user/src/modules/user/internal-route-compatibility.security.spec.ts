import {
  AUTHENTICATED_KEY,
  ROLES_KEY,
} from '../../common/decorators/access.decorator';
import { UserController } from './user.controller';
import type { UserService } from './user.service';

const controllerHandler = (name: string): object => {
  const handler = Object.getOwnPropertyDescriptor(
    UserController.prototype,
    name,
  )?.value as unknown;
  if (typeof handler !== 'function') throw new Error(`Missing handler ${name}`);
  return handler;
};

const requiresIdentity = (name: string): boolean =>
  Reflect.getMetadata(AUTHENTICATED_KEY, controllerHandler(name)) === true ||
  Reflect.getMetadata(ROLES_KEY, controllerHandler(name)) !== undefined;

describe('User internal route compatibility', () => {
  it('requires a signed identity for the directory batch with admin-dependent fields', () => {
    expect(requiresIdentity('getDirectoryUsers')).toBe(true);
  });

  it('giữ lookup tương thích không yêu cầu chữ ký', () => {
    expect(requiresIdentity('getInternalUser')).toBe(false);
  });

  it('lookup tương thích chỉ gọi profile công khai', async () => {
    const getPublicUserById = jest.fn().mockResolvedValue({
      user: { _id: 'user-id', username: 'Nguyễn An' },
    });
    const getUserById = jest.fn();
    const controller = new UserController({
      getPublicUserById,
      getUserById,
    } as unknown as UserService);

    await expect(controller.getInternalUser('user-id')).resolves.toEqual({
      user: { _id: 'user-id', username: 'Nguyễn An' },
    });
    expect(getPublicUserById).toHaveBeenCalledWith('user-id');
    expect(getUserById).not.toHaveBeenCalled();
  });

  it('bắt buộc chữ ký cho profile đầy đủ của admin', () => {
    expect(
      Reflect.getMetadata(
        ROLES_KEY,
        controllerHandler('getInternalUserForAdmin'),
      ),
    ).toEqual(['admin']);
  });

  it('bắt buộc chữ ký cho tra cứu theo id của người dùng', () => {
    expect(requiresIdentity('getUser')).toBe(true);
  });

  it('bắt buộc chữ ký cho internal mutation', () => {
    expect(requiresIdentity('createProfile')).toBe(true);
    expect(requiresIdentity('updateInternalRole')).toBe(true);
  });
});
