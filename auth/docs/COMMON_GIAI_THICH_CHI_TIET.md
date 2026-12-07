# Giải thích chi tiết thư mục `common` của Auth service

Tài liệu này giải thích toàn bộ **16 file TypeScript trong 10 thư mục con** của `backend/auth/src/common`, dựa trên code được đọc ngày **06/10/2026**. Nội dung gồm vai trò từng file, cách từng khối code hoạt động, nơi sử dụng, luồng dữ liệu và ý nghĩa các test hiện có.

Các đoạn code là trích từ source hiện tại hoặc ví dụ minh họa có ghi rõ. Những file bên ngoài `common` được nhắc đến để nối luồng, không phải để mở rộng thành tài liệu toàn bộ Auth service.

## Mục lục

1. [Vai trò của common và cây thư mục](#1-vai-trò-của-common-và-cây-thư-mục)
2. [Các khái niệm cần biết](#2-các-khái-niệm-cần-biết)
3. [Cách common được đưa vào ứng dụng](#3-cách-common-được-đưa-vào-ứng-dụng)
4. [config: kiểm tra và tạo khóa JWT](#4-config-kiểm-tra-và-tạo-khóa-jwt)
5. [decorators: khai báo quyền cho endpoint](#5-decorators-khai-báo-quyền-cho-endpoint)
6. [enums: hợp đồng role của ứng dụng](#6-enums-hợp-đồng-role-của-ứng-dụng)
7. [interfaces: kiểu dữ liệu identity và request](#7-interfaces-kiểu-dữ-liệu-identity-và-request)
8. [security: xác minh chữ ký Gateway](#8-security-xác-minh-chữ-ký-gateway)
9. [guards: kiểm tra identity và quyền truy cập](#9-guards-kiểm-tra-identity-và-quyền-truy-cập)
10. [middleware: tạo context cho request](#10-middleware-tạo-context-cho-request)
11. [logging: logger chung và vòng đời](#11-logging-logger-chung-và-vòng-đời)
12. [filters: xử lý lỗi HTTP tập trung](#12-filters-xử-lý-lỗi-http-tập-trung)
13. [utils: chuẩn hóa lỗi, identity và gộp truy vấn](#13-utils-chuẩn-hóa-lỗi-identity-và-gộp-truy-vấn)
14. [Các luồng thực tế từ đầu đến cuối](#14-các-luồng-thực-tế-từ-đầu-đến-cuối)
15. [Bảng tra cứu và cách đọc tiếp](#15-bảng-tra-cứu-và-cách-đọc-tiếp)
16. [Kiểm chứng tài liệu](#16-kiểm-chứng-tài-liệu)

## 1. Vai trò của common và cây thư mục

`common` chứa các thành phần có thể được dùng ở nhiều nơi trong Auth service: cấu hình khóa, kiểm tra request, hợp đồng kiểu dữ liệu, logging, xử lý lỗi và các hàm hỗ trợ. Đây là cách tổ chức source; tên thư mục `common` tự nó không khiến thành phần được áp dụng toàn cục.

Ví dụ, `RequestIdMiddleware` được áp dụng cho mọi route vì `CoreModule` đăng ký như vậy. `GatewayIdentityGuard` chỉ chạy trên các route có `@UseGuards(GatewayIdentityGuard)`.

```text
backend/auth/src/common/
├── config/
│   ├── jwt-secret.ts
│   └── jwt-secret.validation.spec.ts
├── decorators/
│   └── gateway-roles.decorator.ts
├── enums/
│   └── app-role.enum.ts
├── filters/
│   └── global-exception.filter.ts
├── guards/
│   └── gateway-identity.guard.ts
├── interfaces/
│   ├── gateway-identity.interface.ts
│   └── request-context.interface.ts
├── logging/
│   └── logger.ts
├── middleware/
│   └── request-id.middleware.ts
├── security/
│   ├── gateway-signature.service.ts
│   └── gateway-signature.service.spec.ts
└── utils/
    ├── error.util.ts
    ├── gateway-identity.util.ts
    ├── in-flight-reads.ts
    └── in-flight-reads.spec.ts
```

| Thư mục | Câu hỏi mà nó giải quyết |
| --- | --- |
| `config` | Khóa JWT có được cấu hình đúng trước khi chạy không? |
| `decorators` | Endpoint yêu cầu những role nào? |
| `enums` | Ứng dụng định nghĩa những role nào? |
| `interfaces` | Identity và request có hình dạng dữ liệu nào trong TypeScript? |
| `security` | Các header identity có chữ ký hợp lệ bằng khóa nội bộ không? |
| `guards` | Request có identity đáng tin và đủ quyền vào endpoint không? |
| `middleware` | Request mang ID nào để theo dõi xuyên suốt? |
| `logging` | Log của Auth được ghi qua logger nào và flush lúc nào? |
| `filters` | Exception HTTP được chuyển thành response và log như thế nào? |
| `utils` | Các thao tác nhỏ dùng lại được thực hiện ra sao? |

13 file là code ứng dụng, 3 file `.spec.ts` là test. Các file test không tham gia luồng HTTP trong lúc ứng dụng phục vụ request.

## 2. Các khái niệm cần biết

### 2.1. Middleware, guard, pipe, controller, service, filter

Trong những route đang xét, có thể đọc luồng theo sơ đồ sau. Sơ đồ giản lược, không thể hiện interceptor và các thành phần framework khác chưa cần cho phần `common` này.

```mermaid
flowchart TD
    A[HTTP request tới Auth] --> B[RequestIdMiddleware]
    B --> C{Route có GatewayIdentityGuard?}
    C -->|Có| D[Xác minh chữ ký, parse identity, kiểm tra role]
    C -->|Không| E[ValidationPipe nếu tham số có DTO phù hợp]
    D -->|Được phép| E
    E --> F[Controller]
    F --> G[AuthService và các dependency]
    G --> H[HTTP response thành công]
    D -->|Ném exception| I[GlobalExceptionFilter]
    E -->|Ném exception| I
    F -->|Ném exception| I
    G -->|Exception không được xử lý bên trong| I
    I --> J[Response lỗi đã chuẩn hóa]
```

- **Middleware** chuẩn bị request trước phần kiểm tra quyền và xử lý endpoint. Ở đây nó chuẩn hóa request ID.
- **Guard** quyết định request có được đi tiếp vào handler không.
- **Pipe** kiểm tra/chuyển đổi tham số; `ValidationPipe` dùng metadata của DTO khi DTO được khai báo phù hợp.
- **Controller** nhận tham số HTTP và gọi nghiệp vụ.
- **Service** thực hiện nghiệp vụ, truy vấn DB, Redis hoặc gọi dịch vụ khác.
- **Exception filter** nhận exception còn thoát ra ở ranh giới HTTP và tạo response lỗi.

Một lỗi đã được service bắt bằng `catch` rồi chuyển thành kết quả trả về sẽ không tự chạy vào filter. Ví dụ `validateToken()` trả `{ valid: false }`; sau đó controller `introspect()` chủ động ném `UnauthorizedException` nếu kết quả không hợp lệ.

### 2.2. Decorator và metadata

Decorator như `@GatewayRoles('admin')` gắn thông tin lên class hoặc method. Thông tin đó gọi là **metadata**. Nó chỉ là khai báo; cần guard đọc và thực thi.

`@Injectable()` cho Nest biết class có thể được quản lý qua dependency injection, nhưng vẫn cần đăng ký provider hoặc sử dụng theo cơ chế framework thích hợp. Nó không đồng nghĩa với tự chạy cho mọi request.

### 2.3. Kiểu TypeScript và kiểm tra runtime

`GatewayIdentity` là interface mô tả kiểu dữ liệu khi viết code. Interface bị xóa khi biên dịch sang JavaScript, nên không thể tự chặn JSON sai kiểu.

```ts
// Ép kiểu không xác minh dữ liệu thực tế.
const identity = input as GatewayIdentity;

// Hàm này có kiểm tra runtime và có thể trả null.
const checkedIdentity = parseGatewayIdentity(input);
```

Đó là lý do vừa có `interfaces/gateway-identity.interface.ts`, vừa có `utils/gateway-identity.util.ts`.

### 2.4. JWT, payload Base64 và chữ ký Gateway

| Thành phần | Mục đích trong hệ thống này |
| --- | --- |
| JWT | Token do Auth cấp cho client, được ký bằng `JWT_SECRET` |
| `x-user-payload` | JSON identity được chuyển sang chuỗi Base64 để gửi qua header |
| HMAC Gateway | Chứng minh chuỗi header đã được bên giữ khóa nội bộ ký, đồng thời ràng buộc method/path |
| Request ID | Liên kết request và log; trong chữ ký Gateway nó cũng là một phần dữ liệu được ký |

Base64 có thể giải mã dễ dàng; nó không tạo tính bí mật hay chứng minh dữ liệu đáng tin. Trong luồng protected route của Auth, chữ ký HMAC được xác minh trước khi JSON identity được sử dụng.

## 3. Cách common được đưa vào ứng dụng

Các file kết nối cần đọc cùng:

- [app.module.ts](../src/app.module.ts)
- [core.module.ts](../src/core/core.module.ts)
- [auth.module.ts](../src/modules/auth/auth.module.ts)
- [main.ts](../src/main.ts)

### 3.1. AppModule: nạp cấu hình và các module

`AppModule` import `CoreModule`, `ConfigModule.forRoot(...)`, `DatabaseModule`, `AuthModule`, `HealthModule`.

```ts
ConfigModule.forRoot({
  isGlobal: true,
  envFilePath: ['../.env', '.env'],
});
```

`ConfigService` cung cấp các giá trị mà `createJwtKey()` và `GatewaySignatureService` sử dụng. `isGlobal: true` giúp module khác sử dụng cấu hình mà không phải nạp lại file môi trường ở từng nơi.

Không nên suy diễn thứ tự hoàn thành constructor chỉ từ thứ tự trong mảng `imports`: Nest xây dựng dependency graph để khởi tạo provider.

### 3.2. CoreModule: nối những phần áp dụng xuyên suốt

```ts
@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    GatewaySignatureService,
    LoggerLifecycleService,
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
  ],
  exports: [GatewaySignatureService],
})
export class CoreModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
```

Giải thích từng điểm:

1. `@Global()` giúp provider được **export** từ module này có thể dùng ở module khác khi `CoreModule` đã được import vào ứng dụng.
2. `GatewaySignatureService` là provider được export, nên guard ở `AuthModule` có thể nhận nó qua constructor.
3. `LoggerLifecycleService` được Nest tạo và tham gia lifecycle; không cần controller gọi trực tiếp.
4. Token `APP_FILTER` khiến `GlobalExceptionFilter` trở thành exception filter toàn cục của ứng dụng.
5. `configure()` đăng ký middleware cho mọi route, gồm cả route công khai và health.

Tính toàn cục của module, tính toàn cục của exception filter và việc middleware áp dụng mọi route là ba cơ chế riêng.

### 3.3. AuthModule: đăng ký JWT và guard

```ts
JwtModule.registerAsync({
  imports: [ConfigModule],
  useFactory: (configService: ConfigService) => ({
    secret: createJwtKey(configService.get<string>('JWT_SECRET')),
    signOptions: { expiresIn: '7d', algorithm: 'HS256' },
    verifyOptions: { algorithms: ['HS256'] },
  }),
  inject: [ConfigService],
});
```

Factory chạy khi Nest tạo cấu hình JWT. Nếu secret sai, `createJwtKey()` ném lỗi và việc khởi động thất bại. Trong cấu hình hiện tại, access token dùng thời hạn mặc định 7 ngày. Service cấp refresh token ghi đè thời hạn thành 30 ngày khi ký.

`AuthModule` còn đăng ký `GatewayIdentityGuard` trong `providers`. Guard nhận `Reflector` của Nest và `GatewaySignatureService` được export từ `CoreModule`.

### 3.4. main.ts: logger, validation và shutdown

`NestFactory.create(AppModule, { logger: nestLogger })` đặt adapter logging của Auth vào Nest. `app.enableShutdownHooks()` bật các hook đóng ứng dụng. `app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }))` đăng ký kiểm tra DTO toàn cục.

Nếu bootstrap thất bại, `main.ts` gọi `logException()` với event `process.bootstrap.failed`, flush logger rồi đặt `process.exitCode = 1`. Đây là lỗi khởi động, không phải lỗi của HTTP request nên không đi qua `GlobalExceptionFilter`.

## 4. config: kiểm tra và tạo khóa JWT

### 4.1. `config/jwt-secret.ts`

Source: [jwt-secret.ts](../src/common/config/jwt-secret.ts).

File có hai nhiệm vụ: kiểm tra secret và chuyển secret hợp lệ thành `KeyObject` để cấu hình JWT.

#### Các import và hằng số

```ts
import { createSecretKey, KeyObject } from 'node:crypto';

const MINIMUM_JWT_SECRET_BYTES = 32;
const FORBIDDEN_JWT_SECRETS = new Set([
  'replace_with_at_least_32_random_characters',
  'your-super-secret-key-chatapp',
  'your_jwt_secret_here',
]);
```

`createSecretKey()` tạo đối tượng khóa đối xứng của Node.js. `KeyObject` là kiểu trả về. Hằng số yêu cầu tối thiểu 32 **byte**, và `Set` chứa ba chuỗi mẫu bị cấm dùng.

Danh sách cấm bổ sung cho kiểm tra độ dài: một chuỗi mẫu có thể đủ dài nhưng vẫn không phù hợp để làm secret.

#### `requireJwtSecret(value)`

```ts
export function requireJwtSecret(value: string | undefined): string {
  const secret = value?.trim();

  if (
    !secret ||
    Buffer.byteLength(secret, 'utf8') < MINIMUM_JWT_SECRET_BYTES ||
    FORBIDDEN_JWT_SECRETS.has(secret.toLowerCase())
  ) {
    throw new Error(
      `JWT_SECRET phải được cấu hình và có ít nhất ${MINIMUM_JWT_SECRET_BYTES} byte`,
    );
  }

  return secret;
}
```

Luồng xử lý:

1. `value?.trim()` bỏ khoảng trắng đầu/cuối nếu có chuỗi. Với `undefined`, optional chaining cho kết quả `undefined`.
2. `!secret` bắt trường hợp thiếu, rỗng hoặc toàn khoảng trắng sau khi trim.
3. `Buffer.byteLength(secret, 'utf8')` đếm kích thước UTF-8. ASCII thường chiếm 1 byte/ký tự; ký tự Unicode có thể chiếm nhiều byte.
4. `secret.toLowerCase()` được dùng để kiểm tra danh sách cấm không phân biệt hoa/thường. Giá trị trả về vẫn giữ nguyên chữ hoa/thường ban đầu, chỉ bỏ khoảng trắng đầu/cuối.
5. Nếu bất kỳ điều kiện nào đúng, hàm ném `Error`. Nếu hợp lệ, trả về chuỗi secret đã trim.

Phép `||` chạy từ trái sang phải và dừng khi gặp điều kiện đúng. Vì vậy, khi thiếu secret, các thao tác cần chuỗi ở phía sau không được thực hiện.

| Đầu vào minh họa | Kết quả |
| --- | --- |
| `undefined` | Ném lỗi |
| `'   '` | Trim thành rỗng và ném lỗi |
| `'short-secret'` | Không đủ 32 byte và ném lỗi |
| Chuỗi mẫu bị cấm | Ném lỗi dù có thể đủ độ dài |
| Chuỗi ASCII 32 byte có khoảng trắng đầu/cuối | Trả chuỗi 32 byte sau trim |

Kiểm tra này xác minh sự hiện diện, độ dài và danh sách cấm. Nó không đo tính ngẫu nhiên của secret: 32 ký tự lặp lại có thể qua kiểm tra độ dài. Chuỗi số trong test là dữ liệu kiểm thử, không phải secret được đề xuất cho môi trường chạy thật.

#### `createJwtKey(value)`

```ts
export function createJwtKey(value: string | undefined): KeyObject {
  return createSecretKey(Buffer.from(requireJwtSecret(value), 'utf8'));
}
```

Thứ tự từ trong ra ngoài:

```text
Giá trị JWT_SECRET
  → requireJwtSecret(): kiểm tra, trim
  → Buffer.from(..., 'utf8'): tạo byte của chuỗi
  → createSecretKey(...): tạo KeyObject
  → JwtModule dùng để ký/xác minh
```

File không tự sinh secret, không tự đọc `.env` và không mã hóa nội dung JWT. `AuthModule` đọc cấu hình rồi truyền vào hàm. Trong hệ thống hiện tại, JWT được ký HS256; việc chuyển sang `KeyObject` giữ nguyên vật liệu khóa, không đổi thành cặp khóa public/private.

### 4.2. `config/jwt-secret.validation.spec.ts`

Source: [jwt-secret.validation.spec.ts](../src/common/config/jwt-secret.validation.spec.ts).

File có 3 test:

| Test | Setup và assertion | Điều được chứng minh |
| --- | --- | --- |
| Từ chối secret thiếu/quá ngắn | Gọi với `undefined`, `'short-secret'`, chuỗi mẫu; dùng `expect(() => ...).toThrow(...)` | Hàm ném lỗi khi cấu hình không hợp lệ |
| Chuẩn hóa secret hợp lệ | Thêm khoảng trắng quanh chuỗi ASCII 32 byte; dùng `.toBe(secret)` | Secret được trim và giữ đúng nội dung bên trong |
| Ký/xác minh access token | Tạo `JwtService` với `createJwtKey()`, cấu hình verify HS256, ký rồi verify payload | Khóa tạo ra dùng được với JWT thực tế trong test |

`expect(() => ...)` truyền một hàm vào Jest để Jest có thể bắt exception. Nếu gọi hàm ném lỗi ngay trong đối số mà không bọc hàm, exception xảy ra trước khi matcher kiểm tra.

`.toMatchObject()` ở test JWT chỉ kiểm tra các trường cần thiết. JWT có thể có thêm trường như `iat` do thư viện sinh ra, nên không cần so sánh toàn bộ object bằng equality tuyệt đối.

Các test hiện tại không bao phủ từng chuỗi trong danh sách cấm, mọi biến thể Unicode, hoặc cấu hình `AuthModule` khi khởi động toàn bộ hệ thống.

## 5. decorators: khai báo quyền cho endpoint

### 5.1. `decorators/gateway-roles.decorator.ts`

Source: [gateway-roles.decorator.ts](../src/common/decorators/gateway-roles.decorator.ts).

```ts
import { SetMetadata } from '@nestjs/common';

export const GATEWAY_ROLES_KEY = 'gatewayRoles';

export const GatewayRoles = (...roles: string[]) =>
  SetMetadata(GATEWAY_ROLES_KEY, roles);
```

`GATEWAY_ROLES_KEY` là tên metadata dùng chung giữa nơi ghi và nơi đọc. Nếu decorator ghi một key còn guard đọc key khác, quyền đã khai báo sẽ không được guard tìm thấy.

`...roles: string[]` là rest parameter: nhận nhiều đối số chuỗi và gom thành mảng.

```ts
@GatewayRoles('admin')        // metadata: ['admin']
@GatewayRoles('admin', 'user') // metadata: ['admin', 'user']
```

`SetMetadata()` trả về decorator của Nest để gắn mảng role lên method hoặc class. File không đọc request, không kiểm tra chữ ký và không tự ném 403.

Ví dụ đang có trong `AuthController`:

```ts
@Patch('users/:id/role')
@UseGuards(GatewayIdentityGuard)
@GatewayRoles('admin')
async updateUserRole(...) { ... }
```

Luồng kết hợp:

```text
Decorator ghi ['admin'] dưới key gatewayRoles
  → Nest chạy GatewayIdentityGuard khi có request
  → Guard đọc metadata qua Reflector
  → Guard so sánh role trong identity đã xác minh
  → Khớp thì đi tiếp; không khớp thì 403
```

Decorator nhận `string[]`, nên TypeScript không giới hạn đối số vào `AppRole`. Nếu khai báo `@GatewayRoles('admn')`, file này không phát hiện lỗi chính tả. Trong controller hiện tại, các route admin đều dùng `'admin'`.

## 6. enums: hợp đồng role của ứng dụng

### 6.1. `enums/app-role.enum.ts`

Source: [app-role.enum.ts](../src/common/enums/app-role.enum.ts).

```ts
export enum AppRole {
  ADMIN = 'admin',
  USER = 'user',
}

export const APP_ROLES = Object.values(AppRole);
```

`ADMIN` và `USER` là tên thành viên enum dùng khi viết code. `'admin'` và `'user'` là giá trị thực dùng trong database, JSON và token.

Đây là string enum, nên `Object.values(AppRole)` cho danh sách giá trị role, tương ứng `['admin', 'user']`. Danh sách này dùng để kiểm tra dữ liệu và cấu hình schema.

| Nơi sử dụng | Cách sử dụng | Tác dụng |
| --- | --- | --- |
| `CredentialSchema` | `default: AppRole.USER`, `enum: APP_ROLES` | Credential mặc định là user, role được giới hạn theo schema |
| `UpdateUserRoleDto` | `@IsEnum(AppRole)` | Chặn role không hợp lệ ở bước validation DTO |
| `AuthService.updateUserRole()` | Trim, lowercase rồi `APP_ROLES.includes(...)` | Kiểm tra lại trong service |
| `AuthService.createCredential()` | `role: AppRole.USER` | Tài khoản được tạo với quyền user |
| `normalizeAppRole()` ở cuối `auth.service.ts` | Chuẩn hóa dữ liệu đọc; chỉ admin được giữ admin | Role cũ/khác hợp đồng được hạ về user |

Ví dụ body `{ "role": " ADMIN " }` được `UpdateUserRoleDto` transform thành `'admin'` rồi kiểm tra enum. Body `{ "role": "superadmin" }` không thuộc enum nên bị từ chối.

File enum không tự cập nhật database và không tự thực hiện phân quyền. Nó cung cấp các giá trị thống nhất để DTO, schema và service sử dụng. Guard hiện tại so sánh role từ metadata với identity; guard không gọi `APP_ROLES.includes()`.

## 7. interfaces: kiểu dữ liệu identity và request

### 7.1. `interfaces/gateway-identity.interface.ts`

Source: [gateway-identity.interface.ts](../src/common/interfaces/gateway-identity.interface.ts).

```ts
import type { Request } from 'express';

export interface GatewayIdentity {
  _id: string;
  email?: string;
  role?: string;
  username?: string;
}

export interface RequestWithGatewayIdentity extends Request {
  user?: GatewayIdentity;
}
```

`GatewayIdentity` mô tả identity đã được parse:

- `_id` bắt buộc và là chuỗi.
- `email`, `role`, `username` tùy chọn vì có thể thiếu trong payload.
- `role` là `string`, không phải `AppRole`; parser chỉ kiểm tra kiểu chuỗi, không kiểm tra enum.

`RequestWithGatewayIdentity extends Request` giữ toàn bộ kiểu request của Express rồi bổ sung thuộc tính `user`. Dấu `?` ở `user` phù hợp với việc request chưa qua guard có thể chưa được gán identity.

Guard dùng kiểu này tại `getRequest<RequestWithGatewayIdentity>()`, rồi gán `request.user = identity`. Kiểu generic giúp TypeScript hiểu thuộc tính; nó không biến đổi request hay tự kiểm tra JSON.

`import type` chỉ dùng cho thông tin kiểu; import đó được loại khi biên dịch. Express không phải được import ở đây để tạo một request mới.

### 7.2. `interfaces/request-context.interface.ts`

Source: [request-context.interface.ts](../src/common/interfaces/request-context.interface.ts).

```ts
import type { Request } from 'express';

export interface RequestContext {
  requestId: string;
}

export interface RequestWithContext extends Request {
  requestContext?: RequestContext;
  user?: {
    _id?: unknown;
    id?: unknown;
  };
}
```

`RequestContext` chứa ID liên kết log của một request. Middleware gán object này lên `request.requestContext`; exception filter đọc lại để đặt `requestId` vào response lỗi.

`requestContext?` là tùy chọn để code xử lý được request chưa có context, chẳng hạn mock trong test. Vì thế filter dùng fallback `'unknown'`.

Kiểu `user` ở interface này chỉ mô tả tối thiểu `_id`/`id` có thể tồn tại. Hai trường đều `unknown`: nơi dùng cần tự kiểm tra nếu muốn xử lý như chuỗi hoặc kiểu khác. Trong filter hiện tại, các trường `user` này không được đọc.

Hai interface request không tạo hai request riêng. Chúng là hai góc nhìn kiểu dữ liệu của cùng object Express: guard quan tâm identity, middleware/filter quan tâm context.

```text
Cùng một request object
  ├── headers['x-request-id']: ID đã chuẩn hóa
  ├── requestContext: { requestId }
  └── user: identity sau khi qua guard
```

`RequestContext` của Auth hiện chỉ có `requestId`. Không nên nhầm với interface cùng tên ở Gateway có thêm dữ liệu đo thời gian.

## 8. security: xác minh chữ ký Gateway

### 8.1. `security/gateway-signature.service.ts`

Source: [gateway-signature.service.ts](../src/common/security/gateway-signature.service.ts).

Service trả lời câu hỏi: **payload identity cùng request ID, timestamp và method/path có đúng với chữ ký tạo bằng khóa nội bộ hay không?**

Đây là kiểm tra HMAC cho request giữa Gateway và Auth, không phải verify access token của client. Access token được xử lý trong luồng introspection và ở Gateway.

#### Import và hợp đồng đầu vào

```ts
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';

interface SignedGatewayHeaders {
  context: string;
  payload: string;
  requestId?: string;
  signature?: string;
  timestamp?: string;
}
```

`createHmac()` tạo mã xác thực có khóa. `timingSafeEqual()` so sánh hai buffer với thời gian không phụ thuộc vào vị trí byte khác nhau khi các buffer có cùng độ dài.

`SignedGatewayHeaders` chỉ được dùng nội bộ file, không được export. Nó là object do guard dựng lên từ request:

| Trường | Nguồn trong request | Ví dụ minh họa |
| --- | --- | --- |
| `context` | Method viết hoa + `:` + `request.path` | `GET:/api/auth/me` |
| `payload` | Header `x-user-payload` | Chuỗi Base64 của JSON identity |
| `requestId` | Header `x-request-id` | `request-123` |
| `signature` | Header `x-user-signature` | Chuỗi hex HMAC-SHA256 |
| `timestamp` | Header `x-user-timestamp` | `Date.now().toString()` |

Các trường tùy chọn vẫn có thể bị thiếu lúc chạy. Service sẽ kiểm tra chúng và ném 401 nếu thiếu.

#### Constructor: chọn secret và dừng nếu cấu hình sai

```ts
const dedicatedSecret = configService
  .get<string>('AUTH_INTERNAL_SECRET')
  ?.trim();
const secret =
  dedicatedSecret || configService.get<string>('JWT_SECRET')?.trim();
```

Thứ tự ưu tiên:

1. Dùng `AUTH_INTERNAL_SECRET` sau trim nếu chuỗi không rỗng.
2. Nếu không có hoặc rỗng, dùng `JWT_SECRET` sau trim.
3. Kiểm tra secret được chọn: phải tồn tại, ít nhất 32 byte và không thuộc ba chuỗi mẫu bị cấm.
4. Nếu sai, ném `Error` và provider không khởi tạo được.
5. Nếu đúng, lưu vào `this.secret` để các request sau sử dụng.

Nếu `AUTH_INTERNAL_SECRET` có giá trị nhưng quá ngắn hoặc thuộc danh sách cấm, code **không** quay lại dùng `JWT_SECRET` hợp lệ. Secret riêng đã được chọn thì phải vượt qua validation.

`private readonly secret` nghĩa là thuộc tính nội bộ class và không được gán lại theo quy tắc TypeScript sau khởi tạo. `readonly` không phải cơ chế mã hóa secret hay bảo vệ bộ nhớ.

Hai phía Gateway và Auth cần chọn cùng vật liệu khóa để chữ ký khớp. `AUTH_INTERNAL_SECRET` dành cho HMAC nội bộ; `JWT_SECRET` vẫn cần hợp lệ riêng vì `AuthModule` dùng nó cho JWT.

#### Constructor: cấu hình cửa sổ timestamp

```ts
const configuredMaxAge = Number(
  configService.get<string>('AUTH_SIGNATURE_MAX_AGE_MS') ?? 300_000,
);
this.maxAgeMs =
  Number.isSafeInteger(configuredMaxAge) && configuredMaxAge > 0
    ? configuredMaxAge
    : 300_000;
```

Mặc định là `300_000 ms`, tương đương 5 phút. Giá trị cấu hình phải là số nguyên an toàn và lớn hơn 0. Giá trị sai ở đây được thay bằng mặc định, không làm khởi động thất bại.

| Giá trị cấu hình minh họa | Giá trị dùng |
| --- | --- |
| Không cấu hình | 300000 |
| `'60000'` | 60000 |
| `'0'`, `'-1'`, `'1.5'`, `'abc'`, chuỗi rỗng | 300000 |

`??` chỉ fallback cho `null`/`undefined`; chuỗi rỗng vẫn vào `Number('')`, thành 0 và bị kiểm tra phía sau thay bằng mặc định.

#### `assertTrusted()`: bước 1, kiểm tra header bắt buộc

```ts
const { context, payload, requestId, signature, timestamp } = headers;
if (!requestId || !signature || !timestamp) {
  throw new UnauthorizedException('Thông tin Gateway không hợp lệ');
}
```

Service kiểm tra ba trường có giá trị truthy. `payload` đã được guard kiểm tra trước khi gọi service. Method này trả `void`: không ném exception nghĩa là đã vượt qua các kiểm tra.

#### Bước 2, kiểm tra timestamp

```ts
const timestampNumber = Number(timestamp);
if (
  !Number.isSafeInteger(timestampNumber) ||
  Math.abs(Date.now() - timestampNumber) > this.maxAgeMs
) {
  throw new UnauthorizedException('Thông tin Gateway đã hết hạn');
}
```

Timestamp dùng đơn vị millisecond của `Date.now()`. `Number.isSafeInteger()` loại số không nguyên, NaN, Infinity hoặc ngoài miền số nguyên biểu diễn an toàn.

`Math.abs()` kiểm tra cả timestamp quá cũ và timestamp quá xa trong tương lai. Với mặc định 5 phút, độ lệch đúng 300000 ms được chấp nhận vì điều kiện là `>`; vượt mốc đó bị từ chối.

Thông báo “đã hết hạn” cũng dùng cho timestamp không hợp lệ về định dạng số. Hàm không bắt buộc chuỗi chỉ gồm chữ số: nó kiểm tra kết quả `Number(timestamp)`, còn khi tính HMAC vẫn dùng chuỗi timestamp gốc.

#### Bước 3, tự tính chữ ký kỳ vọng

```ts
const expected = createHmac('sha256', this.secret)
  .update(`${timestamp}.${requestId}.${payload}.${context}`)
  .digest('hex');
```

Thông điệp được ký có thứ tự chính xác:

```text
timestamp.requestId.payload.context
```

Trong đó `context` có dạng `METHOD:/đường/dẫn/thực/tế`.

Ví dụ minh họa:

```text
timestamp = một chuỗi Date.now() hiện tại
requestId = request-123
payload   = chuỗi Base64 identity
context   = PATCH:/api/auth/users/507f1f77bcf86cd799439011/role
```

Gateway dùng cùng thứ tự, cùng dấu chấm và cùng chuỗi context. Nếu một trong các thành phần bị đổi mà chữ ký vẫn giữ nguyên, chữ ký kỳ vọng sẽ khác.

`digest('hex')` tạo chuỗi hex chữ thường; HMAC-SHA256 dài 32 byte nên chuỗi hex dài 64 ký tự. Service không giải mã chuỗi hex nhận được về 32 byte, mà so sánh byte UTF-8 của hai chuỗi hex.

#### Bước 4, so sánh chữ ký

```ts
const suppliedBuffer = Buffer.from(signature, 'utf8');
const expectedBuffer = Buffer.from(expected, 'utf8');
if (
  suppliedBuffer.length !== expectedBuffer.length ||
  !timingSafeEqual(suppliedBuffer, expectedBuffer)
) {
  throw new UnauthorizedException('Chữ ký Gateway không hợp lệ');
}
```

So sánh độ dài trước vì `timingSafeEqual()` yêu cầu hai buffer cùng độ dài. Phép `||` dừng sớm nếu khác độ dài, tránh gọi hàm với đầu vào không phù hợp.

Chuỗi chữ ký phải khớp đúng byte: hex viết hoa dù biểu diễn cùng giá trị toán học vẫn khác chuỗi hex chữ thường mà code tạo ra.

#### Tác dụng và phạm vi chính xác

Chữ ký ràng buộc timestamp, request ID, payload và method/path. `GET:/api/auth/me` khác `DELETE:/api/auth/me`; path của user A khác path của user B.

HMAC này không bao gồm body hoặc query string. `request.path` không chứa query. Timestamp giới hạn độ tuổi/độ lệch; service không lưu nonce hay request ID đã sử dụng, nên không bảo đảm request chỉ được chấp nhận một lần trong cửa sổ hợp lệ.

Service chứng minh request được ký bởi bên giữ secret chung. Nó không xác minh nguồn mạng theo IP, không truy vấn trạng thái tài khoản, không kiểm tra role, và không mã hóa identity. Những trách nhiệm khác nằm ở lớp tương ứng trong luồng.

### 8.2. `security/gateway-signature.service.spec.ts`

Source: [gateway-signature.service.spec.ts](../src/common/security/gateway-signature.service.spec.ts).

File có 3 test:

| Test | Cách thực hiện | Ý nghĩa |
| --- | --- | --- |
| Chấp nhận chữ ký đúng và ràng buộc method/path | Tạo service bằng `JWT_SECRET`, tính HMAC cho `GET:/api/auth/me`, gọi `assertTrusted()` | Chữ ký đúng được chấp nhận và cơ chế fallback JWT secret hoạt động trong setup |
| Đổi context thành `DELETE:/api/auth/me` | Giữ chữ ký cũ, thay context rồi expect ném lỗi chữ ký | Không thể dùng nguyên chữ ký GET cho context DELETE |
| Từ chối secret yếu | Khởi tạo với `'short'` | Constructor chặn secret thiếu độ dài |
| Từ chối secret mẫu | Cấu hình secret riêng là chuỗi mẫu và JWT secret hợp lệ | Secret riêng sai không được che bằng fallback JWT secret |

Hai dòng đầu thuộc cùng một `it()`, nên tổng vẫn là 3 test. Test đầu dùng payload giả `'encoded-user'`: service chỉ kiểm tra chữ ký của chuỗi, không parse identity. Việc decode và parse thuộc guard.

Tên test đề cập method/path, nhưng trường hợp đổi context hiện thực sự thay **method**, giữ path. Chưa có assertion riêng cho đổi path, timestamp hết hạn, thiếu header hay signature khác độ dài. Đây là phạm vi của test hiện có, không phải những hành vi đã được toàn bộ test xác nhận.

## 9. guards: kiểm tra identity và quyền truy cập

### 9.1. `guards/gateway-identity.guard.ts`

Source: [gateway-identity.guard.ts](../src/common/guards/gateway-identity.guard.ts).

`GatewayIdentityGuard implements CanActivate` triển khai cửa kiểm tra trước controller. `canActivate()` ở đây là hàm đồng bộ trả `boolean`: HMAC, JSON parse và đọc metadata đều không cần chờ DB.

Constructor nhận hai dependency:

```ts
constructor(
  private readonly reflector: Reflector,
  private readonly signatureService: GatewaySignatureService,
) {}
```

`Reflector` đọc metadata role; `signatureService` xác minh dữ liệu được ký.

#### Bước 1, lấy request HTTP và payload

```ts
const request = context
  .switchToHttp()
  .getRequest<RequestWithGatewayIdentity>();
const payload = this.headerValue(request.headers['x-user-payload']);
if (!payload) {
  throw new UnauthorizedException('Thiếu thông tin định danh người dùng');
}
```

`ExecutionContext` cho biết handler/class đang xử lý và đối tượng request. `switchToHttp()` chọn góc nhìn HTTP vì guard này phục vụ HTTP route.

Payload phải là một chuỗi có giá trị truthy. Chuỗi rỗng hoặc kiểu header không được chấp nhận sẽ bị trả 401 ngay; lúc này signature service chưa chạy.

#### Bước 2, xác minh nguồn tin cậy qua chữ ký

```ts
this.signatureService.assertTrusted({
  context: `${request.method.toUpperCase()}:${request.path}`,
  payload,
  requestId: this.headerValue(request.headers['x-request-id']),
  signature: this.headerValue(request.headers['x-user-signature']),
  timestamp: this.headerValue(request.headers['x-user-timestamp']),
});
```

Guard tự tính context từ request hiện tại. Nó không dùng context do client khai báo trong header, nên chữ ký cho method/path khác sẽ không khớp.

`request.path` là path thực tế, ví dụ `/api/auth/users/507f1f77bcf86cd799439011/role`, không phải route template `/api/auth/users/:id/role`. Điều này ràng buộc chữ ký vào ID cụ thể trong URL.

Nếu `assertTrusted()` ném exception, guard dừng tại đây, không decode JSON và không vào controller.

#### Bước 3, decode/parse rồi gán identity

```ts
const identity = this.parseIdentity(payload);
request.user = identity;
```

Gán `request.user` giúp code phía sau có thể lấy identity qua request. Tuy nhiên controller Auth hiện tại của các route `/me` vẫn nhận `@Headers('x-user-payload')` và để service parse lại header, chưa sử dụng `@Req().user`.

Điều này có nghĩa: guard đã xác minh header trước; controller vẫn truyền đúng header ấy vào service. Các route admin lấy ID tài khoản đích từ URL, còn quyền admin được guard xác định từ identity người đang gọi.

#### Bước 4, đọc role từ metadata

```ts
const requiredRoles = this.reflector.getAllAndOverride<string[]>(
  GATEWAY_ROLES_KEY,
  [context.getHandler(), context.getClass()],
);
```

Thứ tự là handler trước, class sau. `getAllAndOverride()` tìm giá trị metadata được định nghĩa đầu tiên theo thứ tự này.

- Metadata trên method ưu tiên hơn metadata trên class.
- Các mảng không được cộng/gộp tự động.
- Nếu method không có metadata, có thể dùng metadata trên class.
- Nếu method khai báo mảng rỗng `@GatewayRoles()`, nó override role ở class bằng mảng rỗng.

#### Bước 5, kiểm tra quyền

```ts
if (
  requiredRoles?.length &&
  !requiredRoles.some(
    (role) => identity.role?.toLowerCase() === role.toLowerCase(),
  )
) {
  throw new ForbiddenException('Bạn không có quyền thực hiện thao tác này');
}

return true;
```

`some()` mang ý nghĩa **khớp ít nhất một role**. Với `['admin', 'user']`, identity chỉ cần khớp admin hoặc user; không cần có cả hai.

`requiredRoles?.length` khiến việc kiểm tra role chỉ chạy khi có danh sách không rỗng. Route không khai báo role vẫn phải qua xác minh chữ ký và identity nếu đã gắn guard.

So sánh không phân biệt hoa/thường, nhưng không trim. `'ADMIN'` khớp `'admin'`; `' admin '` không khớp `'admin'`. `role` có thể thiếu: khi endpoint yêu cầu role thì phép so sánh không khớp, dẫn đến 403.

`request.user` đã được gán trước bước kiểm tra role. Nếu role không đủ, request vẫn không vào handler, dù object request đã có identity.

#### Hàm phụ `headerValue()`

```ts
private headerValue(
  value: string | string[] | undefined,
): string | undefined {
  return typeof value === 'string' ? value : undefined;
}
```

Express có thể biểu diễn header bằng chuỗi, mảng hoặc `undefined`. Hàm chỉ nhận chuỗi. Với mảng, nó không lấy phần tử đầu mà trả `undefined`. Đây là kiểm tra trên giá trị framework cung cấp; không nên suy diễn mọi header lặp trên wire đều sẽ được Express biểu diễn thành mảng.

Hàm không trim header. Các chuỗi payload, request ID, signature và timestamp đưa vào HMAC cần khớp đúng nội dung Gateway đã ký.

#### Hàm phụ `parseIdentity()`

```ts
private parseIdentity(payload: string) {
  try {
    const decoded = Buffer.from(payload, 'base64').toString('utf8');
    const identity = parseGatewayIdentity(JSON.parse(decoded) as unknown);
    if (!identity) throw new Error('Invalid identity');
    return identity;
  } catch {
    throw new UnauthorizedException('Thông tin định danh không hợp lệ');
  }
}
```

Luồng:

```text
Chuỗi Base64
  → Buffer.from(..., 'base64'): decode thành byte
  → toString('utf8'): chuỗi JSON
  → JSON.parse(): giá trị JavaScript
  → parseGatewayIdentity(): kiểm tra object và các trường
  → GatewayIdentity hoặc exception 401
```

`as unknown` nhấn mạnh dữ liệu JSON chưa được tin cậy; parser mới quyết định giá trị có phù hợp không.

`try/catch` gom lỗi JSON, lỗi parse identity và lỗi khác trong khối về một `UnauthorizedException`. Chuỗi Base64 không được kiểm tra bằng regex/canonical round-trip riêng; `Buffer.from()` có cách decode khá linh hoạt, rồi JSON và cấu trúc identity được kiểm tra tiếp.

#### Phân biệt 401 và 403

| Tình huống trong guard | HTTP status |
| --- | --- |
| Thiếu payload | 401 |
| Thiếu/sai thông tin chữ ký hoặc timestamp quá lệch | 401 |
| Payload đã ký nhưng JSON/identity không hợp lệ | 401 |
| Chữ ký và identity hợp lệ nhưng thiếu role yêu cầu | 403 |
| Vượt qua toàn bộ kiểm tra | `return true`, đi tiếp vào handler |

Các route Auth đang dùng guard:

| Endpoint | Yêu cầu role metadata |
| --- | --- |
| `GET /api/auth/me` | Không khai báo role cụ thể |
| `PATCH /api/auth/me/email` | Không khai báo role cụ thể |
| `DELETE /api/auth/me` | Không khai báo role cụ thể |
| `GET /api/auth/users/:userId` | `admin` |
| `DELETE /api/auth/users/:userId` | `admin` |
| `PATCH /api/auth/users/:id/role` | `admin` |

Các route `register`, `login`, `verify`, `refresh`, `login-google` và `introspect` không gắn `GatewayIdentityGuard` trong controller Auth hiện tại. Riêng `introspect` kiểm tra `Authorization: Bearer ...` qua service; comment “Gateway nội bộ” không tự trở thành một kiểm tra chữ ký Gateway.

## 10. middleware: tạo context cho request

### 10.1. `middleware/request-id.middleware.ts`

Source: [request-id.middleware.ts](../src/common/middleware/request-id.middleware.ts).

```ts
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(
    request: RequestWithContext,
    response: Response,
    next: NextFunction,
  ): void {
    const { requestId } = createRequestCorrelation(
      request.headers[REQUEST_ID_HEADER],
    );

    request.requestContext = { requestId };
    request.headers[REQUEST_ID_HEADER] = requestId;
    response.setHeader(REQUEST_ID_HEADER, requestId);
    runWithLogContext({ request_id: requestId }, () => next());
  }
}
```

`RequestIdMiddleware` triển khai `NestMiddleware`, với method `use()` nhận request, response và hàm chuyển sang bước kế tiếp `next`.

`REQUEST_ID_HEADER`, `createRequestCorrelation()` và `runWithLogContext()` đều được import từ package cục bộ `@nrapp/observability`. Vì vậy cần đọc cả implementation của package để hiểu chính xác file này làm gì.

#### Bước 1, nhận hoặc tạo request ID

`REQUEST_ID_HEADER` có giá trị `'x-request-id'`. Hàm `createRequestCorrelation()` trong [request-id.js](../../logger/packages/observability/request-id.js) chấp nhận ID theo regex:

```text
^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$
```

ID dài từ 1 đến 128 ký tự, bắt đầu bằng chữ hoặc số; phần sau có thể chứa chữ, số, dấu chấm, gạch dưới, hai chấm và gạch ngang.

Middleware Auth không truyền option `trustIncoming: false`, nên package dùng mặc định chấp nhận incoming ID nếu đúng định dạng. Nếu thiếu hoặc sai định dạng, package sinh `randomUUID()`.

| Header đầu vào minh họa | Hành vi |
| --- | --- |
| `'request-123'` | Giữ ID này |
| Không có header | Sinh UUID |
| Chuỗi có khoảng trắng, ký tự ngoài hợp đồng hoặc quá dài | Sinh UUID |
| Giá trị dạng mảng | Không phải chuỗi hợp lệ, sinh UUID |

“Chấp nhận incoming ID” là chính sách correlation; nó không có nghĩa đã xác minh người gọi là Gateway.

#### Bước 2, ghi ID vào ba nơi

```ts
request.requestContext = { requestId };
request.headers[REQUEST_ID_HEADER] = requestId;
response.setHeader(REQUEST_ID_HEADER, requestId);
```

| Nơi ghi | Nơi dùng tiếp | Tác dụng |
| --- | --- | --- |
| `request.requestContext.requestId` | Exception filter | Gắn request ID vào response lỗi và log lỗi |
| `request.headers['x-request-id']` | Controller nhận `@Headers(...)`, guard đọc header | Các lớp sau nhận cùng một ID đã chuẩn hóa |
| Response header `x-request-id` | Client/người kiểm tra request | Có ID để đối chiếu log ngay cả khi request lỗi |

Ghi lại header trên request là thay đổi object request trong process; nó không gửi một request HTTP mới.

#### Bước 3, mở logging context rồi gọi next

```ts
runWithLogContext({ request_id: requestId }, () => next());
```

Package dùng `AsyncLocalStorage` trong [context.js](../../logger/packages/observability/context.js) để lưu context theo chuỗi thực thi bất đồng bộ. Logger lấy `request_id` từ context khi ghi log.

`requestId` là tên trường trong object request/response lỗi; `request_id` là tên trường trong log. Chúng chứa cùng giá trị.

Điểm quan trọng là `next()` được gọi **bên trong callback** của `runWithLogContext()`. Nhờ vậy phần xử lý phía sau và các thao tác async thuộc context này có thể dùng ID tương ứng.

Không có biến global dạng `currentRequestId = ...` để request này ghi đè request khác. Package còn dùng `Symbol.for(...)` trên `globalThis` để dùng chung vùng AsyncLocalStorage khi có nhiều bản import package trong cùng process.

Context này không tự truyền sang service khác hoặc process khác. Khi gọi HTTP hay RabbitMQ, code nghiệp vụ vẫn phải chuyển request ID qua header hoặc metadata. Trong Auth, controller truyền ID vào service; service tiếp tục gửi vào HTTP tới User và vào các thao tác publish/enqueue liên quan.

#### Mối liên hệ với chữ ký Gateway

Middleware chạy trước guard và có thể thay header request ID không hợp lệ bằng UUID. HMAC Gateway lại ký request ID gốc. Do đó Gateway phải gửi ID đúng hợp đồng để Auth giữ nguyên và chữ ký khớp.

Nếu protected request thiếu `x-request-id`, middleware sẽ sinh ID trước khi guard đọc. Guard không nhất thiết thấy “thiếu request ID”; nhưng ID vừa sinh không khớp ID đã dùng trong chữ ký, nên request không có bộ header chữ ký nhất quán vẫn bị từ chối.

File này không tự ghi access log cho mỗi request, không đo thời gian và không kiểm tra quyền. Nhiệm vụ của nó là chuẩn bị correlation context.

## 11. logging: logger chung và vòng đời

### 11.1. `logging/logger.ts`

Source: [logger.ts](../src/common/logging/logger.ts).

```ts
import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import {
  createAppLogger,
  flushLogger,
  PinoNestLogger,
} from '@nrapp/observability';

export const appLogger: ReturnType<typeof createAppLogger> = createAppLogger({
  serviceName: 'auth',
});

export const nestLogger = new PinoNestLogger(appLogger, 'Auth');

@Injectable()
export class LoggerLifecycleService implements OnApplicationShutdown {
  async onApplicationShutdown(): Promise<void> {
    await flushLogger(appLogger);
  }
}
```

File cung cấp ba thành phần: logger gốc, adapter cho Nest, và provider tham gia lifecycle shutdown.

#### `appLogger`: một logger dùng chung trong module

`createAppLogger({ serviceName: 'auth' })` tạo logger Pino qua package observability. `ReturnType<typeof createAppLogger>` lấy kiểu trả về của hàm để TypeScript kiểm tra cách dùng logger.

`appLogger` được tạo ở top-level khi module này được nạp, không phải mỗi request tạo một logger mới.

Implementation trong [logger.js](../../logger/packages/observability/logger.js) bổ sung các trường như:

- `service.name`: ở đây cố định `'auth'`.
- `service.version`: lấy theo option/biến môi trường/package version.
- `deployment.environment`: môi trường triển khai.
- `timestamp`, `severity`, `message`.
- `request_id`: lấy qua mixin đọc AsyncLocalStorage nếu đang trong context request.

Package chọn level theo `LOG_LEVEL`, mặc định `info`. Format theo `LOG_FORMAT`; nếu không chỉ định thì production/test dùng JSON, các môi trường khác mặc định pretty. Với destination mặc định, log error/fatal đi stderr, các mức thấp hơn đi stdout.

Logger có sanitizer/redaction cho các trường nhạy cảm theo quy tắc của package, như token, password, OTP, payload và email. Điều đó giải thích vì sao file Auth chỉ gọi factory mà vẫn có log có cấu trúc và cơ chế che dữ liệu.

Ví dụ minh họa cách gọi:

```ts
appLogger.info(
  { 'event.name': 'service.started', 'server.port': 4000 },
  'Auth service đã khởi động',
);
```

Ở log khởi động này thường chưa có request context, nên không cần `request_id`. Các log được gọi trong context do middleware thiết lập sẽ được bổ sung correlation field.

Factory đọc `process.env` tại thời điểm tạo logger. File này không lấy cấu hình logging qua `ConfigService`, nên không nên hiểu rằng logger được tái tạo mỗi lần cấu hình thay đổi.

#### `nestLogger`: chuyển API logger của Nest sang Pino

```ts
export const nestLogger = new PinoNestLogger(appLogger, 'Auth');
```

Nest sử dụng các method như `log`, `warn`, `error`, `debug`, `verbose`. Adapter chuyển sang method của logger gốc:

| Nest | Logger gốc |
| --- | --- |
| `log()` | `info()` |
| `warn()` | `warn()` |
| `error()` | `error()` |
| `debug()` | `debug()` |
| `verbose()` | `trace()` |
| `fatal()` | `fatal()` |

Adapter thêm `event.name` theo dạng `nest.info`, `nest.warn`, ... và `nest.context` khi có context. `'Auth'` là context mặc định; logger tại class có thể cung cấp context cụ thể.

Trong `AuthService`, code `new Logger(AuthService.name)` dùng API logger của Nest. Vì bootstrap đã cấu hình `logger: nestLogger`, log của Nest được đưa qua adapter này.

#### `LoggerLifecycleService`: flush lúc shutdown

`OnApplicationShutdown` là interface lifecycle; Nest gọi `onApplicationShutdown()` khi đi qua quy trình đóng ứng dụng. `CoreModule` đăng ký provider này và `main.ts` bật shutdown hooks.

`await flushLogger(appLogger)` yêu cầu flush thông qua helper. Implementation hiện tại trong [index.js](../../logger/packages/observability/index.js) kiểm tra có method `flush` rồi gọi và `await Promise.resolve(...)` kết quả. Đây là thao tác flush theo API logger đang cung cấp, không phải đóng toàn bộ dependency hoặc gửi log trực tiếp lên Loki.

Nếu process bị kết thúc cưỡng bức mà không chạy lifecycle, hook này không có cơ hội chạy. Tại lỗi bootstrap, `main.ts` chủ động flush riêng vì có thể chưa khởi tạo xong application để đi qua shutdown bình thường.

## 12. filters: xử lý lỗi HTTP tập trung

### 12.1. `filters/global-exception.filter.ts`

Source: [global-exception.filter.ts](../src/common/filters/global-exception.filter.ts).

```ts
@Catch()
@Injectable()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(private readonly httpAdapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const httpContext = host.switchToHttp();
    const request = httpContext.getRequest<RequestWithContext>();
    const result = handleOriginHttpException(appLogger, exception, {
      requestId: request.requestContext?.requestId ?? 'unknown',
      method: request.method,
      route: routeTemplate(request),
      eventName: 'auth.http.request.failed',
    });

    this.httpAdapterHost.httpAdapter.reply(
      httpContext.getResponse(),
      result.body,
      result.statusCode,
    );
  }
}
```

#### Decorator và dependency

`@Catch()` không truyền loại exception cụ thể, nên filter có thể nhận nhiều loại exception. `APP_FILTER` trong `CoreModule` làm nó được áp dụng toàn cục cho ứng dụng. “Toàn cục” ở đây không biến nó thành handler của mọi lỗi process, WebSocket hoặc background job; implementation đang truy cập HTTP context.

`HttpAdapterHost` cung cấp adapter HTTP của Nest. Gọi `httpAdapter.reply()` giúp gửi status/body qua adapter, thay vì gọi trực tiếp `response.status(...).json(...)`.

#### Method `catch()`

1. Nhận `exception: unknown`, vì JavaScript có thể throw giá trị không phải `Error`.
2. Lấy request/response từ HTTP context.
3. Lấy `requestId`; nếu context thiếu thì dùng `'unknown'`.
4. Lấy method và route template để đưa vào thông tin xử lý lỗi.
5. Gọi helper `handleOriginHttpException()` trong package observability.
6. Gửi `result.body` với `result.statusCode` cho client.

Filter không tự quyết định từng mã lỗi bằng chuỗi `if`; phần đó được dùng chung trong package.

#### Hai nhánh của `handleOriginHttpException()`

Implementation: [http-boundary.js](../../logger/packages/observability/http-boundary.js) và [errors.js](../../logger/packages/observability/errors.js).

**Nhánh lỗi được dự kiến (`expected`).** Mặc định các status 400–499 được xem là expected, trừ khi exception có override. Helper chuẩn hóa body và trả về, không gọi `logException()` trong nhánh này.

Ví dụ từ guard:

```json
{
  "statusCode": 403,
  "code": "FORBIDDEN",
  "message": "Bạn không có quyền thực hiện thao tác này",
  "requestId": "request-123"
}
```

Đây là body minh họa theo trường hợp `ForbiddenException` hiện tại. Một lớp khác có thể có log riêng, nhưng filter/helper không tự ghi exception log cho mọi 4xx.

Nếu helper xác định được các trường validation, response có thể mang `code: 'VALIDATION_ERROR'`, message chung `'Dữ liệu không hợp lệ'` và `details.fields`. Việc trích trường từ message dùng quy tắc cụ thể của package, không bảo đảm mọi câu lỗi DTO đều được chuyển thành tên trường.

**Nhánh lỗi ngoài dự kiến (`unexpected`).** Helper tạo/gắn error ID, ghi log exception với event `auth.http.request.failed`, method, route, status và request ID; response che message nội bộ.

Ví dụ một `Error` không có HTTP status:

```json
{
  "statusCode": 500,
  "code": "INTERNAL_ERROR",
  "message": "Internal server error",
  "requestId": "request-123",
  "errorId": "một-uuid-do-helper-tạo"
}
```

Request ID xác định request; error ID xác định lỗi được ghi. Log có trường `request_id` và `error.id` để đối chiếu với hai trường response `requestId`, `errorId`.

Helper có thể giữ status 502/503/504 khi exception cung cấp status đó. Không nên hiểu mọi lỗi unexpected đều bị đổi status thành 500; ví dụ trên dùng 500 vì `Error` thông thường không có status riêng.

#### Hàm phụ `routeTemplate()`

```ts
function routeTemplate(request: RequestWithContext): string {
  const route: unknown = request.route;
  const routePath = isRecord(route) ? route.path : undefined;
  if (typeof routePath !== 'string') return 'unknown';
  return `${request.baseUrl ?? ''}${routePath}` || '/';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
```

`isRecord()` loại null, array và giá trị không phải object. Kiểu trả về `value is Record<string, unknown>` là type predicate: sau khi hàm trả true, TypeScript cho phép truy cập các thuộc tính như dữ liệu record.

`routeTemplate()` lấy `request.route.path`, nối với `request.baseUrl`. Nếu route chưa có hoặc path không phải chuỗi, dùng `'unknown'`. Nếu chuỗi nối rỗng, dùng `'/'`.

Ví dụ:

```text
URL request thực:  /api/auth/users/507f1f77bcf86cd799439011/role
Route template:   /api/auth/users/:id/role
```

Log route template gom các request của nhiều user vào cùng một tên route, hữu ích cho tìm kiếm và thống kê, đồng thời tránh đưa từng ID vào tên route. Helper observability còn normalize route tiếp bằng [route.js](../../logger/packages/observability/route.js).

Hai cách đọc path có mục đích khác nhau: guard dùng **path thực** để chữ ký ràng buộc đúng tài nguyên; filter dùng **template** để log mô tả endpoint chung.

## 13. utils: chuẩn hóa lỗi, identity và gộp truy vấn

### 13.1. `utils/error.util.ts`

Source: [error.util.ts](../src/common/utils/error.util.ts).

```ts
export const toError = (value: unknown): Error => {
  if (value instanceof Error) return value;
  return new Error(typeof value === 'string' ? value : 'Unknown error');
};
```

JavaScript cho phép `throw new Error(...)`, `throw 'lỗi'` và thậm chí `throw { message: ... }`. Khi nhận giá trị `unknown`, code không thể an toàn giả định có `.message`.

`toError()` chuyển dữ liệu thành `Error` theo ba trường hợp:

| Giá trị | Kết quả |
| --- | --- |
| Một instance `Error` hoặc subclass của `Error` | Trả nguyên instance, giữ message/stack và thuộc tính hiện có |
| Chuỗi | Tạo `new Error(chuỗi)` |
| Object thường, null, undefined, number, boolean, ... | Tạo `new Error('Unknown error')` |

Object `{ message: 'DB down' }` không tự được xem là `Error`; helper sẽ trả message `'Unknown error'`. Hàm không stringify object, không giữ `cause` của object thường và không tự log.

Những nơi Auth sử dụng:

- `validateToken()`: lấy message để trả `{ valid: false, message }` trong `catch`.
- `loginWithGoogle()`: lấy message rồi ném `BadRequestException`.
- `loadUsername()`: lấy message cho log warn và tiếp tục bằng fallback username.

Ví dụ minh họa:

```ts
try {
  await readSomething();
} catch (caught: unknown) {
  const error = toError(caught);
  console.log(error.message);
}
```

Ví dụ chỉ minh họa kiểu dữ liệu; code Auth thực tế dùng logger đã cấu hình ở những nơi có ghi log.

### 13.2. `utils/gateway-identity.util.ts`

Source: [gateway-identity.util.ts](../src/common/utils/gateway-identity.util.ts).

```ts
export function parseGatewayIdentity(value: unknown): GatewayIdentity | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }

  const record = value as Record<string, unknown>;
  if (typeof record._id !== 'string' || record._id.length === 0) {
    return null;
  }

  return {
    _id: record._id,
    ...(typeof record.email === 'string' ? { email: record.email } : {}),
    ...(typeof record.role === 'string' ? { role: record.role } : {}),
    ...(typeof record.username === 'string'
      ? { username: record.username }
      : {}),
  };
}
```

Hàm nhận dữ liệu chưa biết kiểu và trả object identity mới hoặc `null`. Nó không tự ném exception; nơi gọi quyết định xử lý kết quả không hợp lệ.

#### Kiểm tra lớp ngoài và `_id`

`typeof null` trong JavaScript cũng là `'object'`, nên cần điều kiện `value === null`. Array cũng có `typeof === 'object'`, nên phải kiểm tra `Array.isArray()` riêng.

Sau khi biết đầu vào là object không null/array, phép ép `as Record<string, unknown>` cho phép truy cập thuộc tính nhưng chưa tin kiểu của từng thuộc tính. `_id` tiếp tục được kiểm tra là chuỗi và có độ dài lớn hơn 0.

Các object `{ id: 'abc' }`, `{ _id: 123 }`, `{ _id: '' }` bị từ chối. `_id` toàn khoảng trắng vẫn vượt qua vì code không trim. Hàm cũng không xác minh `_id` là MongoDB ObjectId hợp lệ; truy vấn DB có thể phát hiện vấn đề ở bước sau.

#### Chỉ giữ các trường được chấp nhận

Biểu thức spread có điều kiện:

```ts
...(typeof record.email === 'string' ? { email: record.email } : {})
```

Có thể đọc như sau: nếu email là chuỗi, tạo object `{ email: ... }` rồi trải thuộc tính vào object kết quả; nếu không, trải object rỗng nên không bổ sung email.

Tương tự cho `role` và `username`. Nếu trường tùy chọn sai kiểu, hàm bỏ trường đó nhưng không từ chối toàn bộ identity nếu `_id` hợp lệ.

Ví dụ minh họa:

```ts
parseGatewayIdentity({
  _id: 'user-123',
  email: 'user@example.com',
  role: 123,
  username: 'Thanh',
  passwordHash: 'một-trường-không-thuộc-identity',
});

// Kết quả:
// {
//   _id: 'user-123',
//   email: 'user@example.com',
//   username: 'Thanh'
// }
```

Hàm không kiểm tra định dạng email, enum role, độ dài username hoặc chữ ký HMAC/JWT. Một role chuỗi `'superadmin'` vẫn được parser giữ; việc endpoint có chấp nhận hay không là quyết định của guard/service.

Hàm tạo object mới, nên những trường ngoài `_id`, `email`, `role`, `username` không bị truyền tiếp theo lối spread toàn bộ payload.

#### Ba nơi quan trọng gọi parser

| Nơi gọi | Dữ liệu đưa vào | Nếu trả null |
| --- | --- | --- |
| `GatewayIdentityGuard.parseIdentity()` | JSON sau khi decode payload header đã xác minh chữ ký | Ném 401 qua catch chung |
| `AuthService.validateToken()` | `decoded.user` sau khi verify JWT | Trả `{ valid: false, message: 'Token payload không hợp lệ' }` |
| `AuthService.parseUserPayload()` | JSON decode lại từ header khi xử lý `/me` | Ném `UnauthorizedException` |

Một khác biệt đáng chú ý: guard có `try/catch` bọc JSON parse, còn `AuthService.parseUserPayload()` hiện không bọc lỗi cú pháp JSON theo cùng cách. Ở luồng controller được bảo vệ bình thường, guard đã loại JSON không hợp lệ trước khi service được gọi.

### 13.3. `utils/in-flight-reads.ts`

Source: [in-flight-reads.ts](../src/common/utils/in-flight-reads.ts).

Đây là phần tối ưu truy vấn: **nhiều lần đọc cùng key đang chồng thời gian sẽ dùng chung một Promise**, và có thể giữ kết quả thêm một khoảng TTL nếu cấu hình.

Giả sử 20 request đồng thời cần đọc cùng credential. Không gộp thì có thể phát 20 truy vấn MongoDB giống nhau; với helper này, chúng có thể dùng kết quả của một truy vấn đang chạy.

Helper quản lý trong bộ nhớ của một object thuộc một instance Auth. Nó không phải Redis cache và không gộp request giữa nhiều process.

#### Generic `T` và hai Map

```ts
export class InFlightReads<T> {
  private readonly pending = new Map<string, Promise<T>>();
  private readonly cached = new Map<string, { value: T; expiresAt: number }>();
  // ...
}
```

`T` là kiểu kết quả đọc. Ví dụ `InFlightReads<string>` trả chuỗi; trong Auth, `T` là object credential gồm `_id`, `email`, `role`, hoặc `null`.

| Map | Giá trị chứa | Thời gian tồn tại |
| --- | --- | --- |
| `pending` | Promise của lần đọc đang chạy | Đến khi hoàn thành/thất bại hoặc bị invalidate |
| `cached` | Kết quả đã đọc và mốc hết hạn | Đến khi hết hạn được phát hiện, bị loại do đầy hoặc invalidate |

`readonly` bảo vệ việc gán lại biến Map theo TypeScript; vẫn có thể gọi `set()`, `delete()` để thay đổi nội dung Map.

#### Constructor và kiểm tra tham số

```ts
constructor(
  private readonly ttlMs = 0,
  private readonly maxEntries = 10_000,
  private readonly now: () => number = () => performance.now(),
) {
  if (
    !Number.isFinite(ttlMs) ||
    ttlMs < 0 ||
    !Number.isInteger(maxEntries) ||
    maxEntries < 1
  ) {
    throw new Error('Invalid read cache bounds');
  }
}
```

Parameter properties `private readonly ...` vừa khai báo tham số constructor vừa tạo thuộc tính class.

- `ttlMs = 0`: mặc định chỉ gộp những lần đọc đang chồng nhau, không giữ kết quả sau khi hoàn thành.
- `maxEntries = 10_000`: giới hạn số entry **cache kết quả**, không giới hạn số entry pending.
- `now()`: hàm đọc thời gian. Mặc định dùng `performance.now()`, phù hợp để đo khoảng thời gian với đồng hồ monotonic thay vì thời gian lịch.
- `ttlMs` phải hữu hạn, không âm. Helper này cho phép TTL số thập phân; `AuthService` áp thêm giới hạn TTL nguyên 0–5000.
- `maxEntries` phải nguyên và ít nhất 1.

Inject `now` giúp test điều khiển thời gian bằng biến, không cần đợi thật 2 giây hoặc thay đồng hồ hệ thống.

#### `run()`: bước 1, kiểm tra cache kết quả

```ts
const cached = this.cached.get(key);
if (cached && cached.expiresAt > this.now())
  return Promise.resolve(cached.value);
this.cached.delete(key);
```

Nếu có entry còn hạn, trả Promise đã resolve với giá trị đó và không gọi `read()`. Nếu hết hạn hoặc không có, xóa entry của key rồi xét bước sau.

Điều kiện là `expiresAt > now()`: tại đúng mốc hết hạn, cache đã không còn được dùng. Cache entry là object ngay cả khi `value` là `null`, nên kết quả `null` vẫn có thể được cache nếu TTL bật.

Không có timer quét toàn bộ cache. Entry hết hạn được loại khi key đó được đọc lại hoặc khi cơ chế giới hạn loại entry.

#### Bước 2, chia sẻ lần đọc đang chạy

```ts
const existing = this.pending.get(key);
if (existing) return existing;
```

Nếu có Promise pending cho cùng key, caller mới nhận **đúng Promise đó**, không khởi tạo thêm truy vấn. Key khác có Promise riêng.

Vì helper gộp theo key chứ không theo hàm, các caller dùng cùng key cần có cùng ý nghĩa đọc. Nếu hai hàm đọc khác nghiệp vụ dùng trùng key, hàm của caller sau có thể không được chạy.

#### Bước 3, tạo Promise đọc mới

```ts
const pending = Promise.resolve().then(read);
this.pending.set(key, pending);
```

`.then(read)` đặt việc gọi `read` vào microtask. Map được ghi trước khi hàm đọc thực sự bắt đầu, nên caller đồng thời tiếp theo có thể tìm thấy Promise để dùng chung.

Nếu callback `read()` ném lỗi đồng bộ, cơ chế Promise chuyển lỗi đó thành rejection. Nếu callback trả Promise, `pending` sẽ theo kết quả resolve/reject của nó.

Ví dụ minh họa:

```ts
const reads = new InFlightReads<string>();
const load = async () => 'kết quả từ DB';

const a = reads.run('user-123', load);
const b = reads.run('user-123', load);

// Khi lần đọc đầu vẫn pending, a và b là cùng Promise.
console.log(a === b); // true
```

#### Bước 4, tạo hàm release có kiểm tra Promise hiện hành

```ts
const release = () => {
  if (this.pending.get(key) === pending) this.pending.delete(key);
};
```

Hàm closure giữ `key` và `pending` của lần đọc đang xét. Nó chỉ xóa Map nếu Promise trong Map vẫn đúng là Promise này.

Tại sao cần so sánh tham chiếu? Sau `invalidate(key)`, một lần đọc mới có thể được đưa vào Map. Khi lần đọc cũ hoàn thành hoặc thất bại, nó không được phép xóa Promise mới.

#### Bước 5, xử lý thành công/thất bại và cache

```ts
void pending.then((value) => {
  if (this.pending.get(key) !== pending) return;
  release();
  if (this.ttlMs > 0) {
    if (this.cached.size >= this.maxEntries) {
      const oldest = this.cached.keys().next();
      if (!oldest.done) this.cached.delete(oldest.value);
    }
    this.cached.set(key, { value, expiresAt: this.now() + this.ttlMs });
  }
}, release);
return pending;
```

Đây là `.then(onFulfilled, onRejected)`, không phải một chuỗi `.then(...).catch(...)`.

Khi thành công:

1. Kiểm tra Promise còn là Promise hiện hành trong Map không. Nếu đã invalidate hoặc thay bằng lần đọc mới, bỏ việc publish kết quả vào cache.
2. Xóa pending bằng `release()`.
3. Nếu TTL bằng 0, kết thúc; kết quả không được cache.
4. Nếu TTL lớn hơn 0 và cache đã đầy, xóa key được insert sớm nhất trong Map.
5. Ghi value cùng `expiresAt = thời điểm hoàn thành + TTL`.

Khi thất bại, handler thứ hai là `release`: xóa pending nếu còn hiện hành và không cache lỗi. Caller vẫn nhận rejection từ Promise được trả về.

`void` biểu thị Promise sinh bởi việc gắn handler này không được trả về/await tại đây. `run()` trả **Promise đọc ban đầu**, để caller nhận đúng kết quả hoặc lỗi của `read()`.

Chính sách giới hạn cache dựa trên thứ tự insert của Map, gần với FIFO. Cache hit không chuyển entry ra cuối, nên không phải LRU. Giới hạn 10000 không giới hạn truy vấn đang chạy đồng thời.

TTL được tính lúc kết quả hoàn thành, không phải lúc truy vấn bắt đầu. Cache hit không gia hạn TTL. Giá trị object được giữ và trả theo tham chiếu, không có clone để bảo vệ khỏi mutation của caller.

#### `invalidate(key)`

```ts
invalidate(key: string): void {
  this.pending.delete(key);
  this.cached.delete(key);
}
```

Hàm xóa quyền sử dụng lại Promise đang chạy và xóa kết quả cache của key. Nó không hủy truy vấn DB, không reject Promise cũ và không đổi kết quả cho caller đã nhận Promise cũ.

Sau invalidate, caller mới có thể mở lần đọc mới. Caller cũ vẫn chờ lần đọc cũ, nhưng khi lần đọc cũ hoàn thành, kết quả ấy không được publish lại vào cache hoặc xóa pending mới.

#### Ví dụ race condition với role

```text
t0: A gọi run(userId); pending[userId] = P_old
t1: B gọi run(userId); nhận P_old
t2: Hệ thống đổi role, gọi invalidate(userId)
    → P_old vẫn chạy, nhưng không còn ở Map
t3: C gọi run(userId); pending[userId] = P_new
t4: P_old hoàn thành
    → A/B vẫn nhận kết quả cũ
    → kiểm tra tham chiếu thất bại nên không cache kết quả cũ
    → P_new không bị xóa
t5: P_new hoàn thành
    → C nhận kết quả mới
    → cache kết quả mới nếu TTL bật
```

Helper xử lý việc dữ liệu cũ làm ô nhiễm cache/lần đọc mới. Nó không biến các request đã bắt đầu thành một transaction chung với thao tác đổi role.

#### Tích hợp trong `AuthService.validateToken()`

```ts
const credential = await this.credentialIdentityReads.run(
  userPayload._id,
  async () =>
    this.credentialModel
      .findById(userPayload._id)
      .select({ _id: 1, email: 1, role: 1 })
      .lean<Pick<CredentialDocument, '_id' | 'email' | 'role'> | null>(),
);
```

`userPayload._id` làm key; các token khác nhau của cùng user có thể chia sẻ lần đọc credential.

`.select(...)` chỉ lấy ba trường cần cho identity, không lấy password hash. `.lean()` lấy dữ liệu dưới dạng object thuần thay vì Mongoose document có đầy đủ method/change tracking. Generic ở đây mô tả kiểu kết quả cho TypeScript.

Service **verify từng JWT trước** khi gọi helper. Vì thế token hết hạn không được hợp thức hóa bởi cache credential. Cache chứa `_id`, email, role hiện tại; username vẫn lấy riêng từ payload của từng token.

TTL cấu hình bởi `AUTH_IDENTITY_CACHE_TTL_MS`, mặc định 0. `AuthService` chỉ chấp nhận số nguyên 0–5000. Message và README hướng dẫn chỉ bật TTL khi có một Auth instance; constructor không tự phát hiện số replica thực tế.

Trong `changeCredential()`:

```ts
this.credentialIdentityReads.invalidate(userId);
try {
  return await this.credentialModel.db.transaction(...);
} finally {
  this.credentialIdentityReads.invalidate(userId);
}
```

Invalidate trước transaction loại cache/pending đang có. Invalidate trong `finally` loại những lần đọc/cache có thể hình thành khi transaction đang chạy, kể cả transaction thất bại.

`return await` trong `try` khiến `finally` chạy sau khi transaction Promise hoàn thành/reject. Nếu chỉ return Promise mà không await ở đây, thời điểm cleanup có thể khác mục đích hiện tại.

Thao tác đổi role, đổi email và xóa credential đều đi qua `changeCredential()`. Invalidation chỉ tác động helper trong instance đang thực hiện thay đổi; replica khác hoặc cache introspection ở Gateway không được helper này tự xóa.

### 13.4. `utils/in-flight-reads.spec.ts`

Source: [in-flight-reads.spec.ts](../src/common/utils/in-flight-reads.spec.ts).

#### Hàm test hỗ trợ `deferred<T>()`

```ts
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}
```

Hàm trả Promise cùng hai nút điều khiển `resolve` và `reject`. Test có thể giữ truy vấn chưa hoàn thành, mở một caller khác, invalidate, rồi hoàn thành theo đúng thứ tự muốn kiểm tra.

Dấu `!` sau tên biến là definite assignment assertion của TypeScript: người viết xác nhận biến sẽ được gán trước khi dùng. Executor của `new Promise()` chạy ngay để gán hai callback; bản thân kết quả Promise vẫn có thể pending đến khi test gọi resolve/reject.

#### Năm test và điều được kiểm chứng

| Test | Trình tự chính | Assertion quan trọng |
| --- | --- | --- |
| Chỉ chia sẻ lần đọc chồng nhau | A/B cùng key khi pending; resolve lần đầu; gọi lần ba sau hoàn thành | A/B cùng nhận `'old'`, load chạy 1 lần cho nhóm đó; lần sau tải `'fresh'`, tổng 2 lần |
| Không giữ lần đọc thất bại | Lần đầu reject `DB down`, lần sau resolve `recovered` | Caller sau có thể đọc lại, không bị kẹt với Promise lỗi cũ |
| Invalidate không để lần đọc cũ xóa mới | Tạo old, invalidate, tạo fresh; resolve old trước | `run()` tiếp vẫn trả đúng `freshRead`; load tổng 2 lần |
| Cache trong TTL, hết hạn, chặn publish của old | Fake clock, invalidate lúc old pending, đọc fresh, đọc cache, đưa now đến 2000 | Old không làm cache stale; cache fresh được dùng; đúng mốc hết hạn phải đọc lại |
| Giới hạn số entry | TTL 2000, maxEntries 1; đọc one → two → one | Key one đã bị loại khi insert two, nên load tổng 3 lần |

`jest.fn()` theo dõi số lần callback được gọi. `.mockReturnValueOnce()` cho lần đầu trả Promise có điều khiển; `.mockResolvedValue()` cấu hình những lần sau thành công. `await Promise.resolve()` nhường một lượt microtask để callback `.then(read)` được gọi trước khi kiểm tra số lần load.

Test chứng minh các nhánh quan trọng của gộp đọc, cache và race condition. Các case validation constructor, eviction nhiều key, clone object hay topology nhiều instance không được kiểm tra trong file này.

File [auth.introspection.spec.ts](../src/modules/auth/auth.introspection.spec.ts) ở ngoài `common` kiểm tra thêm tích hợp: mỗi token vẫn được verify, truy vấn DB được gộp, username của từng token được giữ riêng, role lấy từ DB và cache/pending được invalidate khi đổi role hoặc xóa tài khoản.

## 14. Các luồng thực tế từ đầu đến cuối

### 14.1. Luồng khởi động

```text
main.ts gọi bootstrap()
  → tạo application với nestLogger
  → Nest xây dựng module/provider graph
      → AppModule nạp ConfigModule và các module nghiệp vụ
      → CoreModule tạo GatewaySignatureService
          → chọn khóa nội bộ, kiểm tra khóa, đọc maxAge
      → AuthModule tạo cấu hình JwtModule
          → createJwtKey(JWT_SECRET)
          → requireJwtSecret() kiểm tra secret
      → AuthService tạo InFlightReads với TTL đã kiểm tra
      → đăng ký middleware/filter/lifecycle provider
  → bật shutdown hooks, đăng ký ValidationPipe
  → listen trên port cấu hình hoặc 4000
  → appLogger ghi service.started
```

Đây là sơ đồ dependency và các bước chính, không khẳng định constructor mọi provider chạy đúng thứ tự dòng trong sơ đồ.

Nếu JWT secret hoặc secret nội bộ không hợp lệ, lỗi xuất hiện trong giai đoạn tạo application. `main.ts` ghi `process.bootstrap.failed`, flush logger và đặt exit code 1. Ứng dụng không tiếp tục phục vụ HTTP với secret sai.

### 14.2. Luồng đăng nhập OTP và cấp token

1. Client gọi route login qua Gateway; route công khai không yêu cầu access token trước khi đăng nhập.
2. Gateway forward `POST /api/auth/login` tới Auth với request ID.
3. `RequestIdMiddleware` nhận/tạo ID, ghi response header và mở logging context.
4. `AuthController.login()` nhận DTO cùng ID, gọi `AuthService.login()`.
5. Service kiểm tra credential/mật khẩu, giới hạn OTP, lưu OTP vào Redis và publish yêu cầu gửi email với request ID.
6. Client gửi OTP vào `POST /api/auth/verify`.
7. Service kiểm tra OTP; khi thành công gọi `issueSessionTokens()`.
8. `JwtService.sign()` dùng khóa đã tạo bởi `createJwtKey()` để cấp access token và refresh token.

Các file `common` tham gia trực tiếp là middleware/context, cấu hình JWT, enum role, logging và filter khi có exception thoát ra. `GatewayIdentityGuard` không chạy ở hai endpoint login/verify vì controller Auth không gắn guard ở đó.

Trong cấu hình hiện tại, access token có payload `{ user, tokenType: 'access' }` và hạn mặc định 7 ngày. Refresh token có `{ sub, jti, tokenType: 'refresh' }`, hạn 30 ngày; service quản lý ID refresh token trong Redis. `jwt-secret.ts` chỉ lo khóa, không quản lý các phiên refresh này.

### 14.3. Luồng GET profile qua Gateway

Các source nối luồng ở Gateway:

- [jwt-auth.guard.ts](../../gateway/src/common/guards/jwt-auth.guard.ts)
- [jwt.strategy.ts](../../gateway/src/common/security/jwt.strategy.ts)
- [auth.service.ts](../../gateway/src/modules/auth/auth.service.ts)
- [internal-request-signature.service.ts](../../gateway/src/common/security/internal-request-signature.service.ts)

```mermaid
sequenceDiagram
    participant C as Client
    participant G as Gateway
    participant A as Auth HTTP
    participant S as AuthService
    participant DB as MongoDB
    C->>G: GET /api/auth/me, Bearer access token
    G->>G: Passport xác minh chữ ký JWT và expiration
    opt Cần introspect khi không có quyết định cache còn hiệu lực
        G->>A: POST /api/auth/introspect, Bearer token, request ID
        A->>A: Middleware chuẩn bị request context
        A->>S: validateToken(token)
        S->>S: Verify JWT, parseGatewayIdentity(decoded.user)
        S->>DB: Đọc credential qua InFlightReads nếu cần
        DB-->>S: _id, email, role hiện tại hoặc null
        S-->>A: valid và identity hiện tại
        A-->>G: Kết quả introspection
    end
    G->>G: JSON identity → Base64 → HMAC với GET và path
    G->>A: GET /api/auth/me, các header identity có chữ ký
    A->>A: Middleware → GatewayIdentityGuard
    A->>A: Xác minh HMAC → parse identity → gán request.user
    A->>S: getMyProfile(x-user-payload)
    S->>S: Parse lại payload header
    S->>DB: findById(user._id)
    DB-->>S: Credential
    S-->>A: _id, email, role
    A-->>G: Profile
    G-->>C: Profile
```

Sơ đồ mô tả nhánh thành công. Bước đọc credential trong introspection có thể dùng Promise đang chạy hoặc cache TTL của Auth thay vì phát truy vấn mới. Bước `getMyProfile()` sau đó vẫn gọi `findById()` riêng, không dùng `credentialIdentityReads`.

Gateway có cache quyết định introspection riêng theo digest của authorization, cấu hình bằng `GATEWAY_AUTH_INTROSPECTION_CACHE_TTL_MS`. Cache này khác cache credential của Auth và không nằm trong thư mục `common` đang được giải thích. Khi Gateway còn quyết định cache hợp lệ, một request có thể không gọi lại introspection.

Vì thế không nên hiểu mỗi protected request chắc chắn đọc DB đúng một lần. Tùy trạng thái cache/gộp request, có thể có bước introspection, bước đọc profile riêng, hoặc tái sử dụng kết quả ở một lớp.

### 14.4. Luồng introspection và dữ liệu identity hiện tại

`AuthController.introspect()` yêu cầu header bắt đầu bằng `'Bearer '`, lấy token rồi gọi `validateToken()`.

```text
Authorization hợp lệ về dạng Bearer
  → verify JWT bằng JwtService
  → nếu tokenType là refresh: trả valid false
  → parseGatewayIdentity(decoded.user)
  → InFlightReads.run(user._id, truy vấn credential)
  → không có credential: valid false
  → có credential: valid true, dựng identity
```

Identity dựng lại có nguồn như sau:

| Trường | Nguồn dữ liệu |
| --- | --- |
| `_id` | Credential DB, chuyển thành chuỗi |
| `email` | Credential DB hoặc kết quả đọc credential được cache |
| `role` | Credential DB/cache, qua `normalizeAppRole()` |
| `username` | Payload JWT của token hiện tại, hoặc chuỗi rỗng |

Role lưu trong JWT cũ không tự quyết định quyền hiện tại nếu introspection đang đọc credential mới. Điều này giúp thay đổi role trong DB được phản ánh khi xác thực, với độ trễ có thể do các cache được bật.

Code hiện tại chỉ từ chối rõ `tokenType === 'refresh'`; không có điều kiện riêng bắt buộc `tokenType === 'access'`. Vì vậy nên mô tả chính xác kiểm tra này, thay vì suy diễn mọi token thiếu `tokenType` đều bị chặn.

Nếu token sai, hết hạn hoặc DB read ném lỗi, `validateToken()` bắt exception và trả `valid: false` với message qua `toError()`. Controller tiếp tục chuyển kết quả false thành `UnauthorizedException`, rồi filter chuẩn hóa response 401.

### 14.5. Luồng admin đổi role

Ví dụ admin A đổi role tài khoản B bằng:

```http
PATCH /api/auth/users/507f1f77bcf86cd799439011/role
Content-Type: application/json

{ "role": "admin" }
```

Luồng quan trọng:

1. Gateway xác thực người gọi A, kiểm tra role admin theo metadata tại Gateway.
2. Gateway tạo identity của **A**, ký payload với method/path đang gọi và request ID.
3. Auth middleware chuẩn bị context.
4. `GatewayIdentityGuard` xác minh chữ ký và parse identity A.
5. `@GatewayRoles('admin')` khiến guard kiểm tra A có role admin.
6. `ValidationPipe` xử lý `UpdateUserRoleDto`, chuẩn hóa/kiểm tra role trong body.
7. Controller lấy ID **B** từ URL và role mới từ body, gọi `updateUserRole(B, role, requestId)`.
8. Service kiểm tra role lại bằng `APP_ROLES`.
9. `changeCredential()` invalidate kết quả đọc identity của B, thực hiện transaction cập nhật credential và enqueue outbox event.
10. `finally` invalidate B lần nữa.
11. Controller trả kết quả thành công; lần introspection mới trên instance này có thể đọc role mới của B.

Người gọi và đối tượng bị thay đổi là hai identity khác nhau. `request.user._id` của guard xác định người gọi A, còn `@Param('id')` xác định tài khoản B cần đổi role.

Invalidation ngăn cache cũ của B tiếp tục được tái sử dụng ở helper này. Những caller đã nhận Promise cũ vẫn có thể nhận dữ liệu cũ, và cache ở process khác không tự bị xóa.

### 14.6. Luồng request lỗi

**Identity đáng tin nhưng thiếu quyền:**

```text
Middleware gán request ID
  → HMAC đúng
  → identity hợp lệ, role = user
  → endpoint yêu cầu admin
  → guard ném ForbiddenException
  → controller/service không được gọi
  → filter gọi handleOriginHttpException()
  → expected 403, body có code/message/requestId
  → response còn có header x-request-id
```

**Lỗi hệ thống không được service xử lý:**

```text
Middleware → guard/pipe thành công → controller → service
  → Error không có HTTP status thoát ra
  → GlobalExceptionFilter
  → helper phân loại unexpected, mặc định 500
  → log auth.http.request.failed có request_id và error.id
  → response INTERNAL_ERROR che message nội bộ
```

Lỗi DB trong `validateToken()` lại đi theo đường khác: service bắt nó, trả `valid: false`, controller ném 401. Filter xử lý theo exception cuối cùng nhận được. Không thể suy ra mọi lỗi DB trong mọi nghiệp vụ đều thành response 500.

### 14.7. Luồng đóng ứng dụng

```text
Ứng dụng đi qua quy trình shutdown của Nest
  → Nest gọi lifecycle hook của provider đã đăng ký
  → LoggerLifecycleService.onApplicationShutdown()
  → flushLogger(appLogger)
```

Request ID của một HTTP request không bắt buộc xuất hiện ở log shutdown, vì shutdown là lifecycle của application. Các dependency như Redis/RabbitMQ có cơ chế đóng riêng ở các module tương ứng; file logger không đảm nhiệm thay chúng.

## 15. Bảng tra cứu và cách đọc tiếp

### 15.1. Tác dụng của từng file

| File trong common | Đầu vào chính | Đầu ra/tác dụng | Nơi nối vào luồng |
| --- | --- | --- | --- |
| `config/jwt-secret.ts` | Secret cấu hình | Chuỗi đã kiểm tra hoặc `KeyObject`; sai thì ném `Error` | Factory cấu hình `JwtModule` |
| `config/jwt-secret.validation.spec.ts` | Các secret test và payload JWT | 3 test cho validation/trim/ký-verify | Jest |
| `decorators/gateway-roles.decorator.ts` | Các role khai báo | Metadata `gatewayRoles` | `AuthController` → guard |
| `enums/app-role.enum.ts` | Định nghĩa role | Enum và danh sách role | DTO, schema, service |
| `interfaces/gateway-identity.interface.ts` | Khai báo kiểu | Hợp đồng identity và request có user | Guard/parser/service khi kiểm tra TypeScript |
| `interfaces/request-context.interface.ts` | Khai báo kiểu | Hợp đồng context/request có request ID | Middleware/filter khi kiểm tra TypeScript |
| `security/gateway-signature.service.ts` | Cấu hình và các giá trị đã ký | Hợp lệ thì không ném; sai thì 401 | Guard |
| `security/gateway-signature.service.spec.ts` | Khóa/context/chữ ký test | 3 test chữ ký và validation khóa | Jest |
| `guards/gateway-identity.guard.ts` | Request và metadata endpoint | Gán identity, cho đi tiếp hoặc ném 401/403 | Các protected route đã gắn guard |
| `middleware/request-id.middleware.ts` | Incoming request ID | Chuẩn hóa ID, response header và logging context | Mọi route qua cấu hình `CoreModule` |
| `logging/logger.ts` | Cấu hình logger/lifecycle | `appLogger`, `nestLogger`, provider flush | Bootstrap, filter, shutdown |
| `filters/global-exception.filter.ts` | Exception HTTP, request context | Response lỗi; log unexpected qua helper | `APP_FILTER` trong `CoreModule` |
| `utils/error.util.ts` | Giá trị unknown | Instance `Error` | Các catch trong service |
| `utils/gateway-identity.util.ts` | Giá trị unknown | Identity mới hoặc null | Guard và service |
| `utils/in-flight-reads.ts` | Key và callback đọc | Promise chia sẻ/cache kết quả tùy TTL | Introspection trong `AuthService` |
| `utils/in-flight-reads.spec.ts` | Deferred Promise/fake clock | 5 test gộp đọc, cache, invalidation | Jest |

### 15.2. Các cấu hình liên quan trực tiếp

| Biến | Nơi sử dụng | Quy tắc hiện tại |
| --- | --- | --- |
| `JWT_SECRET` | Factory JWT; fallback cho HMAC nội bộ | Trim, ít nhất 32 byte, không thuộc danh sách mẫu |
| `AUTH_INTERNAL_SECRET` | Gateway/Auth HMAC | Ưu tiên nếu không rỗng; validation tương tự secret JWT |
| `AUTH_SIGNATURE_MAX_AGE_MS` | `GatewaySignatureService` | Số nguyên an toàn dương; sai/thiếu thì 300000 |
| `AUTH_IDENTITY_CACHE_TTL_MS` | `AuthService` tạo `InFlightReads` | Số nguyên 0–5000; thiếu thì 0, sai thì khởi tạo thất bại |
| `LOG_LEVEL` | Package logger đọc `process.env` | Level hỗ trợ; mặc định `info` |
| `LOG_FORMAT` | Package logger đọc `process.env` | `json`/`pretty`; nếu không hợp lệ thì theo môi trường |

`GATEWAY_AUTH_INTROSPECTION_CACHE_TTL_MS` là cấu hình ở Gateway, không phải TTL của `InFlightReads` trong Auth.

### 15.3. Các điểm dễ nhầm khi đọc code

| Cách hiểu dễ nhầm | Hành vi thực tế |
| --- | --- |
| File ở common sẽ tự chạy toàn cục | Phải xem cách module đăng ký và controller gắn decorator |
| Interface tự kiểm tra JSON | Interface chỉ phục vụ TypeScript; parser kiểm tra runtime |
| `@GatewayRoles` tự chặn request | Nó ghi metadata; guard đọc và thực thi |
| Base64 chứng minh payload đáng tin | Chữ ký HMAC tạo bằng secret mới là kiểm tra xác thực ở luồng này |
| Guard verify JWT client | Guard Auth xác minh các header Gateway; JWT ở luồng khác |
| HMAC ký toàn bộ request | Code hiện tại ký timestamp, ID, payload, method/path |
| Timestamp chống dùng lại request hoàn toàn | Code chỉ kiểm tra cửa sổ thời gian, không lưu request đã sử dụng |
| Role trong token luôn là role quyết định | Introspection lấy role từ credential hiện tại/cache credential |
| `InFlightReads` mặc định cache 10000 kết quả | TTL mặc định 0 nên chỉ gộp pending; 10000 là bound nếu cache bật |
| `invalidate()` hủy MongoDB query | Nó xóa Map; Promise cũ vẫn chạy và vẫn trả kết quả cho caller cũ |
| Cache hit không cần verify JWT | Verify JWT diễn ra trước khi đọc/cache credential |
| Filter ghi log error cho mọi 4xx | Helper hiện tại không ghi exception log ở nhánh expected |
| `toError()` lấy message từ mọi object | Object thường bị đổi thành `Error('Unknown error')` |

### 15.4. Thứ tự đọc source để nắm luồng

Để học phần khởi động, đọc `main.ts` → `app.module.ts` → `core.module.ts` → `auth.module.ts` → `jwt-secret.ts` → `logger.ts`.

Để học một request protected, đọc `request-id.middleware.ts` → `gateway-identity.guard.ts` → `gateway-signature.service.ts` → `gateway-identity.util.ts` → decorator role → `auth.controller.ts` → method service tương ứng → `global-exception.filter.ts` khi có lỗi.

Để học tối ưu introspection, đọc `AuthService.validateToken()` → `InFlightReads.run()` → `invalidate()` → `AuthService.changeCredential()` → các test deferred/race condition.

## 16. Kiểm chứng tài liệu

Tài liệu được đối chiếu với toàn bộ 16 file TypeScript trong `src/common`, các module đăng ký, controller/service Auth, code forward/ký ở Gateway và implementation cục bộ của `@nrapp/observability`.

Đã chạy các test có sẵn bằng lệnh sau từ thư mục `backend/auth`:

```bash
npm test -- --runInBand --runTestsByPath \
  src/common/config/jwt-secret.validation.spec.ts \
  src/common/security/gateway-signature.service.spec.ts \
  src/common/utils/in-flight-reads.spec.ts \
  src/modules/auth/auth.controller.security.spec.ts \
  src/modules/auth/auth.introspection.spec.ts
```

Kết quả: **5 test suite đạt, 26 test đạt**.

Ba suite trong `common` có 11 test. Suite metadata controller có 9 test; suite tích hợp logic introspection có 6 test. Test metadata kiểm tra guard/role đã được gắn vào method; nó không gửi request HTTP thật. Test introspection dùng dependency mock; nó không kết nối MongoDB thật hay chạy transaction trên server thật.

Đây là kiểm chứng bằng source và test tập trung cho nội dung tài liệu, không phải kiểm thử end-to-end toàn hệ thống. Khi source được thay đổi, đặc biệt công thức HMAC, metadata route, response helper hoặc cache, cần cập nhật phần giải thích tương ứng.
