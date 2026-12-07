import type { Model } from 'mongoose';

import type { UserDocument } from '../../schemas/user.schema';
import { UserRepository } from './user.repository';

function createRepository() {
  const exec = jest.fn();
  const chain = {
    select: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec,
  };
  const model = {
    find: jest.fn().mockReturnValue(chain),
    findById: jest.fn().mockReturnValue(chain),
    findByIdAndUpdate: jest.fn(),
    exists: jest.fn(),
    updateOne: jest.fn().mockReturnValue({ exec: jest.fn() }),
  };
  return {
    repository: new UserRepository(model as unknown as Model<UserDocument>),
    model,
    chain,
  };
}

describe('UserRepository', () => {
  const id = '507f1f77bcf86cd799439011';

  it('findByIds chỉ truy vấn đúng các id và chỉ chọn trường công khai', async () => {
    const { repository, model, chain } = createRepository();
    chain.exec.mockResolvedValue([]);

    await repository.findByIds([id], 'public');

    expect(model.find).toHaveBeenCalledWith({ _id: { $in: [id] } });
    expect(chain.select).toHaveBeenCalledWith({ _id: 1, username: 1 });
  });

  it('findByIds trả thêm email và role cho mức directory', async () => {
    const { repository, chain } = createRepository();
    chain.exec.mockResolvedValue([]);

    await repository.findByIds([id], 'directory');

    expect(chain.select).toHaveBeenCalledWith({
      _id: 1,
      username: 1,
      email: 1,
      role: 1,
    });
  });

  it('listAll sắp theo tên rồi _id', async () => {
    const { repository, chain } = createRepository();
    chain.exec.mockResolvedValue([]);

    await repository.listAll('public');

    expect(chain.sort).toHaveBeenCalledWith({ username: 1, _id: 1 });
  });

  it('findPublicById chỉ chọn id và tên', async () => {
    const { repository, chain } = createRepository();
    chain.exec.mockResolvedValue(null);

    await repository.findPublicById(id);

    expect(chain.select).toHaveBeenCalledWith({ _id: 1, username: 1 });
  });

  it('exists dựa trên truy vấn nhẹ chỉ lấy _id', async () => {
    const { repository, model } = createRepository();
    model.exists.mockResolvedValueOnce({ _id: id }).mockResolvedValueOnce(null);

    await expect(repository.exists(id)).resolves.toBe(true);
    await expect(repository.exists(id)).resolves.toBe(false);
  });

  it('updateUsername và updateRole trả bản mới và chạy validator', async () => {
    const { repository, model } = createRepository();
    model.findByIdAndUpdate.mockResolvedValue({ _id: id });

    await repository.updateUsername(id, 'Mới');
    await repository.updateRole(id, 'admin');

    expect(model.findByIdAndUpdate).toHaveBeenNthCalledWith(
      1,
      id,
      { $set: { username: 'Mới' } },
      { new: true, runValidators: true },
    );
    expect(model.findByIdAndUpdate).toHaveBeenNthCalledWith(
      2,
      id,
      { $set: { role: 'admin' } },
      { new: true, runValidators: true },
    );
  });

  it('setEmail và setRole chỉ đặt đúng một trường', async () => {
    const { repository, model } = createRepository();

    await repository.setEmail(id, 'a@example.test');
    await repository.setRole(id, 'user');

    expect(model.updateOne).toHaveBeenNthCalledWith(
      1,
      { _id: id },
      { $set: { email: 'a@example.test' } },
      { runValidators: true },
    );
    expect(model.updateOne).toHaveBeenNthCalledWith(
      2,
      { _id: id },
      { $set: { role: 'user' } },
      { runValidators: true },
    );
  });
});
