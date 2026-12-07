import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomUUID,
} from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

export interface SessionUser {
  _id: string;
  email: string;
  username: string;
  role: string;
}

export interface PublicJwk {
  kty: string;
  n: string;
  e: string;
  kid: string;
  alg: 'RS256';
  use: 'sig';
}

const DEFAULT_TTL_SECONDS = 7 * 24 * 60 * 60;

/**
 * Lab WSO2 cấu hình C: Auth làm Key Manager ngoài của WSO2. Gateway WSO2 không xác minh được
 * HS256 (khóa bí mật dùng chung), nên access token được ký RS256 bằng khóa riêng của Auth và
 * khóa công khai mở ở `GET /api/auth/jwks` cho WSO2 tải về.
 *
 * Chỉ bật khi có `AUTH_JWT_PRIVATE_KEY_FILE`; thiếu biến này Auth chạy HS256 như bản gốc.
 * Refresh token vẫn HS256 vì chỉ Auth tự đọc nó.
 */
@Injectable()
export class AccessTokenService {
  readonly enabled: boolean;
  private readonly signer?: JwtService;
  private readonly jwk?: PublicJwk;
  private readonly clientId: string;

  constructor(config: ConfigService) {
    const keyFile = config.get<string>('AUTH_JWT_PRIVATE_KEY_FILE')?.trim();
    // `azp` là claim WSO2 dùng để biết token thuộc Application nào (consumer key).
    this.clientId =
      config.get<string>('AUTH_JWT_CLIENT_ID')?.trim() || 'nrapp-web';
    this.enabled = Boolean(keyFile);
    if (!keyFile) return;

    const privateKey = createPrivateKey(readFileSync(keyFile));
    if (privateKey.asymmetricKeyType !== 'rsa') {
      throw new Error('AUTH_JWT_PRIVATE_KEY_FILE phải là khóa RSA (PEM)');
    }
    const publicKey = createPublicKey(privateKey);
    const { kty, n, e } = publicKey.export({ format: 'jwk' });
    if (!kty || !n || !e) throw new Error('Không đọc được khóa công khai RSA');
    // kid theo RFC 7638 (băm JWK), đổi khóa thì kid tự đổi.
    const kid = createHash('sha256')
      .update(JSON.stringify({ e, kty, n }))
      .digest('base64url');
    this.jwk = { kty, n, e, kid, alg: 'RS256', use: 'sig' };

    const issuer =
      config.get<string>('AUTH_JWT_ISSUER')?.trim() || 'nrapp-auth';
    const ttl = Number(
      config.get<string>('AUTH_ACCESS_TOKEN_TTL_SECONDS') ??
        DEFAULT_TTL_SECONDS,
    );
    this.signer = new JwtService({
      privateKey,
      publicKey,
      signOptions: {
        algorithm: 'RS256',
        keyid: kid,
        issuer,
        audience: this.clientId,
        expiresIn:
          Number.isSafeInteger(ttl) && ttl > 0 ? ttl : DEFAULT_TTL_SECONDS,
      },
      verifyOptions: { algorithms: ['RS256'], issuer, audience: this.clientId },
    });
  }

  /**
   * Giữ claim `user` như token cũ (introspect và các service cũ đọc nó), thêm `sub`, `azp`,
   * `scope` cho WSO2 và `email`, `role`, `username` ở cấp ngoài để WSO2 chép sang Backend JWT.
   */
  sign(user: SessionUser): string {
    return this.requireSigner().sign(
      {
        user,
        email: user.email,
        username: user.username,
        role: user.role,
        azp: this.clientId,
        scope: 'default',
        tokenType: 'access',
      },
      { subject: user._id, jwtid: randomUUID() },
    );
  }

  verify(token: string): Record<string, unknown> {
    return this.requireSigner().verify<Record<string, unknown>>(token);
  }

  jwks(): { keys: PublicJwk[] } {
    return { keys: this.jwk ? [this.jwk] : [] };
  }

  private requireSigner(): JwtService {
    if (!this.signer)
      throw new Error('Chưa cấu hình AUTH_JWT_PRIVATE_KEY_FILE');
    return this.signer;
  }
}
