import {
  createHash,
  createPublicKey,
  verify,
  type KeyObject,
} from 'node:crypto';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

const ISSUER = 'wso2.org/products/am';
const CLAIM_ENDUSER = 'http://wso2.org/claims/enduser';
const OBJECT_ID = /^[0-9a-f]{24}$/;
const TENANT_SUFFIX = /@carbon\.super$/;
const KEYS_TTL_MS = 10 * 60_000;
const CLOCK_SKEW_S = 30;

/**
 * Lab WSO2: thay cho chữ ký HMAC của Gateway cũ. Gateway WSO2 gửi xuống backend đúng một
 * header `X-JWT-Assertion` (JWT RS256); service này xác minh nó bằng JWKS của APIM.
 * File này giống hệt nhau ở auth, user, todo của lab.
 */
@Injectable()
export class Wso2JwtService {
  readonly enabled: boolean;
  private readonly logger = new Logger(Wso2JwtService.name);
  // Lab: in claim của Backend JWT ra log để xem WSO2 chuyển xuống những gì (mặc định tắt).
  private readonly debugClaims: boolean;
  private readonly jwksUrl: string;
  private readonly adminSubjects: Set<string>;
  private keys: KeyObject[] = [];
  private loadedAt = 0;

  constructor(config: ConfigService) {
    this.enabled = config.get<string>('AUTH_MODE') === 'wso2';
    this.debugClaims = config.get<string>('WSO2_DEBUG_CLAIMS') === 'true';
    this.jwksUrl =
      config.get<string>('WSO2_JWKS_URL') ?? 'https://apim:9443/oauth2/jwks';
    // Chỉ dùng cho token do Key Manager của WSO2 cấp (cấu hình A): JWT đó không có role.
    this.adminSubjects = new Set(
      (config.get<string>('WSO2_ADMIN_SUBJECTS') ?? 'admin@carbon.super')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
    );
  }

  async authenticate(assertion: string): Promise<AuthenticatedUser> {
    const parts = assertion.split('.');
    if (parts.length !== 3) throw this.invalid('JWT không đúng định dạng');
    const [header, payload, signature] = parts;

    const head = this.parse(header);
    if (head.alg !== 'RS256')
      throw this.invalid('Thuật toán JWT không được chấp nhận');

    if (!(await this.signatureMatches(`${header}.${payload}`, signature))) {
      throw this.invalid('Chữ ký JWT không hợp lệ');
    }

    const claims = this.parse(payload);
    const now = Math.floor(Date.now() / 1000);
    if (claims.iss !== ISSUER) throw this.invalid('Issuer không hợp lệ');
    if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW_S < now) {
      throw this.invalid('JWT đã hết hạn');
    }
    if (this.debugClaims) {
      this.logger.log(`Backend JWT claims: ${JSON.stringify(claims)}`);
    }
    return this.identityOf(claims);
  }

  /**
   * Hai nguồn access token, phân biệt bằng claim WSO2 chép sang Backend JWT:
   * - Cấu hình C: token do Auth cấp (Key Manager ngoài "NrappAuth"). WSO2 chép các claim riêng
   *   của token đó (`user`, `role`, `email`...) sang Backend JWT, nên `_id` là ObjectId thật của
   *   tài khoản và role do Auth quyết định.
   * - Cấu hình A: token do Key Manager của WSO2 cấp, không có role: giữ cách gán của lab cũ.
   */
  private identityOf(claims: Record<string, unknown>): AuthenticatedUser {
    const nested = this.record(claims.user);
    const id =
      this.text(nested._id) ??
      this.text(claims.sub)?.replace(TENANT_SUFFIX, '');
    const role = this.text(nested.role) ?? this.text(claims.role);
    if (id && OBJECT_ID.test(id) && role) {
      const email = this.text(nested.email) ?? this.text(claims.email);
      const username = this.text(nested.username) ?? this.text(claims.username);
      return {
        _id: id,
        role: role.toLowerCase(),
        ...(email ? { email } : {}),
        ...(username ? { username } : {}),
      };
    }

    const enduser = this.text(claims[CLAIM_ENDUSER]);
    const sub = this.text(claims.sub);
    if (!sub || !enduser) throw this.invalid('JWT thiếu danh tính người dùng');
    return {
      _id: this.toInternalUserId(sub),
      username: enduser,
      role: this.adminSubjects.has(enduser) ? 'admin' : 'user',
    };
  }

  // `kid` trong header JWT của WSO2 4.x không cùng định dạng với `kid` trong JWKS, nên không
  // tra theo `kid` được: thử từng khóa của JWKS (thường chỉ có một).
  private async signatureMatches(signed: string, signature: string) {
    const data = Buffer.from(signed);
    const sig = Buffer.from(signature, 'base64url');
    for (const retry of [false, true]) {
      const keys = await this.loadKeys(retry);
      if (keys.some((key) => verify('RSA-SHA256', data, key, sig))) return true;
    }
    return false;
  }

  /** `forceRefresh` để bắt kịp khi WSO2 đổi khóa ký. */
  private async loadKeys(forceRefresh: boolean): Promise<KeyObject[]> {
    const fresh = Date.now() - this.loadedAt < KEYS_TTL_MS;
    if (this.keys.length && fresh && !forceRefresh) return this.keys;
    if (forceRefresh && Date.now() - this.loadedAt < 5_000) return this.keys;
    try {
      const response = await fetch(this.jwksUrl, {
        signal: AbortSignal.timeout(3_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const jwks = (await response.json()) as { keys?: object[] };
      this.keys = (jwks.keys ?? []).map((jwk) =>
        createPublicKey({ key: jwk as never, format: 'jwk' }),
      );
      this.loadedAt = Date.now();
      return this.keys;
    } catch {
      throw new ServiceUnavailableException({
        message: 'Không lấy được JWKS từ WSO2',
      });
    }
  }

  /**
   * Cấu hình A: Todo lưu `createdBy`/`assignedTo` là ObjectId của User, còn `sub` của WSO2 là
   * UUID. Chỉ cho lab: băm `sub` thành 24 ký tự hex để mỗi người dùng WSO2 luôn ứng với đúng một
   * ObjectId. Cấu hình C không cần vì token của Auth mang sẵn ObjectId.
   */
  private toInternalUserId(sub: string): string {
    return createHash('sha256').update(sub).digest('hex').slice(0, 24);
  }

  private record(value: unknown): Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  }

  private text(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  }

  private parse(part: string): Record<string, unknown> {
    try {
      return JSON.parse(
        Buffer.from(part, 'base64url').toString('utf8'),
      ) as Record<string, unknown>;
    } catch {
      throw this.invalid('JWT không đọc được');
    }
  }

  private invalid(message: string) {
    return new UnauthorizedException({ message });
  }
}
