import type { StructuredLoggerService } from '../../common/logging/structured-logger.service';
import type { UserRepository } from './user.repository';
import { UserService } from './user.service';

describe('User public profile', () => {
  it('chỉ trả id và username dù repository trả thừa trường', async () => {
    const users = {
      findPublicById: jest.fn().mockResolvedValue({
        _id: '507f1f77bcf86cd799439011',
        email: 'private@example.com',
        role: 'admin',
        username: 'Public name',
      }),
    };
    const service = new UserService(
      users as unknown as UserRepository,
      {} as StructuredLoggerService,
    );

    await expect(
      service.getPublicUserById('507f1f77bcf86cd799439011'),
    ).resolves.toEqual({
      user: {
        _id: '507f1f77bcf86cd799439011',
        username: 'Public name',
      },
    });
  });
});
