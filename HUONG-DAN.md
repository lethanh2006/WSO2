# Lab WSO2: luồng hoạt động, thuật ngữ và hướng dẫn sử dụng

Tài liệu này đi kèm [README.md](README.md). README ghi ngắn gọn những gì đã quan sát. Tài liệu này giải thích **vì sao** chúng chạy như vậy, đối chiếu từng khái niệm của WSO2 với thứ tương ứng trong nrapp cũ, và hướng dẫn tự chạy lại từng bước.

Mục lục:
1. [Lab này để làm gì](#1-lab-này-để-làm-gì)
2. [Bức tranh tổng thể](#2-bức-tranh-tổng-thể)
3. [Luồng một request, từng bước](#3-luồng-một-request-từng-bước)
4. [Hai JWT khác nhau](#4-hai-jwt-khác-nhau)
5. [So sánh nrapp cũ và WSO2](#5-so-sánh-nrapp-cũ-và-wso2)
6. [Bảng thuật ngữ](#6-bảng-thuật-ngữ)
7. [Cấu hình đã chỉnh](#7-cấu-hình-đã-chỉnh)
8. [Hướng dẫn sử dụng](#8-hướng-dẫn-sử-dụng)
9. [Xem trên giao diện WSO2](#9-xem-trên-giao-diện-wso2)
10. [Xử lý sự cố](#10-xử-lý-sự-cố)
11. [Giới hạn và việc chưa làm](#11-giới-hạn-và-việc-chưa-làm)

---

## 1. Lab này để làm gì

Câu hỏi cần trả lời: **nếu thay `gateway` + `auth` của nrapp bằng WSO2 API Manager thì Todo (một service thật của nrapp) phải đổi những gì?**

Cách trả lời: dựng bản nhỏ nhất. Chỉ Todo + Mongo đứng sau WSO2, không có Auth, User, Mail, Redis, RabbitMQ. Todo được sửa tối thiểu để tin danh tính do WSO2 ký thay vì danh tính do Gateway cũ ký.

Đây là **cấu hình A**: WSO2 tự cấp token (Key Manager nội bộ của WSO2). **Cấu hình B** là đưa `auth` của nrapp làm Key Manager ngoài, WSO2 chỉ xác minh token do `auth` cấp. B đã được làm (7/12/2026) trong **cấu hình C**, cùng với đủ hệ thống và hai web: xem [BAO-CAO-CAU-HINH-C.md](BAO-CAO-CAU-HINH-C.md).

## 2. Bức tranh tổng thể

```text
 Client (curl / web)
        │  Authorization: Bearer <access token>
        ▼
┌─────────────────────────── container apim (WSO2 4.7.0) ───────────────────────────┐
│  Gateway :8243 (HTTPS), :8280 (HTTP)                                               │
│    1. kiểm tra access token (chữ ký, hạn, scope)                                  │
│    2. kiểm tra Application đã subscribe API chưa                                   │
│    3. kiểm tra throttling (giới hạn số lần gọi)                                    │
│    4. tạo JWT mới "Backend JWT" ký bằng khóa riêng của WSO2                        │
│    5. bỏ header Authorization, gắn X-JWT-Assertion, chuyển tiếp xuống backend      │
│                                                                                    │
│  Key Manager (cấp token)  ·  Publisher / DevPortal / Admin Portal (:9443)          │
│  CSDL H2 nhúng (lưu API, Application, subscription, key)                           │
└────────────────────────────────────────────────────────────────────────────────────┘
        │  X-JWT-Assertion: <JWT RS256>
        ▼
┌── container todo :5003 ──────────────────────────────┐        ┌── container mongo ──┐
│ RolesGuard (AUTH_MODE=wso2)                          │        │ database `nrapp`    │
│   → Wso2JwtService: tải JWKS, kiểm chữ ký/iss/exp    │ ─────▶ │ collection tasks    │
│   → gán role, rồi chạy logic Todo như cũ             │        └─────────────────────┘
└──────────────────────────────────────────────────────┘
        ▲
        └── Todo tải khóa công khai (JWKS) từ https://apim:9443/oauth2/jwks
```

Ba container trong [compose.yaml](compose.yaml):

| Container | Vai trò | Cổng ra máy |
| --- | --- | --- |
| `apim` | WSO2 API Manager 4.7.0, gồm Gateway, Key Manager, 3 giao diện web | 9443, 8243, 8280 |
| `todo` | Bản sao Todo của nrapp, đã sửa 3 chỗ | 5003 (chỉ để so sánh gọi thẳng) |
| `mongo` | Mongo đơn lẻ, Todo không dùng transaction nên không cần replica set | không mở |

## 3. Luồng một request, từng bước

Ví dụ: `GET https://localhost:8243/todo/1.0.0/my-tasks` kèm access token.

| Bước | Ai làm | Việc gì | Nếu sai thì |
| --- | --- | --- | --- |
| 1 | Gateway | Khớp URL `/todo/1.0.0` với API `TodoAPI`, rồi khớp phương thức + đường dẫn với 13 resource đã khai báo | 404 (không có resource), 405 (sai phương thức) |
| 2 | Gateway | Có header `Authorization: Bearer ...` không, token còn hạn và đúng chữ ký không | 401 |
| 3 | Gateway | Application chứa token đã **subscribe** `TodoAPI` chưa | 403 |
| 4 | Gateway | Còn trong hạn mức throttling của Application, của API, của subscription không | 429 |
| 5 | Gateway | Tạo Backend JWT (RS256), bỏ `Authorization`, gắn `X-JWT-Assertion`, đổi đường dẫn thành `/api/todo/my-tasks` rồi gọi `http://todo:5003` | 503 hoặc lỗi `303001` nếu backend không nối được |
| 6 | Todo `RolesGuard` | Route có `@Authenticated()` hoặc `@Roles()` thì lấy `x-jwt-assertion`, thiếu thì 401 | 401 |
| 7 | Todo `Wso2JwtService` | Đúng 3 phần, `alg` phải là RS256, chữ ký khớp một khóa trong JWKS, `iss = wso2.org/products/am`, chưa hết `exp` (cho lệch 30 giây) | 401 |
| 8 | Todo `Wso2JwtService` | Lấy `sub` và claim `enduser`; băm `sub` thành ObjectId 24 ký tự hex làm `_id`; `enduser` nằm trong `WSO2_ADMIN_SUBJECTS` thì role `admin`, còn lại `user` | 401 nếu thiếu claim |
| 9 | Todo `RolesGuard` | Route yêu cầu role mà user không đủ thì từ chối | 403 |
| 10 | Todo | Chạy logic cũ (`TaskService`, `TaskReadService`) rồi đọc/ghi Mongo | |

Điểm cần nhớ: bước 2 đến 5 do WSO2 làm, Todo không biết gì về access token. Todo chỉ thấy JWT ở bước 6.

Đường dẫn được ghép như sau: URL backend cấu hình trong API là `http://todo:5003/api/todo`. WSO2 cắt `/todo/1.0.0` khỏi URL client gọi, phần còn lại (`/my-tasks`) được nối vào URL backend.

## 4. Hai JWT khác nhau

Dễ nhầm nhất khi đọc về WSO2. Trong lab có **hai** JWT, phục vụ hai chặng khác nhau.

| | Access token | Backend JWT |
| --- | --- | --- |
| Đi ở chặng nào | Client → Gateway | Gateway → Todo |
| Header chứa nó | `Authorization: Bearer` | `X-JWT-Assertion` |
| Ai tạo | Key Manager của WSO2 khi client xin token | Gateway, mỗi request |
| `iss` | `https://localhost:9443/oauth2/token` | `wso2.org/products/am` |
| Có `aud` | Có (là consumer key của Application) | Không |
| Có `sub` | UUID của người sở hữu Application | UUID của người dùng |
| Có thông tin API, Application | Không | Có: `apicontext`, `applicationname`, `subscriber`, `enduser`... |
| Thời gian sống | Cấu hình khi sinh key (lab: 3600 giây) | Ngắn, tạo lại mỗi request |
| Ai đọc | Chỉ Gateway | Chỉ backend (Todo) |

Hệ quả: backend **không được** tin access token (nó không có), và client **không cần** biết Backend JWT. Todo cũng không gọi WSO2 để hỏi token còn sống không. Nó tin chữ ký trong JWT.

Access token trong lab được sinh bằng `client_credentials`, nên người dùng trong Backend JWT là **chủ Application** (`admin@carbon.super`). Vì vậy mọi lời gọi của lab đều là `admin`, chưa có người dùng thứ hai.

## 5. So sánh nrapp cũ và WSO2

### 5.1. Luồng

| Khía cạnh | nrapp cũ (`gateway` + `auth`) | Lab WSO2 |
| --- | --- | --- |
| Người dùng lấy token ở đâu | `auth` (`/api/auth/login`, OTP, Google) | Token endpoint của WSO2 (`https://localhost:9443/oauth2/token`) |
| Loại token | JWT HS256, ký bằng secret dùng chung | JWT ký bằng khóa riêng của WSO2 |
| Ai kiểm tra token | `gateway`: tự xác minh HS256, rồi gọi `auth` `POST /api/auth/introspect` | Gateway WSO2 tự kiểm tra, không có chặng introspect riêng |
| Danh tính gửi xuống service | 3 header: `x-user-payload` (JSON base64), `x-user-timestamp`, `x-user-signature` | 1 header: `x-jwt-assertion` (JWT) |
| Service xác minh bằng | HMAC-SHA256 với secret dùng chung `<SERVICE>_INTERNAL_SECRET` | Chữ ký RSA, khóa công khai lấy từ JWKS |
| Role | Có trong payload (`admin`, `user`), do `auth` quản lý | **Không có claim role**; lab tự gán theo danh sách `WSO2_ADMIN_SUBJECTS` |
| Hạn của danh tính gửi xuống backend | 5 phút (`TODO_SIGNATURE_MAX_AGE_MS`) và chống lặp (replay) | Hết hạn theo `exp` của JWT, **không chống lặp** |
| Rate limit | Trong bộ nhớ từng bản `gateway` | Throttling policy của WSO2 (cấu hình trên giao diện) |
| Tài liệu API | Swagger `/api-docs` của gateway | Publisher + DevPortal |

### 5.2. Bảo mật: ai tin ai

| | nrapp cũ | Lab WSO2 |
| --- | --- | --- |
| Thứ cần giữ bí mật | Secret HMAC dùng chung giữa gateway và mọi service | Khóa riêng nằm trong WSO2 (keystore), service chỉ có khóa công khai |
| Lộ secret ở một service thì sao | Kẻ tấn công ký giả danh tính cho **mọi** service dùng chung secret | Service chỉ giữ khóa công khai nên không ký giả được |
| Gọi thẳng vào service, bỏ qua gateway | Cần chữ ký hợp lệ, hạn 5 phút, dùng một lần | **Một JWT thật vẫn gọi thẳng vào Todo được cho đến khi hết hạn.** Phải chặn bằng mạng (chỉ WSO2 gọi được Todo), claim `aud`, hoặc IP |
| Đổi khóa | Phải đổi secret ở mọi service cùng lúc | Service tự tải lại JWKS (cache 10 phút, tải lại khi chữ ký không khớp) |

Kết luận ngắn: WSO2 tốt hơn về lộ khóa, nhưng **yếu hơn ở điểm chống dùng lại**. Cái kia có thể bù bằng cấu hình mạng.

### 5.3. Phần việc phải làm lại khi chuyển sang WSO2

| Việc | Mức độ | Ghi chú |
| --- | --- | --- |
| Đổi cách xác minh danh tính trong mỗi service | Nhỏ | Lab chỉ sửa 3 file trong Todo |
| Role | **Lớn** | WSO2 mặc định không có role của nrapp. Cần ánh xạ từ Key Manager ngoài, claim tùy chỉnh, hoặc service tự tra |
| Định danh người dùng | **Lớn** | `sub` là UUID của WSO2, Todo lưu ObjectId của User. Lab băm cho có; hệ thống thật phải tra User nội bộ |
| OTP, đăng nhập Google, đăng ký | Lớn | WSO2 không làm hộ. Cần cấu hình B (giữ `auth` làm Key Manager ngoài), đã làm trong cấu hình C |
| Socket.IO của chat | Chưa khảo sát | Lab không có chat |
| Vận hành | Trung bình | WSO2 nặng (khoảng 1,5 GiB RAM, khởi động khoảng 75 giây) |

## 6. Bảng thuật ngữ

Cột "Tương đương trong nrapp" chỉ gần đúng, để dễ hình dung.

| Thuật ngữ | Nghĩa | Tương đương trong nrapp |
| --- | --- | --- |
| **API Manager (APIM)** | Sản phẩm WSO2 gồm Gateway, Key Manager, Publisher, DevPortal, Admin | `gateway` + `auth` + Swagger gộp lại |
| **Gateway** | Thành phần nhận request của client, kiểm tra rồi chuyển tiếp | `gateway` (cổng 3000) |
| **Key Manager** | Thành phần cấp và xác minh token OAuth2 | `auth` (cấp token, introspect) |
| **Publisher** | Giao diện người làm API dùng để tạo, cấu hình, deploy API | Không có; trước đây viết controller trong `gateway` |
| **Developer Portal (DevPortal)** | Giao diện người dùng API dùng để tạo Application, đăng ký API, lấy key | Không có; trước đây tự đọc Swagger |
| **Admin Portal** | Giao diện quản trị: throttling policy, Gateway environment | Không có |
| **API** | Một dịch vụ backend được công bố qua Gateway: tên, context, version, endpoint, danh sách operation | Một nhóm route proxy trong `gateway` |
| **Context** | Tiền tố URL của API (`/todo`) | Tiền tố như `/api/todo` |
| **Version** | Phiên bản API (`1.0.0`) nằm trong URL | Không có, nrapp chưa chia version |
| **Operation / Resource** | Một cặp phương thức + đường dẫn của API (lab khai báo 13 route của Todo). Route không khai báo thì Gateway chặn | Một route trong controller |
| **OpenAPI (Swagger)** | File mô tả toàn bộ route của một API; import vào Publisher thì mỗi route thành một resource | Swagger `/api-docs` của `gateway` cũ |
| **Production endpoint / Sandbox endpoint** | Địa chỉ backend thật / backend thử, tương ứng 2 loại key | `*_SERVICE_URL` trong `.env` |
| **Revision** | Bản chụp cấu hình API để deploy; sửa API xong phải tạo revision mới rồi deploy | Không có (deploy là build lại image) |
| **Lifecycle** | Trạng thái API: CREATED, PUBLISHED, DEPRECATED, RETIRED | Không có |
| **Gateway environment `Default`** | Nơi API được deploy; ở đây là Gateway hybrid xử lý cả production và sandbox | Không có |
| **Application** | Đại diện cho một ứng dụng client (ở lab là `TodoLabApp`). Token và throttling gắn vào Application, không gắn vào người | Không có trực tiếp; gần với "client" của gateway |
| **Subscription** | Việc đăng ký một Application vào một API. Chưa subscribe thì gọi bị 403 | Không có |
| **Consumer key / consumer secret** | Cặp định danh OAuth2 của Application (giống client id / client secret) | Không có |
| **Access token** | Token client mang theo khi gọi Gateway | JWT do `auth` cấp |
| **Grant type** | Cách xin token: `client_credentials` (ứng dụng tự xin), `password` (dùng tên + mật khẩu), `refresh_token` (đổi token mới) | `login`, `refresh` của `auth` |
| **Scope** | Phạm vi quyền của token (lab: `default`; script quản trị xin `apim:api_create`...) | Không có; nrapp dùng role |
| **DCR (Dynamic Client Registration)** | REST để đăng ký OAuth client bằng lập trình; script dùng nó ở bước 1 để có quyền gọi REST API của APIM | Không có |
| **Backend JWT** | JWT mà Gateway tạo gửi cho backend, chứa danh tính + thông tin API/Application | `x-user-payload` + chữ ký HMAC |
| **`X-JWT-Assertion`** | Tên header chứa Backend JWT (cấu hình trong `[apim.jwt]`) | `x-user-payload`, `x-user-signature` |
| **JWKS** | Danh sách khóa công khai ở `https://apim:9443/oauth2/jwks`, dùng để xác minh chữ ký | Không có; nrapp dùng secret dùng chung |
| **`kid`** | Định danh khóa. Ở WSO2 4.x, `kid` trong JWT khác định dạng `kid` trong JWKS nên Todo thử từng khóa | Không có |
| **Throttling policy** | Quy tắc giới hạn số lần gọi trong một khoảng thời gian. Có cấp Application, Subscription, API/operation. Vượt quá thì 429 | Rate limit trong bộ nhớ của `gateway` |
| **`Unlimited`** | Policy không giới hạn; lab đang đặt mọi nơi là `Unlimited` | Không có |
| **Carbon / `carbon.super`** | Tên "tenant" mặc định của WSO2. `admin@carbon.super` là tên đầy đủ của người dùng `admin` | Không có |
| **`enduser`** | Claim tên người dùng cuối trong Backend JWT; Todo dùng nó để quyết định role | `username` trong payload |
| **H2** | CSDL nhúng của WSO2, dữ liệu lưu ở volume `apim-db` | PostgreSQL của `auth` |
| **SUSPENDED / lỗi `303001`** | Gateway đánh dấu backend tạm thời không dùng được sau khi gọi lỗi, rồi tự thử lại sau một lúc | Không có |

## 7. Cấu hình đã chỉnh

### 7.1. WSO2: [apim/deployment.toml](apim/deployment.toml)

Giống [apim/deployment.default.toml](apim/deployment.default.toml) (bản mặc định của image), chỉ thêm đúng khối này:

```toml
[apim.jwt]
enable = true                       # bật Backend JWT
header = "X-JWT-Assertion"          # tên header gửi xuống backend
signing_algorithm = "SHA256withRSA" # RS256
enable_user_claims = true
```

Không có khối này thì Gateway chỉ chuyển tiếp request, backend không nhận danh tính nào.

### 7.1b. Route của API: import OpenAPI của Gateway cũ

API `TodoAPI` **không** dùng một resource `/*` chung. 13 route được nạp từ [apim/todo-openapi.json](apim/todo-openapi.json), và file này lấy từ OpenAPI mà **Gateway cũ đã có sẵn** (`http://localhost:3000/api-docs-json`), nên không phải thêm Swagger vào từng service. Quy trình:

```bash
# 1. chạy Gateway cũ (hoặc lấy OpenAPI từ môi trường đang chạy), tải /api-docs-json về một file
# 2. lọc route /api/todo, cắt tiền tố, thêm x-auth-type / x-throttling-tier
scripts/make-todo-openapi.py gateway-openapi.json apim/todo-openapi.json
# 3. publish-todo-api.sh import file này (tạo mới) hoặc PUT lại swagger (cập nhật), rồi tạo revision và deploy
```

Tiền tố `/api/todo` bị cắt vì URL backend của API trong WSO2 đã là `http://todo:5003/api/todo`.

Kết quả đã thử (token hợp lệ): `GET my-tasks`, `overdue`, `upcoming-deadline`, `GET /`, `GET /{id}` đi xuống Todo; `DELETE x/y/z` và `GET khong/ton/tai` bị Gateway trả **404** `No matching resource`; `PUT my-tasks` bị **405**. (Với `/*` thì Gateway không có gì để so khớp nên cho mọi đường dẫn đi xuống Todo; mình không chạy lại phép thử đó trước khi đổi.)

Hệ quả khác: DevPortal liệt kê từng route và dùng được Try Out; đặt được throttling và scope riêng từng route trong Publisher. Phân quyền theo role vẫn do `RolesGuard` của Todo làm. **Không tự đồng bộ**: thêm route mới trong code thì phải tạo lại OpenAPI, chạy lại script (tạo revision mới).

### 7.2. Todo: 3 chỗ sửa (so với `../backend/todo`)

| File | Sửa gì |
| --- | --- |
| [todo/src/common/security/wso2-jwt.service.ts](todo/src/common/security/wso2-jwt.service.ts) (mới) | Xác minh `X-JWT-Assertion` bằng JWKS, gán role, băm `sub` thành ObjectId |
| [todo/src/common/guards/roles.guard.ts](todo/src/common/guards/roles.guard.ts) | `AUTH_MODE=wso2` thì dùng service trên, ngược lại chạy HMAC như bản gốc |
| `todo/src/core/core.module.ts` | Đăng ký service mới |

Biến môi trường của Todo trong lab (từ [compose.yaml](compose.yaml)):

| Biến | Giá trị | Ý nghĩa |
| --- | --- | --- |
| `AUTH_MODE` | `wso2` | Bật chế độ tin JWT của WSO2 |
| `WSO2_JWKS_URL` | `https://apim:9443/oauth2/jwks` | Nơi tải khóa công khai |
| `WSO2_ADMIN_SUBJECTS` | mặc định `admin@carbon.super` | Danh sách `enduser` được coi là `admin`, cách nhau bằng dấu phẩy |
| `NODE_TLS_REJECT_UNAUTHORIZED` | `0` | Chỉ vì chứng chỉ của APIM tự ký. Không dùng ngoài lab |
| `TODO_INTERNAL_SECRET`, `USER_INTERNAL_SECRET` | giá trị giả | Todo bắt buộc có khi khởi động, nhưng chế độ `wso2` không dùng |

## 8. Hướng dẫn sử dụng

Mọi lệnh chạy từ `/mnt/data/webnrapp/wso2-lab`. Đăng nhập giao diện: `admin` / `admin`.

### 8.1. Chạy lần đầu

```bash
docker compose up -d              # APIM mất khoảng 75 giây mới sẵn sàng
docker compose ps                 # chờ apim hiện (healthy)
./scripts/publish-todo-api.sh     # tạo API, Application, subscription, key, token; in 9 bước
./scripts/smoke-test.sh           # 8 phép thử
```

Script ghi token vào `.state/access_token`. Thư mục `.state` đã nằm trong `.gitignore`.

### 8.2. Gọi API bằng tay

```bash
T=$(cat .state/access_token)
GW=https://localhost:8243/todo/1.0.0

# Danh sách task của tôi
curl -k "$GW/my-tasks" -H "Authorization: Bearer $T"

# Tạo task (cần role admin, hiện user duy nhất là admin nên qua được)
curl -k -X POST "$GW/" -H "Authorization: Bearer $T" \
  -H 'Content-Type: application/json' \
  -d '{"title":"Học WSO2","priority":"high"}'

# Tất cả task (cần admin)
curl -k "$GW/?limit=5" -H "Authorization: Bearer $T"
```

`-k` bỏ qua cảnh báo chứng chỉ tự ký.

### 8.3. Đọc 8 phép thử của `smoke-test.sh`

| # | Phép thử | Kết quả mong đợi | Chứng minh điều gì |
| --- | --- | --- | --- |
| 1 | Gọi thẳng Todo, không header | 401 | Todo không tự do cho qua |
| 2 | Gọi thẳng Todo, giả `x-user-payload` kiểu Gateway cũ | 401 | Cách giả của chế độ cũ không còn tác dụng |
| 3 | Gọi thẳng Todo, `x-jwt-assertion: aaa.bbb.ccc` | 401 | JWT rác bị từ chối |
| 4 | Qua Gateway, không token | 401 | Gateway chặn |
| 5 | Qua Gateway, token sai | 401 | Gateway chặn |
| 6 | Qua Gateway, token đúng, `GET my-tasks` | 200 | Luồng đầy đủ chạy |
| 7 | Qua Gateway, `POST` tạo task | 201 | Role admin được gán đúng |
| 8 | Qua Gateway, `GET` tất cả task | 200 | Role admin được gán đúng |

### 8.4. Tự xem Backend JWT mà Todo nhận

Bật log chi tiết rồi gọi một request. Cách nhanh nhất: xem log của `todo` (`LOG_LEVEL=debug`):

```bash
docker compose logs -f todo
```

Muốn xem chính JWT, lấy nó từ một request đã tới Todo (ví dụ in tạm `x-jwt-assertion` ra log) rồi giải mã phần giữa:

```bash
python3 - "$JWT" <<'PY'
import sys, json, base64
p = sys.argv[1].split('.')[1]
print(json.dumps(json.loads(base64.urlsafe_b64decode(p + '=' * (-len(p) % 4))), indent=2))
PY
```

### 8.5. Thử bảo mật bằng tay

```bash
# JWKS công khai (khóa Todo dùng để xác minh)
curl -k https://localhost:9443/oauth2/jwks

# Sửa payload của một JWT rồi gửi thẳng vào Todo: phải 401 (chữ ký không khớp)
curl -i http://localhost:5003/api/todo/my-tasks -H "x-jwt-assertion: <header>.<payload đã sửa>.<chữ ký cũ>"
```

### 8.6. Dừng và dọn

```bash
docker compose down        # dừng, giữ dữ liệu (API, Application, task)
docker compose down -v     # xóa cả dữ liệu: lần sau phải chạy lại publish-todo-api.sh
docker compose up -d --build todo   # sau khi sửa code Todo
```

## 9. Xem trên giao diện WSO2

Mở bằng trình duyệt, chấp nhận cảnh báo chứng chỉ, đăng nhập `admin` / `admin`.

| Giao diện | Địa chỉ | Việc nên xem |
| --- | --- | --- |
| Publisher | https://localhost:9443/publisher | API `TodoAPI`: tab Runtime (endpoint), Resources (operation, throttling từng route), Deployments (revision đã deploy), Lifecycle |
| Developer Portal | https://localhost:9443/devportal | Application `TodoLabApp`: Production Keys (consumer key, thời hạn token), Subscriptions, nút **Generate Access Token** |
| Admin Portal | https://localhost:9443/admin | Rate Limiting Policies (Application/Subscription/API), Gateway Environments |

### Thử throttling (429), chưa được kiểm chứng trong lab

1. Admin Portal, Rate Limiting Policies, Application Policies, tạo policy mới (ví dụ 2 request mỗi phút).
2. DevPortal, mở `TodoLabApp`, đổi Shared Quota sang policy vừa tạo, lưu.
3. Gọi liên tiếp `GET $GW/my-tasks`. Từ lần thứ 3 trong phút đó phải nhận **429**. Chờ hết phút thì gọi lại được.
4. So với nrapp cũ: ở đó giới hạn nằm trong code `gateway`, đổi phải sửa code và deploy lại.

### Thử đường 403 theo role (chưa kiểm chứng)

Cần người dùng thứ hai không nằm trong `WSO2_ADMIN_SUBJECTS`: tạo user trong Carbon console (`https://localhost:9443/carbon`), tạo Application và token cho user đó, rồi `POST $GW/` kỳ vọng 403.

## 10. Xử lý sự cố

| Triệu chứng | Nguyên nhân thường gặp | Cách xử lý |
| --- | --- | --- |
| `curl: (7)` hoặc `(35)` ở cổng 8243, 9443 | APIM chưa khởi động xong (mất khoảng 75 giây) | `docker compose ps`, chờ `(healthy)` |
| 401 từ Gateway, thân JSON có `Invalid Credentials` | Access token hết hạn (lab đặt 3600 giây) hoặc sai | Lấy token mới (xem dưới) |
| 403 từ Gateway | Application chưa subscribe `TodoAPI` | DevPortal, Subscriptions; hoặc API chưa ở trạng thái PUBLISHED |
| 404 từ Gateway | Sai context hoặc version | URL phải là `/todo/1.0.0/...` |
| 429 | Vượt throttling | Chờ hoặc nới policy |
| 503, lỗi `303001`, endpoint `SUSPENDED` | Todo chưa lên hoặc vừa chết | `docker compose ps`; chờ WSO2 tự thử lại (khoảng 30 giây đến vài phút) hoặc deploy lại revision |
| Todo trả 503 `Không lấy được JWKS từ WSO2` | Todo khởi động khi APIM chưa xong, hoặc không nối được `apim:9443` | Chờ APIM healthy rồi gọi lại (Todo tải JWKS khi cần) |
| Todo trả 401 `Chữ ký JWT không hợp lệ` | Khóa ký đã đổi, cache JWKS cũ | Gọi lại một lần nữa, Todo tự tải lại JWKS khi chữ ký không khớp |
| Todo trả 403 khi tạo task | `enduser` không nằm trong `WSO2_ADMIN_SUBJECTS` | Thêm vào biến đó trong `compose.yaml` rồi `docker compose up -d todo` |
| Todo trả 500 liên quan ObjectId | Dùng `sub` thô làm `_id` | Lab đã băm qua `toInternalUserId`; kiểm tra bạn chưa sửa hàm này |
| Publish báo đầy revision | WSO2 chỉ giữ tối đa 5 revision mỗi API; mỗi lần chạy `publish-todo-api.sh` thêm một | Publisher, tab Deployments/Revisions, xóa revision cũ |
| Cổng 5003 hoặc 9443 bị chiếm | Đang chạy BE nrapp (`npm run dev`) hoặc dịch vụ khác | Tắt bên kia, hoặc đổi cổng trong `compose.yaml` |
| VS Code gạch đỏ trong `todo/src` | Thiếu `node_modules` cục bộ | `npm ci` trong `todo/` rồi **TypeScript: Restart TS Server** |

### Lấy access token mới

Access token trong `.state/access_token` hết hạn sau 3600 giây kể từ lúc tạo. Cách nhanh nhất: chạy lại `./scripts/publish-todo-api.sh`. Script giữ consumer key, tạo thêm một consumer secret (hạn 1 ngày) rồi xin token mới. Cách bằng tay: DevPortal, `TodoLabApp`, Production Keys, bấm **Generate Access Token**, chép token vào `.state/access_token`.

Muốn tự xin token bằng curl thì cần consumer secret **thật**:

```bash
curl -k -u "<consumerKey>:<consumerSecret>" -d grant_type=client_credentials \
  https://localhost:9443/oauth2/token
```

**WSO2 4.7.0 chỉ cho xem secret một lần, lúc tạo.** Bản này bật sẵn chế độ nhiều secret cho một client (`oauth.multiple_client_secrets.enable = true`). Sau lúc tạo, DevPortal và REST `GET .../oauth-keys` chỉ trả bản che (kiểu `NcP*************`); dùng bản che thì nhận `invalid_client`. Muốn có secret dùng được thì tạo secret mới (REST `POST .../oauth-keys/{keyMappingId}/generate-secret`) và chép ngay. Đường cũ `regenerate-secret` bị Key Manager từ chối (400). Script trước ngày 7/12/2026 dùng đúng hai chỗ hỏng này nên chạy lần hai là lỗi; nay đã sửa.

## 11. Giới hạn và việc chưa làm

- Chỉ có một người dùng (`admin`), nên đường **403 theo role chưa kiểm chứng**.
- **Throttling (429) và token hết hạn chưa thử.**
- Image là `wso2/wso2am:4.7.0` công khai với cấu hình mặc định cộng `[apim.jwt]`, **không phải image/`deployment.toml` thật của công ty**. Cần đối chiếu trước khi kết luận cho môi trường thật.
- `apim/todo-openapi.json` là bản chụp từ Gateway cũ ở thời điểm hiện tại; Gateway đổi route thì phải tạo lại.
- Cổng 5003 đang mở ra máy để so sánh gọi thẳng. Trong triển khai thật phải đóng, chỉ cho WSO2 gọi tới Todo.
- Backend JWT không có `aud` và không chống lặp, nên bù bằng mạng hoặc cấu hình thêm (xem mục 5.2).
- Định danh người dùng: băm `sub` thành ObjectId chỉ để lab chạy. Hệ thống thật phải tra User nội bộ.
- Phần Todo đã sửa là **bản sao** trong lab. (Cập nhật 7/12: bộ test Jest của Todo, Auth, User đã chạy trên bản sao, đều đạt.)
- Cấu hình B (đưa `auth` làm Key Manager ngoài, cần đổi Auth sang RS256 và có JWKS): đã làm trong cấu hình C, xem [BAO-CAO-CAU-HINH-C.md](BAO-CAO-CAU-HINH-C.md).
