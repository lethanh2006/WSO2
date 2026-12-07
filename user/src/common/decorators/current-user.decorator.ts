import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

import type { AuthenticatedUser } from '../interfaces/authenticated-user.interface';
import type { RequestWithContext } from '../interfaces/request-context.interface';

/** Người dùng đã xác thực của request; truyền tên trường để lấy riêng một giá trị. */
export const CurrentUser = createParamDecorator(
  (
    field: keyof AuthenticatedUser | undefined,
    context: ExecutionContext,
  ): unknown => {
    const { user } = context.switchToHttp().getRequest<RequestWithContext>();
    return field === undefined ? user : user?.[field];
  },
);
