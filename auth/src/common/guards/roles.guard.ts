import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { AUTHENTICATED_KEY, ROLES_KEY } from '../decorators/access.decorator';
import type { AuthenticatedUser } from '../interfaces/authenticated-user.interface';
import type { RequestWithContext } from '../interfaces/request-context.interface';
import { GatewaySignatureService } from '../security/gateway-signature.service';
import { Wso2JwtService } from '../security/wso2-jwt.service';
import { decodeUserPayload } from '../utils/authenticated-user.util';

// Chỉ ba thông báo này khác nhau giữa các service; phần còn lại của file giống hệt nhau.
const MISSING_IDENTITY = 'Thiếu thông tin định danh người dùng';
const INVALID_IDENTITY = 'Thông tin định danh không hợp lệ';
const FORBIDDEN = 'Bạn không có quyền thực hiện thao tác này';

const headerText = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined;

/** Route có `@Authenticated()` hoặc `@Roles()` chỉ qua khi danh tính do Gateway ký còn hợp lệ. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly signatureService: GatewaySignatureService,
    @Optional() private readonly wso2Jwt?: Wso2JwtService,
  ) {}

  canActivate(context: ExecutionContext): boolean | Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(
      ROLES_KEY,
      targets,
    );
    const requiresAuthentication = this.reflector.getAllAndOverride<boolean>(
      AUTHENTICATED_KEY,
      targets,
    );
    const request = context.switchToHttp().getRequest<RequestWithContext>();
    // Lab WSO2: danh tính chỉ đến từ X-JWT-Assertion. Header kiểu gateway cũ do client tự gửi
    // (WSO2 chuyển tiếp nguyên header của client) bị bỏ ngay, kể cả ở route không cần đăng nhập.
    if (this.wso2Jwt?.enabled) delete request.headers['x-user-payload'];
    if (!requiredRoles && !requiresAuthentication) return true;

    if (this.wso2Jwt?.enabled) {
      return this.authenticateWithWso2(request, requiredRoles);
    }
    const user = this.authenticate(request);
    request.user = user;

    if (requiredRoles) this.assertRole(user, requiredRoles);
    return true;
  }

  /**
   * Lab WSO2: chỉ tin `X-JWT-Assertion` do WSO2 ký. Controller của Auth đọc danh tính từ header
   * `x-user-payload`, nên guard ghi đè header đó bằng danh tính vừa xác minh (client tự gửi
   * `x-user-payload` cũng bị thay).
   */
  private async authenticateWithWso2(
    request: RequestWithContext,
    requiredRoles: string[] | undefined,
  ): Promise<boolean> {
    const assertion = headerText(request.headers['x-jwt-assertion']);
    if (!assertion) throw new UnauthorizedException(MISSING_IDENTITY);

    const user = await this.wso2Jwt!.authenticate(assertion);
    request.user = user;
    request.headers['x-user-payload'] = Buffer.from(
      JSON.stringify(user),
    ).toString('base64');

    if (requiredRoles) this.assertRole(user, requiredRoles);
    return true;
  }

  /** Kiểm tra chữ ký Gateway rồi đọc người dùng từ `x-user-payload`. */
  private authenticate(request: RequestWithContext): AuthenticatedUser {
    const payload = headerText(request.headers['x-user-payload']);
    if (!payload) throw new UnauthorizedException(MISSING_IDENTITY);

    this.signatureService.assertTrusted({
      context: `${request.method.toUpperCase()}:${request.path}`,
      payload,
      requestId: headerText(request.headers['x-request-id']),
      signature: headerText(request.headers['x-user-signature']),
      timestamp: headerText(request.headers['x-user-timestamp']),
    });

    const user = decodeUserPayload(payload);
    if (!user) throw new UnauthorizedException(INVALID_IDENTITY);
    return user;
  }

  private assertRole(user: AuthenticatedUser, requiredRoles: string[]): void {
    const role = user.role?.toLowerCase();
    if (!role || !requiredRoles.some((item) => item.toLowerCase() === role)) {
      throw new ForbiddenException(FORBIDDEN);
    }
  }
}
