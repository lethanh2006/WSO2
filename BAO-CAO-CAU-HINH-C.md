# Báo cáo cấu hình C: nrapp chạy sau WSO2 API Manager, đủ luồng "đăng nhập → giao việc → theo dõi"

Ngày 7/12/2026. Mọi lệnh và kết quả trong báo cáo đã chạy thật trên máy này (Docker Compose 5.5.1, WSO2 API Manager 4.7.0). Ảnh chụp ở [bao-cao/anh/](bao-cao/anh/).

## Tóm tắt

- **Luồng nghiệp vụ chạy được từ đầu đến cuối trên hai web:** admin đăng nhập bằng OTP, tạo việc giao cho nhân viên; nhân viên đăng nhập, thấy việc, bấm "Bắt đầu" rồi "Hoàn thành"; admin thấy trạng thái đổi từ "Cần làm" sang "Đang thực hiện" (50%) rồi "Hoàn tất" (100%). Mọi request của web đều đi qua WSO2.
- **Kiểm thử tự động [scripts/test-luong-c.sh](scripts/test-luong-c.sh): 42/42 phép thử đạt**, gồm cả các phép thử "phải bị chặn" (không token, sai vai trò, token bị sửa, gọi vòng qua WSO2).
- **Lần trước test web bị lỗi** vì lab chỉ có Todo đứng sau WSO2: không có Auth (đăng nhập), User (hồ sơ, danh bạ), Mail (gửi OTP). Lần này dựng đủ cả chuỗi.
- **Bật cả lab bằng một lệnh:** `scripts/lab-up.sh` (mục 4).
- **Ba điều cần biết trước khi dùng thật:** (1) đổi vai trò hay xoá tài khoản chỉ có hiệu lực sau tối đa 15 phút, vì WSO2 không hỏi lại Auth ở mỗi request như Gateway cũ; (2) các trang Lịch làm việc, Căn tin, Trò chuyện chưa có dịch vụ phía sau nên báo "Một phần dữ liệu chưa tải được"; (3) WSO2 4.7.0 trả mã 500 thay vì 401 với vài kiểu token hỏng (vẫn chặn đúng). Chi tiết ở mục 9.
- **Mã nguồn đã commit** trên nhánh `cau-hinh-c` (mục 12).

**Thử ngay** (chi tiết ở mục 4 và mục 5):

```bash
cd /mnt/data/webnrapp/wso2-lab
scripts/lab-up.sh          # bật cả lab chạy nền (khoảng 3 phút khi image đã có sẵn)
scripts/test-luong-c.sh    # 42 phép thử bằng curl
```

Rồi mở cổng quản trị http://localhost:3003 (`admin@nrapp.local` / `Admin@123`) và cổng nhân viên http://localhost:3002 (`nhanvien@nrapp.local` / `User@123`). Mã OTP lấy ở Mailpit http://localhost:8025.

Mục lục:
1. [Vấn đề: vì sao lần trước test web bị lỗi](#1-vấn-đề-vì-sao-lần-trước-test-web-bị-lỗi)
2. [Khái niệm: WSO2 đứng thay Gateway cũ như thế nào](#2-khái-niệm-wso2-đứng-thay-gateway-cũ-như-thế-nào)
3. [Đã thay đổi gì và vì sao](#3-đã-thay-đổi-gì-và-vì-sao)
4. [Chạy nền trên localhost](#4-chạy-nền-trên-localhost)
5. [Test bằng tay trên trình duyệt](#5-test-bằng-tay-trên-trình-duyệt)
6. [Test tự động bằng curl](#6-test-tự-động-bằng-curl)
7. [Xem bên trong WSO2](#7-xem-bên-trong-wso2)
8. [Sự cố gặp khi làm và cách đã sửa](#8-sự-cố-gặp-khi-làm-và-cách-đã-sửa)
9. [Giới hạn và rủi ro còn lại](#9-giới-hạn-và-rủi-ro-còn-lại)
10. [Tự kiểm tra](#10-tự-kiểm-tra)
11. [Đọc tài liệu chính thức](#11-đọc-tài-liệu-chính-thức)
12. [Các commit](#12-các-commit)

---

## 1. Vấn đề: vì sao lần trước test web bị lỗi

Lab trước đây là **cấu hình A** ([HUONG-DAN.md](HUONG-DAN.md)): chỉ có 3 container `apim`, `mongo`, `todo`. WSO2 tự cấp token cho một ứng dụng thử, và chỉ có API Todo.

Hai web của nrapp không dùng được với lab đó, vì ngay bước đầu tiên chúng đã cần những thứ lab không có:

| Web cần | Do service nào làm | Cấu hình A có không |
| --- | --- | --- |
| `POST /api/auth/login` rồi `POST /api/auth/verify` (mật khẩu, rồi mã OTP 6 số) | Auth | Không. Gọi vào thì WSO2 trả 404 |
| Gửi email chứa OTP | Auth đẩy việc vào RabbitMQ, Mail gửi qua SMTP | Không |
| Token do **Auth** cấp, trong token có `_id`, `role` của người dùng nrapp | Auth | Không. Token của WSO2 không có vai trò nrapp |
| Hồ sơ, danh bạ để chọn người phụ trách (`/api/user/...`) | User | Không |
| Tên người phụ trách trong danh sách việc | Todo hỏi User | Không có User để hỏi |

Nên muốn test "đăng nhập xong giao việc", phải dựng **đủ chuỗi**: Auth, User, Mail cùng các CSDL và hàng đợi của chúng, và WSO2 phải tin token do Auth cấp. Trong [HUONG-DAN.md](HUONG-DAN.md), việc "WSO2 tin token do Auth cấp" được gọi là **cấu hình B** (Auth làm Key Manager ngoài). **Cấu hình C** = cơ chế của B + chạy đủ cả hệ thống và hai web để test luồng thật.

---

## 2. Khái niệm: WSO2 đứng thay Gateway cũ như thế nào

### 2.1 Bức tranh

```text
 Trình duyệt
   │  http://localhost:3002 (cổng nhân viên)        http://localhost:3003 (cổng quản trị)
   ▼
 user-web / admin-web   Next.js: trang web + "BFF" phía server. Token nằm trong cookie HttpOnly,
   │                    JavaScript trong trình duyệt không đọc được.
   │  Authorization: Bearer <access token do Auth ký RS256>
   ▼
 WSO2 API Manager, Gateway :8280
   │  ① Token do ai ký? claim iss = nrapp-auth  → dùng Key Manager "NrappAuth"
   │  ② Chữ ký đúng không? kiểm bằng khoá công khai lấy từ JWKS của Auth (http://auth:4000/api/auth/jwks)
   │  ③ Thuộc ứng dụng nào? claim azp = nrapp-web → Application "NrappWebApp"; đã subscribe API này chưa?
   │  ④ Route có trong danh sách khai báo không? (route lạ: 404)
   │  ⑤ Ký một JWT MỚI (X-JWT-Assertion), chép claim user/role từ token sang, gửi xuống backend
   ▼
 auth :4000         user :5000          todo :5003      ← mỗi service tự kiểm X-JWT-Assertion bằng JWKS của WSO2
 Postgres + Redis   Mongo               Mongo; gọi thẳng User (chữ ký HMAC nội bộ) để lấy tên người phụ trách
     └────────── RabbitMQ ──────────┘   hàng đợi send-otp (Auth → Mail → Mailpit), user-profile-sync (Auth → User)
```

### 2.2 So với Gateway cũ

| Việc | Gateway cũ của nrapp | Cấu hình C (WSO2) |
| --- | --- | --- |
| Ai cấp token | Auth | Vẫn là Auth (WSO2 không cấp) |
| Kiểm token | Gọi Auth `/api/auth/introspect` ở **mỗi** request | Tự kiểm chữ ký bằng JWKS, **không** hỏi Auth |
| Đổi vai trò, xoá tài khoản | Có hiệu lực ngay ở request sau | Có hiệu lực khi token hết hạn (đặt 15 phút, mục 3.6) |
| Danh tính gửi xuống backend | Header `x-user-payload` + chữ ký HMAC `x-user-signature` | Header `X-JWT-Assertion`: JWT RS256 do WSO2 ký |
| Route nào được đi qua | Do code NestJS của gateway quyết định | Do danh sách resource khai báo trong WSO2 (nạp từ OpenAPI) |
| Đổi đường dẫn khi chuyển tiếp | Có (2 route của User) | Không (muốn thì phải viết mediation policy) |
| Subscription, giới hạn tốc độ, cổng cho lập trình viên | Không có | Có sẵn |

### 2.3 Các khái niệm mới

Đọc theo thứ tự, mỗi khái niệm dựa vào cái trước.

**JWT và chữ ký.** JWT là chuỗi `header.payload.chữ-ký`. Hai phần đầu chỉ là JSON mã hoá base64url, **ai cũng đọc được**, không bí mật. Thứ làm nên giá trị của JWT là chữ ký: sửa một chữ trong payload là chữ ký không còn khớp. Phép thử "token bị sửa `role=admin`" ở mục 6 cho thấy WSO2 trả 401 ngay.

**HS256 và RS256.** Đây là hai cách ký:
- HS256 dùng **một** khoá bí mật để vừa ký vừa kiểm. Ai kiểm được thì cũng ký được. Muốn WSO2 kiểm token HS256 của Auth thì phải đưa khoá bí mật cho WSO2, tức là WSO2 (và ai đọc được cấu hình của nó) cũng làm giả được token.
- RS256 dùng **cặp** khoá: khoá riêng để ký (chỉ Auth giữ), khoá công khai để kiểm (phát cho ai cũng được).

Auth của nrapp vốn ký HS256, nên việc đầu tiên là chuyển access token sang RS256.

**JWKS** (JSON Web Key Set, RFC 7517). Một URL trả về danh sách khoá công khai dạng JSON. Ở lab này: `GET http://auth:4000/api/auth/jwks`. Mỗi khoá có `kid` (key id); header của JWT cũng ghi `kid`, nên bên kiểm biết dùng khoá nào. Khi đổi khoá, chỉ cần thêm khoá mới vào JWKS.

**Key Manager.** Trong WSO2, Key Manager là "nơi cấp và kiểm token". WSO2 có sẵn một cái (Resident Key Manager, dùng ở cấu hình A). Cấu hình C khai báo thêm Key Manager **ngoài** tên `NrappAuth` với: issuer `nrapp-auth` (WSO2 nhìn claim `iss` để chọn Key Manager), địa chỉ JWKS của Auth, cách kiểm "Self validate JWT" (tự kiểm chữ ký, không gọi đi đâu), và "Out of Band Provisioning" (client đã có sẵn bên ngoài, WSO2 không tự tạo).

**Application, consumer key, claim `azp`.** WSO2 quản lý quyền gọi API theo **Application** (ứng dụng client) và **subscription** (Application nào được gọi API nào, với gói giới hạn nào). Khi nhận token, WSO2 phải biết token thuộc Application nào: nó đọc claim `azp` (authorized party) trong token, được `nrapp-web`, rồi tìm Application có consumer key `nrapp-web`. Vì vậy trên DevPortal, Application `NrappWebApp` được gắn sẵn consumer key `nrapp-web` của Key Manager `NrappAuth` ("Provide Existing OAuth Keys"), và Auth ghi `azp: "nrapp-web"` vào mọi access token.

**Backend JWT (`X-JWT-Assertion`).** WSO2 không chuyển `Authorization` xuống backend. Thay vào đó nó ký một JWT mới bằng khoá của WSO2, chép các claim riêng (`user`, `role`, `email`...) từ access token sang, rồi gửi trong header `X-JWT-Assertion`. Backend kiểm JWT này bằng JWKS của WSO2 (`https://apim:9443/oauth2/jwks`). Claim thật mà Todo nhận được in ở cuối mục 6.

**Phiên bản mặc định.** API trên WSO2 có phiên bản (`1.0.0`). Đánh dấu "default version" thì gọi được `/api/todo/my-tasks` thay vì `/api/todo/1.0.0/my-tasks`, nên web giữ nguyên URL như khi dùng Gateway cũ.

**Revision.** Sửa API trên Publisher chưa ảnh hưởng gì tới Gateway. Phải tạo **revision** (ảnh chụp cấu hình API) rồi **deploy** revision đó lên Gateway. Deploy là **bất đồng bộ**: Publisher báo xong nhưng Gateway cần thêm vài giây mới nạp xong (mục 8 có một lỗi vì chuyện này). Mỗi API giữ tối đa 5 revision.

---

## 3. Đã thay đổi gì và vì sao

### 3.1 Auth ký access token RS256 và có JWKS

- [auth/src/modules/auth/access-token.service.ts](auth/src/modules/auth/access-token.service.ts) (mới): ký access token RS256 bằng khoá riêng đọc từ file `AUTH_JWT_PRIVATE_KEY_FILE`. Token có thêm `iss: nrapp-auth`, `aud` và `azp: nrapp-web`, `sub` = id người dùng, `jti`, `scope`. Vẫn giữ claim `user` như cũ để web đọc được.
- `GET /api/auth/jwks` trả khoá công khai. Route này **không** publish trên WSO2: chỉ WSO2 gọi nó trong mạng Compose.
- Refresh token vẫn ký HS256 bằng `JWT_SECRET` như cũ, vì chỉ Auth đọc nó.
- Khoá RSA do container `auth-keygen` sinh **một lần** vào volume `auth-keys` (kiểu initContainer của Kubernetes), không nằm trong image và không nằm trong git.
- Không đặt `AUTH_JWT_PRIVATE_KEY_FILE` thì Auth chạy y như bản gốc (HS256).

### 3.2 Ba service tin `X-JWT-Assertion` do WSO2 ký

- [wso2-jwt.service.ts](todo/src/common/security/wso2-jwt.service.ts) (giống nhau ở `auth/`, `user/`, `todo/`): kiểm chữ ký bằng JWKS của WSO2, kiểm `iss` và hạn dùng, rồi lấy danh tính từ claim `user`/`sub`/`role` mà WSO2 chép từ access token.
- `RolesGuard` khi `AUTH_MODE=wso2`:
  - **Xoá header `x-user-payload` do client gửi.** WSO2 chuyển tiếp nguyên các header của client xuống backend, nên nếu không xoá, ai cũng gửi được `x-user-payload: {"role":"admin"}` giả. Phép thử "header x-user-payload giả role=admin" ở mục 6 nhận 403 nhờ bước này.
  - Kiểm `X-JWT-Assertion`, rồi **ghi lại** `x-user-payload` bằng danh tính vừa xác minh, vì controller cũ của nrapp đọc danh tính từ header đó (nhờ vậy không phải sửa controller).
- User vẫn nhận chữ ký HMAC cho lời gọi nội bộ Todo → User (`directory-batch`): lời gọi này đi thẳng trong mạng Compose, không qua WSO2.

### 3.3 Sửa lỗi admin không thấy tên người phụ trách

Ảnh chụp đầu tiên của trang "Điều phối công việc" hiện "Người dùng / Chưa có dữ liệu" ở cột người phụ trách. Nguyên nhân: để lấy tên, Todo gọi User và ký HMAC bằng header `x-user-payload` của request; dưới WSO2 header đó không còn. Sửa trong guard của Todo (ghi lại header sau khi xác minh, như 3.2). Ảnh [08](bao-cao/anh/08-admin-da-giao-viec.png) là sau khi sửa.

### 3.4 Cấu hình WSO2

Làm bằng [scripts/setup-wso2-c.sh](scripts/setup-wso2-c.sh): gọi REST API của WSO2 đúng những việc bạn làm bằng tay trên giao diện, in ra từng bước. Chạy lại được nhiều lần.

| Bước | Trên giao diện | Kết quả |
| --- | --- | --- |
| Key Manager | Admin Portal → Key Managers | `NrappAuth`, loại CustomKeyManager, JWKS `http://auth:4000/api/auth/jwks`, consumer key claim `azp` |
| 3 API | Publisher → Create API → Import OpenAPI | `NrappAuthAPI` (/api/auth, 11 route, 5 công khai), `NrappUserAPI` (/api/user, 3 route), `NrappTodoAPI` (/api/todo, 13 route) |
| Deploy | Publisher → Deployments | Tạo revision, deploy lên Gateway `Default`, publish |
| Application | DevPortal → Applications | `NrappWebApp`, gắn consumer key `nrapp-web` của `NrappAuth` |
| Subscription | DevPortal → Subscriptions | `NrappWebApp` subscribe cả 3 API, gói Unlimited |
| Đợi Gateway | | Chờ tới khi route cần đăng nhập trả 401 (thay vì 404) |

Route của 3 API lấy từ OpenAPI của Gateway cũ ([apim/gateway-openapi.snapshot.json](apim/gateway-openapi.snapshot.json)) bằng [scripts/make-nrapp-openapi.py](scripts/make-nrapp-openapi.py):
- 5 route công khai của Gateway cũ (`/register`, `/login`, `/verify`, `/refresh`, `/login-google`) được đánh `x-auth-type: None`: WSO2 cho qua không cần token.
- Route nội bộ (`/api/auth/introspect`, `/api/auth/jwks`) không có trong OpenAPI của Gateway cũ nên cũng không có trên WSO2: gọi vào nhận 404.
- Bỏ 2 route của User mà Gateway cũ **đổi đường dẫn** khi chuyển tiếp (`/api/user/{userId}`, `/api/user/admin/{userId}`). Đã kiểm: hai web hiện tại không gọi hai route này.

### 3.5 Compose: chạy đủ hệ thống

[compose.yaml](compose.yaml) có 13 service:

| Service | Image / build | Vai trò |
| --- | --- | --- |
| `mongo` | mongo:8.2.12 | Dữ liệu User và Todo. Chạy replica set một node `rs0` vì User dùng transaction |
| `postgres` | postgres:17-alpine | Bảng `credentials` và outbox của Auth |
| `redis` | redis:7.4.10-alpine | OTP (5 phút), đếm lần nhập sai, id refresh token |
| `rabbitmq` | rabbitmq:4.2.7-management-alpine | Hàng đợi `send-otp`, `user-profile-sync` |
| `mailpit` | axllent/mailpit:v1.27 | Máy chủ email giả: giữ mọi thư OTP, không gửi ra ngoài |
| `apim` | wso2/wso2am:4.7.0 | WSO2 API Manager (Gateway, Publisher, DevPortal, Admin) |
| `auth-keygen` | node:22-alpine | Sinh khoá RSA một lần rồi thoát |
| `auth`, `user`, `todo` | build từ lab | Service nrapp đã sửa (mục 3.1, 3.2) |
| `mail` | build từ `../backend/mail` | Không sửa gì |
| `user-web`, `admin-web` | build từ `../nrapp-user-web`, `../nrapp-admin-web` | Hai web. [web/Dockerfile](web/Dockerfile) nằm trong lab, mã nguồn web đi vào qua `additional_contexts`, nên **không sửa repo web** |

Vài điểm đáng học trong file:
- **`depends_on` với điều kiện:** `auth` chờ `auth-keygen` chạy xong (`service_completed_successfully`) và Postgres, Redis, RabbitMQ khoẻ (`service_healthy`). Hai web chờ `apim` khoẻ.
- **Healthcheck của Mongo tự khởi tạo replica set** ở lần chạy đầu, và chỉ báo khoẻ khi node đã là PRIMARY (ghi được).
- **Mọi cổng chỉ mở trên `127.0.0.1`**: máy khác trong mạng LAN không vào được.
- **YAML anchor** (`x-node-app: &node-app`, rồi `<<: *node-app`): khai một lần, dùng lại cho nhiều service.
- **Biến môi trường có giá trị mặc định:** `${AUTH_ACCESS_TOKEN_TTL_SECONDS:-900}` lấy từ shell nếu có, không thì 900.

### 3.6 Access token sống 15 phút thay vì 7 ngày

Gateway cũ hỏi Auth ở mỗi request, và Auth đọc vai trò mới nhất trong CSDL, nên token sống 7 ngày cũng không sao. WSO2 thì chỉ kiểm chữ ký và **tin vai trò ghi trong token cho tới khi token hết hạn**. Giữ 7 ngày nghĩa là người bị hạ quyền vẫn dùng quyền cũ tới 7 ngày.

Đã đặt `AUTH_ACCESS_TOKEN_TTL_SECONDS=900`. Web không bắt người dùng đăng nhập lại: khi WSO2 trả 401, BFF tự gọi `/api/auth/refresh` (refresh đọc lại vai trò trong CSDL) rồi gọi lại. Đã thử với hạn 60 giây: token cũ bị WSO2 trả 401, trang "Công việc của tôi" vẫn tải bình thường, cookie mang token mới với `jti` khác.

Bạn tự thử được:

```bash
AUTH_ACCESS_TOKEN_TTL_SECONDS=60 docker compose up -d auth   # token chỉ sống 60 giây
# đăng xuất, đăng nhập lại ở http://localhost:3002, đợi hơn 1 phút, tải lại trang: vẫn vào được
docker compose up -d auth                                    # trả về 900 giây
```

### 3.7 Publisher "mất" API dù API vẫn chạy

Khi chụp ảnh Publisher, danh sách chỉ có 3 API, trong khi `TodoAPI` của cấu hình A vẫn trả lời ở `/todo/1.0.0`. Nguyên nhân: Publisher liệt kê API bằng **chỉ mục tìm kiếm** (Solr) nằm ở `<APIM_HOME>/solr`, tức là trong filesystem của container, còn CSDL nằm trong volume `apim-db`. Container bị tạo lại thì chỉ mục mất, nhưng CSDL vẫn ghi "đã index tới thời điểm X", nên API cũ không bao giờ được index lại.

Sửa trong [apim/deployment.toml](apim/deployment.toml): đặt chỉ mục vào cùng volume với CSDL (`[indexing] location`) và `re_indexing = 1` để index lại toàn bộ một lần. Sau khi sửa, Publisher hiện đủ 5 API: 3 API cấu hình C, `TodoAPI` (cấu hình A) và `TodoAPI2` (`/todo2`, tạo ngày 2/12, không có trong script nào của lab; mình giữ nguyên, không xoá).

Đây là cạm bẫy chung của mọi ứng dụng chạy trong container: **dữ liệu nào cần giữ thì phải nằm trong volume**, kể cả dữ liệu "phụ" như chỉ mục, cache bền.

---

## 4. Chạy nền trên localhost

### 4.1 Cần có

- Docker có Compose v2 (máy này: Compose 5.5.1), `curl`, `python3`.
- Ba thư mục anh em cạnh `wso2-lab/`: `../backend` (build `mail`), `../nrapp-user-web`, `../nrapp-admin-web`.
- RAM: đo bằng `docker stats` lúc không có tải, cả 12 container dùng khoảng 2,4 GB, riêng WSO2 1,8 GB (giới hạn 3 GB). Nên có ít nhất 4 GB RAM trống. Cần Internet ở lần build đầu (tải image, `npm ci`, phông chữ của Next.js).

### 4.2 Bật bằng một lệnh

```bash
cd /mnt/data/webnrapp/wso2-lab
scripts/lab-up.sh
```

Script làm 3 việc, chạy lại bao nhiêu lần cũng được:

1. `docker compose up -d --build --wait`: build image còn thiếu, chạy **nền** (`-d`), đợi tới khi mọi container khoẻ (`--wait`).
2. Cấu hình WSO2 bằng [scripts/setup-wso2-c.sh](scripts/setup-wso2-c.sh), chỉ khi Gateway chưa có API (muốn làm lại: `scripts/lab-up.sh --setup`).
3. Tạo hai tài khoản mẫu bằng [scripts/seed-c.sh](scripts/seed-c.sh).

**Đã thử chạy từ đầu** như trên một máy mới: tạm dừng stack đang dùng (`docker compose stop`, giữ dữ liệu), chạy một bản sao với tên project khác (`COMPOSE_PROJECT_NAME=wso2-lab-kiemtra scripts/lab-up.sh`) nên mọi volume đều trống, chạy kiểm thử, rồi xoá bản sao đó (`down -v --rmi local`) và bật lại stack cũ. Kết quả (rút gọn, bỏ dòng build và id; các dòng `== n.` thụt vào trong là bước của script con `setup-wso2-c.sh` và `seed-c.sh`, nên số thứ tự bắt đầu lại):

```text
== 1. Build và chạy nền mọi container, đợi healthy
== 2. Cấu hình WSO2
   Kiểm tra Gateway đã có API chưa (tối đa 60 giây)...
== 2. Admin Portal: Key Manager NrappAuth (issuer nrapp-auth, JWKS http://auth:4000/api/auth/jwks)
   đã tạo Key Manager id=...
== 3. Publisher: API NrappAuthAPI (context /api/auth, version 1.0.0 mặc định) -> http://auth:4000/api/auth
   đã tạo API id=... từ apim/nrapp-auth-openapi.json
   revision=... đã deploy lên Gateway 'Default', trạng thái PUBLISHED
   (NrappUserAPI, NrappTodoAPI tương tự)
== 4. DevPortal: Application NrappWebApp
== 5. DevPortal: gắn consumer key 'nrapp-web' của Key Manager NrappAuth vào NrappWebApp (Provide Existing OAuth Keys)
== 6. DevPortal: subscribe NrappWebApp vào 3 API (gói Unlimited)
   NrappAuthAPI: UNBLOCKED
   NrappUserAPI: UNBLOCKED
   NrappTodoAPI: UNBLOCKED
== 7. Đợi Gateway nạp xong 3 API
   GET /api/auth/me không token -> 401
   GET /api/user/me không token -> 401
   GET /api/todo/my-tasks không token -> 401
== 3. Tài khoản mẫu
   admin@nrapp.local: đã tạo
   nhanvien@nrapp.local: đã tạo
== 2. Nâng admin@nrapp.local lên admin trong bảng credentials (Postgres của Auth)
   user -> admin
== 3. Đồng bộ vai trò sang hồ sơ bên User (Mongo)
   PATCH /api/auth/users/.../role -> Cập nhật vai trò người dùng thành công!
   vai trò trong hồ sơ User: admin
real    2m45,811s
```

Sau đó `scripts/test-luong-c.sh` trên bản sao đó: **42 đạt, 0 lỗi** (mất 1 phút 4 giây, phần lớn là đợi giới hạn OTP 60 giây vì `seed-c.sh` vừa đăng nhập admin).

Thời gian 2 phút 45 giây là khi image đã có sẵn trong cache của máy. Lần build đầu tiên trên máy mới còn phải tải image WSO2 và build 6 image (con số 10 đến 15 phút trong script là ước lượng, chưa đo). Lần thử này cũng bắt được một lỗi mà stack chạy lâu ngày che mất (mục 8, sự cố 7).

### 4.3 Địa chỉ

| Địa chỉ | Là gì | Đăng nhập |
| --- | --- | --- |
| http://localhost:3002 | Cổng nhân viên (user-web) | `nhanvien@nrapp.local` / `User@123` |
| http://localhost:3003 | Cổng quản trị (admin-web) | `admin@nrapp.local` / `Admin@123` |
| http://localhost:8025 | Mailpit: hộp thư chứa mã OTP | không cần |
| https://localhost:9443/admin, `/publisher`, `/devportal` | Giao diện WSO2 (chứng chỉ tự ký nên trình duyệt cảnh báo, chọn tiếp tục) | `admin` / `admin` |
| http://localhost:8280/api/... | WSO2 Gateway (HTTP). HTTPS: https://localhost:8243/api/... | token |
| http://localhost:15672 | Giao diện RabbitMQ | `nrapp` / `lab-only-rabbit` |
| http://localhost:5003 | Todo gọi thẳng, **chỉ để thử** gọi vòng qua WSO2 | |

Mọi mật khẩu trên chỉ dùng cho lab trên máy này.

### 4.4 Tài khoản

| Email | Mật khẩu | Vai trò | Dùng ở |
| --- | --- | --- | --- |
| `admin@nrapp.local` | `Admin@123` | admin | Cổng quản trị: tạo việc, giao việc, xem cả đội |
| `nhanvien@nrapp.local` | `User@123` | user | Cổng nhân viên: xem việc của mình, cập nhật trạng thái |

Vì sao admin đầu tiên phải nâng quyền trong CSDL: route đổi vai trò `PATCH /api/auth/users/{id}/role` chỉ admin gọi được, mà lúc đầu chưa có admin nào. `seed-c.sh` sửa thẳng bảng `credentials` của Auth cho tài khoản đầu tiên, rồi để chính admin đó gọi route kia một lần, nhờ vậy Auth ghi sự kiện vào outbox → RabbitMQ → User cập nhật hồ sơ cho khớp.

### 4.5 Lệnh hằng ngày

```bash
docker compose ps                    # container nào đang chạy, khoẻ chưa
docker compose logs -f todo          # xem log (Ctrl+C để thoát); thay todo bằng auth, user, apim...
docker compose stop                  # tắt, GIỮ dữ liệu; bật lại bằng scripts/lab-up.sh
docker compose up -d --build todo    # sau khi sửa mã nguồn todo: build lại và chạy lại riêng nó
docker compose down -v               # tắt và XOÁ hết dữ liệu (tài khoản, việc, cấu hình WSO2)
scripts/test-luong-c.sh              # chạy lại 42 phép thử
```

### 4.6 Hay nhầm khi chạy

| Hiện tượng | Vì sao | Làm gì |
| --- | --- | --- |
| Đăng nhập báo "Vui lòng đợi 1 phút trước khi yêu cầu mã OTP mới" | Auth chỉ cho xin OTP mỗi 60 giây cho một email | Đợi 1 phút. Ảnh [02](bao-cao/anh/02-admin-gioi-han-otp-429.png) |
| Mở web ngay sau khi bật thì báo lỗi kết nối | WSO2 cần 1 đến 2 phút để khởi động | Dùng `scripts/lab-up.sh`, nó đợi giúp |
| Sửa `compose.yaml` rồi `docker compose restart` mà không thấy thay đổi | `restart` không đọc lại file | Dùng `docker compose up -d` |
| `apim` không khởi động, báo `network ... not found` | Container cũ còn gắn với mạng đã bị xoá | `docker compose up -d --force-recreate apim` |
| Cổng 3002 hoặc 8280 "address already in use" | Chương trình khác đang dùng cổng | `ss -ltnp \| grep 3002` để tìm và tắt nó |
| Không thấy email OTP | Thư nằm trong Mailpit, không đi ra ngoài | Mở http://localhost:8025 |

![Xin OTP lần hai trong vòng 60 giây: web báo phải đợi 1 phút](bao-cao/anh/02-admin-gioi-han-otp-429.png)

---

## 5. Test bằng tay trên trình duyệt

Dùng hai cửa sổ trình duyệt (hoặc một cửa sổ thường và một cửa sổ ẩn danh), vì hai cổng là hai phiên đăng nhập khác nhau. Mở thêm Mailpit để lấy OTP.

### 5.1 Admin giao việc (cổng quản trị, http://localhost:3003)

1. Nhập `admin@nrapp.local` / `Admin@123`, bấm "Tiếp tục nhận OTP".

   ![Đăng nhập admin](bao-cao/anh/01-admin-dang-nhap.png)

2. Mở http://localhost:8025, mở thư "Mã xác thực đăng nhập", lấy mã 6 số. Thư đi đường: Auth → RabbitMQ (hàng đợi `send-otp`) → service Mail → SMTP của Mailpit.

   ![Email OTP trong Mailpit](bao-cao/anh/03-mailpit-email-otp.png)

3. Nhập mã OTP, bấm xác nhận.

   ![Nhập OTP](bao-cao/anh/04-admin-nhap-otp.png)

4. Vào bảng điều hành. Các số liệu về lịch làm và căn tin bằng 0 vì các dịch vụ đó không có trong lab.

   ![Bảng điều hành](bao-cao/anh/05-admin-dashboard.png)

5. Vào "Công việc". Năm việc có sẵn là dữ liệu thử từ cấu hình A; người tạo của chúng là id giả nên cột người phụ trách hiện "Người dùng".

   ![Trang công việc trước khi giao](bao-cao/anh/06-admin-cong-viec-truoc.png)

6. Bấm "Tạo công việc": tên, mô tả, người phụ trách "Nguyễn Văn An · Nhân viên" (danh sách này lấy từ User qua WSO2), thời hạn, mức ưu tiên. Bấm "Tạo & giao việc".

   ![Tạo và giao việc](bao-cao/anh/07-admin-tao-giao-viec.png)

7. Việc mới đứng đầu danh sách, trạng thái "Cần làm", người phụ trách "Nguyễn Văn An".

   ![Đã giao việc](bao-cao/anh/08-admin-da-giao-viec.png)

### 5.2 Nhân viên nhận việc (cổng nhân viên, http://localhost:3002)

1. Nhập `nhanvien@nrapp.local` / `User@123`, lấy OTP trong Mailpit như trên.

   ![Đăng nhập nhân viên](bao-cao/anh/09-nhanvien-dang-nhap.png)
   ![Nhập OTP](bao-cao/anh/10-nhanvien-nhap-otp.png)

2. Trang chủ đã thấy "1 công việc đang mở" và việc vừa được giao. Dòng "Một phần dữ liệu chưa tải được" là do khung "Lịch làm việc" gọi `/api/gateway/workschedule/schedule/my`, dịch vụ đó không có trong lab nên nhận 404. Phần công việc không bị ảnh hưởng.

   ![Trang chủ nhân viên](bao-cao/anh/11-nhanvien-trang-chu.png)

3. Vào "Công việc của tôi", bấm "Bắt đầu".

   ![Danh sách việc của nhân viên](bao-cao/anh/12-nhanvien-cong-viec.png)

4. Việc chuyển sang "Đang làm", nút đổi thành "Hoàn thành". Web gọi `PATCH /api/todo/{id}/status` qua WSO2, nhận 200.

   ![Đang làm](bao-cao/anh/13-nhanvien-bat-dau.png)

### 5.3 Admin theo dõi tình hình

1. Ở cổng quản trị, bấm "Làm mới dữ liệu" (hoặc tải lại trang): việc đã là "Đang thực hiện", tiến độ 50%, ô "Đang thực hiện" ở trên tăng lên 1.

   ![Admin thấy đang thực hiện](bao-cao/anh/14-admin-thay-dang-lam.png)

2. Nhân viên bấm "Hoàn thành": việc gạch ngang, "100% hoàn tất".

   ![Nhân viên hoàn thành](bao-cao/anh/15-nhanvien-hoan-thanh.png)

3. Admin tải lại: "Hoàn tất", tiến độ 100%, ô "Đã hoàn thành" là 1.

   ![Admin thấy hoàn tất](bao-cao/anh/16-admin-thay-hoan-tat.png)

### 5.4 Thử thêm nếu muốn

- Nhân viên không có nút tạo việc, và nếu cố gọi API tạo việc thì nhận 403 (mục 6, nhóm 6).
- Theo dõi một request trong log: `docker compose logs -f todo`, rồi bấm một nút trên web. Dòng `Backend JWT claims: {...}` là nội dung `X-JWT-Assertion` mà Todo nhận (chỉ bật trong lab bằng `WSO2_DEBUG_CLAIMS=true`).
- Xem hàng đợi trong RabbitMQ (http://localhost:15672, tab Queues) lúc đăng nhập: `send-otp` nhận một tin nhắn rồi Mail lấy đi ngay.

---

## 6. Test tự động bằng curl

[scripts/test-luong-c.sh](scripts/test-luong-c.sh) chạy đúng luồng trên nhưng bằng `curl`, cộng các phép thử "phải bị chặn". Nó tự lấy OTP trong Mailpit, tạo hai việc riêng để thử rồi xoá ở cuối, không đụng vào việc bạn tạo trên web. Mỗi lần chạy xin OTP cho hai tài khoản, nên chạy lại trong vòng 60 giây thì script tự đợi.

Cách chứng minh "bị chặn ở cổng, không tới backend": các request phải bị chặn đều gắn chung một `X-Request-Id`. Todo ghi request id vào log, nên cuối nhóm 7 script tìm id đó trong log Todo và **không** thấy. Để chắc cách kiểm này có tác dụng, script cũng gắn id cho một request hợp lệ và **có** thấy id đó trong log (đối chứng).

Kết quả thật:

```text
== 1. WSO2 chặn ngay ở cổng (chưa cần đăng nhập)
  [ĐẠT] 401  không có token  <- 900902 Missing Credentials
  [ĐẠT] 500  token rác Gateway chưa gặp lần nào  <- 900900 Unclassified Authentication Failure
  [ĐẠT] 500  JWT tự chế: iss=nrapp-auth nhưng chữ ký giả, thiếu iat  <- lỗi SOAP: Cannot invoke "java.util.Date.getTime()" because the return value of "com.nimbusds.jwt.JWT
  [ĐẠT] 404  route nội bộ không publish: POST /auth/introspect  <- 404 Runtime Error
  [ĐẠT] 404  route nội bộ không publish: GET /auth/jwks  <- 404 Runtime Error
  [ĐẠT] 400  route công khai /auth/login với mật khẩu sai (Auth trả 400)  <- BAD_REQUEST Email hoặc mật khẩu không hợp lệ!

== 2. Đăng nhập hai bước: mật khẩu -> OTP (đọc trong Mailpit) -> token
  [ĐẠT] 200  admin@nrapp.local đăng nhập được
  [ĐẠT] 200  nhanvien@nrapp.local đăng nhập được
  [ĐẠT]      header token: alg=RS256, có kid (WSO2 dùng kid để chọn khoá trong JWKS)
  [ĐẠT]      payload token: iss=nrapp-auth, azp=nrapp-web, sub=id người dùng, role=user
       thời hạn access token: 900 giây

== 3. Admin giao việc
  [ĐẠT] 200  admin GET /auth/me
  [ĐẠT] 200  admin GET /user/user/all (danh bạ để chọn người)
  [ĐẠT]      danh bạ có nhanvien@nrapp.local
  [ĐẠT] 201  admin POST /todo: tạo việc, giao cho Nguyễn Văn An
  [ĐẠT] 201  admin POST /todo: thêm một việc KHÔNG giao cho ai (dùng ở mục 6)

== 4. Nhân viên nhận việc và làm
  [ĐẠT] 200  nhân viên GET /todo/my-tasks
  [ĐẠT]      thấy việc vừa được giao
  [ĐẠT] 409  nhân viên nhảy cóc todo -> done (sai quy trình, Todo trả 409)  <- CONFLICT Không thể chuyển trạng thái công việc từ todo sang done
  [ĐẠT] 200  nhân viên chuyển sang in_progress
  [ĐẠT] 200  nhân viên báo tiến độ 60%

== 5. Admin xem tình hình
  [ĐẠT] 200  admin GET /todo (danh sách cả đội)
  [ĐẠT]      việc test: in_progress, 60%, người phụ trách có tên 'Nguyễn Văn An'
  [ĐẠT] 200  nhân viên báo hoàn thành (done)
  [ĐẠT] 200  admin GET /todo/{id}
  [ĐẠT]      admin thấy status=done, progress=100

== 6. Phân quyền: nhân viên không làm được việc của admin
  [ĐẠT] 403  nhân viên POST /todo (tạo việc)  <- FORBIDDEN Từ chối truy cập: Chỉ Admin được thực hiện thao tác này
  [ĐẠT] 403  nhân viên GET /todo (xem việc cả đội)  <- FORBIDDEN Từ chối truy cập: Chỉ Admin được thực hiện thao tác này
  [ĐẠT] 403  nhân viên GET /todo/{id} của việc không giao cho mình  <- FORBIDDEN Từ chối truy cập: Không được giao công việc này
  [ĐẠT] 403  nhân viên GET /auth/users/{id admin}  <- FORBIDDEN Bạn không có quyền thực hiện thao tác này
  [ĐẠT] 403  nhân viên tự nâng quyền PATCH /auth/users/{mình}/role  <- FORBIDDEN Bạn không có quyền thực hiện thao tác này
  [ĐẠT] 403  nhân viên gửi kèm header x-user-payload giả role=admin  <- FORBIDDEN Từ chối truy cập: Chỉ Admin được thực hiện thao tác này

== 7. Token bị sửa, gọi vòng qua WSO2
  [ĐẠT] 401  token nhân viên bị sửa role=admin (chữ ký không còn khớp)  <- 900901 Invalid Credentials
  [ĐẠT] 401  gọi thẳng Todo :5003 bằng access token của Auth (không có X-JWT-Assertion)  <- UNAUTHORIZED Unauthorized
  [ĐẠT] 401  gọi thẳng Todo với X-JWT-Assertion tự chế  <- UNAUTHORIZED Chữ ký JWT không hợp lệ
  [ĐẠT] 401  gọi thẳng Todo với x-user-payload kiểu Gateway cũ  <- UNAUTHORIZED Unauthorized
  [ĐẠT]      đối chứng: request hợp lệ ở mục 4 có hiện trong log Todo (request id 5312c466-f0ce-4364-87cd-27c33c29503e)
  [ĐẠT]      không request nào bị WSO2 chặn (mục 1 và token bị sửa) lọt tới Todo

== 8. Làm mới token (refresh token dùng được đúng một lần)
  [ĐẠT] 200  POST /auth/refresh
  [ĐẠT] 200  access token mới gọi được /todo/my-tasks
  [ĐẠT] 401  dùng lại refresh token cũ lần hai  <- UNAUTHORIZED Refresh token đã bị thu hồi hoặc thay thế

== 9. Dọn dữ liệu test
  [ĐẠT] 200  admin DELETE /todo/{việc test}
  [ĐẠT] 200  admin DELETE /todo/{việc không giao}

== 10. Bằng chứng: claim trong X-JWT-Assertion (JWT do WSO2 ký) mà Todo vừa nhận
  iss                                      wso2.org/products/am
  sub                                      6b169759d98733dfcc537c30
  http://wso2.org/claims/enduser           6b169759d98733dfcc537c30@carbon.super
  http://wso2.org/claims/applicationname   NrappWebApp
  http://wso2.org/claims/apiname           NrappTodoAPI
  http://wso2.org/claims/keytype           PRODUCTION
  role                                     admin
  azp                                      nrapp-web
  exp - iat                                900 giây

Tổng: 42 đạt, 0 lỗi.
```

Đọc kết quả:
- **Nhóm 1:** WSO2 chặn trước khi tới backend. Mã lỗi `900902` là thiếu token, `900901` là token không hợp lệ. Hai dòng trả **500** là đặc điểm của WSO2 4.7.0, xem mục 9.
- **Nhóm 2:** token của Auth là RS256, có `kid`, `iss`, `azp` đúng như Key Manager được khai báo.
- **Nhóm 4:** quy tắc nghiệp vụ của Todo vẫn giữ nguyên dưới WSO2: nhân viên không nhảy thẳng từ "Cần làm" sang "Hoàn thành" được (409).
- **Nhóm 6:** WSO2 chỉ kiểm "có được gọi API này không"; **vai trò** do service nrapp kiểm (403), đúng như trước.
- **Nhóm 7:** sửa một chữ trong token là chữ ký hỏng (401). Gọi thẳng Todo mà không qua WSO2 thì không có `X-JWT-Assertion` hợp lệ nên bị 401, kể cả khi có access token thật của Auth.
- **Nhóm 8:** refresh token chỉ dùng được một lần (Auth thay refresh token mới mỗi lần làm mới).
- **Nhóm 10:** `X-JWT-Assertion` do WSO2 ký (`iss = wso2.org/products/am`), sống 900 giây, mang `role` và `sub` chép từ token của Auth, kèm thông tin của WSO2 (Application, API, loại key).

---

## 7. Xem bên trong WSO2

Đăng nhập https://localhost:9443/admin bằng `admin` / `admin`.

**Admin Portal → Key Managers:** `NrappAuth` bên cạnh Resident Key Manager có sẵn.

![Danh sách Key Manager](bao-cao/anh/17-wso2-key-managers.png)

Mở `NrappAuth`, kéo xuống: consumer key lấy từ claim `azp`, scope từ claim `scope`, chứng chỉ kiểu JWKS trỏ tới Auth, "Out Of Band Provisioning", "Self validate JWT".

![Cấu hình NrappAuth](bao-cao/anh/18-wso2-key-manager-jwks.png)

**Publisher → APIs** (https://localhost:9443/publisher): 3 API của cấu hình C, cùng `TodoAPI` của cấu hình A và `TodoAPI2`.

![API trong Publisher](bao-cao/anh/19-wso2-publisher-apis.png)

**Publisher → NrappAuthAPI → Resources:** ổ khoá **mở** là route công khai (`/register`, `/login`, `/verify`, `/refresh`, `/login-google`), ổ khoá **đóng** là route cần token.

![Resource của NrappAuthAPI](bao-cao/anh/20-wso2-auth-api-resources.png)

**DevPortal → Applications → NrappWebApp** (https://localhost:9443/devportal): subscribe 3 API; tab "Production Keys → NRAPP AUTH" có consumer key `nrapp-web`. Dòng cảnh báo "Oauth app creation disabled" là đúng ý: WSO2 không tạo client, chỉ gắn client có sẵn. "Token Endpoint" và "Revoke Endpoint" ở đây chỉ để hiển thị; Auth không có route `/revoke`.

![Subscription của NrappWebApp](bao-cao/anh/21-wso2-devportal-subscriptions.png)
![Khoá của NrappWebApp](bao-cao/anh/22-wso2-devportal-keys.png)

---

## 8. Sự cố gặp khi làm và cách đã sửa

| # | Hiện tượng | Nguyên nhân | Cách sửa |
| --- | --- | --- | --- |
| 1 | Lần trước: web đăng nhập không được | Lab chỉ có Todo; không có Auth, User, Mail | Dựng đủ hệ thống (mục 3.5) |
| 2 | WSO2 không kiểm được token của Auth | Auth ký HS256: muốn kiểm phải có khoá bí mật | RS256 + JWKS (mục 3.1) |
| 3 | Cột người phụ trách hiện "Người dùng / Chưa có dữ liệu" | Todo cần header `x-user-payload` để gọi User lấy tên; dưới WSO2 header đó không có | Guard ghi lại header sau khi xác minh (mục 3.3) |
| 4 | Có thể gửi `x-user-payload` giả qua WSO2 | WSO2 chuyển tiếp nguyên header của client | Guard xoá header client gửi khi chạy sau WSO2 (mục 3.2) |
| 5 | Đăng nhập lần hai liền nhau bị từ chối | Auth giới hạn OTP 60 giây mỗi email | Đợi; script tự đợi 61 giây |
| 6 | Publisher không liệt kê `TodoAPI` dù API vẫn chạy | Chỉ mục Solr nằm ngoài volume | `[indexing]` trong `deployment.toml` (mục 3.7) |
| 7 | Chạy từ đầu trên volume trống: tạo tài khoản bị 404 | Setup xong là gọi ngay, Gateway chưa nạp xong API | `setup-wso2-c.sh` đợi tới khi Gateway trả 401 thay vì 404 |
| 8 | Token 7 ngày: hạ quyền có hiệu lực rất chậm | WSO2 không hỏi Auth ở mỗi request | Token 15 phút, web tự refresh (mục 3.6) |
| 9 | `apim` không khởi động: `network ... not found` | Container cũ còn gắn mạng đã bị xoá | `docker compose up -d --force-recreate apim` |

Sự cố 6 và 7 chỉ lộ ra khi **tạo lại container** hoặc **chạy từ volume trống**. Stack chạy lâu ngày che chúng đi. Vì vậy mục 4.2 có thêm một lần chạy từ đầu, tách biệt với dữ liệu đang dùng.

---

## 9. Giới hạn và rủi ro còn lại

| # | Giới hạn | Ảnh hưởng | Hướng xử lý khi làm thật |
| --- | --- | --- | --- |
| 1 | Đổi vai trò, xoá tài khoản có hiệu lực sau tối đa 15 phút | Người bị hạ quyền giữ quyền cũ tới khi token hết hạn | Rút ngắn hơn nữa, hoặc thêm danh sách thu hồi (WSO2 có cơ chế token revocation, Auth chưa gửi sự kiện thu hồi) |
| 2 | Không có dịch vụ lịch làm việc, căn tin, trò chuyện, đơn từ | Các trang đó báo thiếu dữ liệu, trả 404 | Thêm service và API tương ứng vào lab nếu cần test |
| 3 | WSO2 4.7.0 trả **500** (`900900`) cho token hỏng ở lần đầu gặp (lần sau 401 nhờ bộ nhớ đệm), và trả 500 kèm thông báo lỗi Java (`NullPointerException`, lộ tên thư viện) cho JWT thiếu claim `iat` | Mã lỗi sai nghĩa và lộ chi tiết nội bộ. Request **vẫn bị chặn**, không tới backend (đã kiểm ở mục 6) | Báo WSO2 hoặc nâng bản; ẩn thông báo lỗi bằng fault sequence |
| 4 | Bỏ 2 route User có đổi đường dẫn | Hai web hiện tại không dùng; client khác dùng sẽ nhận 404 | Viết mediation policy, hoặc đổi route ở User cho khớp |
| 5 | Admin đầu tiên phải sửa trong CSDL | Chỉ ảnh hưởng lúc dựng hệ thống | Thêm lệnh bootstrap admin cho Auth |
| 6 | Chứng chỉ tự ký: các service tắt kiểm TLS khi tải JWKS của WSO2 (`NODE_TLS_REJECT_UNAUTHORIZED=0`); trong mạng Compose dùng HTTP | Chỉ chấp nhận được trên máy lab | Chứng chỉ thật, bật kiểm TLS |
| 7 | Mỗi lần khởi động, `apim` in cảnh báo "Automatic encryption key generation failed": `deployment.toml` gắn chỉ-đọc nên WSO2 không tự ghi khoá mã hoá vào được | Application `TodoLabApp` của cấu hình A không lấy được token mới (WSO2 báo "Error while generating new consumer secret"). Nghi do chuyện này nhưng **chưa kiểm chứng**. Cấu hình C không dùng secret của WSO2 nên không bị ảnh hưởng | Môi trường thật phải tự đặt `[encryption] key`. Muốn chạy lại cấu hình A: xoá `TodoLabApp` trên DevPortal rồi chạy `scripts/publish-todo-api.sh` |
| 8 | Cổng 5003 của Todo mở ra máy | Dùng để thử gọi vòng qua WSO2 | Đóng; backend chỉ nhận request từ WSO2 |
| 9 | Mật khẩu lab nằm thẳng trong `compose.yaml`, WSO2 dùng `admin/admin`, CSDL H2 nhúng | Chỉ cho lab | Secret thật, CSDL thật cho WSO2 |
| 10 | Dữ liệu cũ của cấu hình A (5 việc, `TodoAPI`) và `TodoAPI2` không rõ nguồn | Hiện lẫn trong danh sách | Xoá bằng tay nếu không cần; mình không xoá |

---

## 10. Tự kiểm tra

Tự trả lời trước khi mở đáp án.

1. Vì sao phải đổi access token của Auth từ HS256 sang RS256 thì WSO2 mới kiểm được?
2. WSO2 dựa vào claim nào để biết token thuộc Application nào? Nếu Auth quên ghi claim đó thì chuyện gì xảy ra?
3. Backend nhận được `Authorization: Bearer ...` của trình duyệt không? Nó nhận gì thay thế?
4. Nếu bỏ dòng xoá header `x-user-payload` trong `RolesGuard`, nhân viên có tự cho mình quyền admin được không? Vì sao?
5. Admin hạ quyền một quản lý lúc 9:00. Với cấu hình hiện tại, chậm nhất mấy giờ người đó mất quyền? Với Gateway cũ thì sao?
6. `docker compose stop` và `docker compose down -v` khác nhau thế nào? Sau lệnh nào thì phải chạy lại `setup-wso2-c.sh`?
7. Vì sao Publisher từng không hiện `TodoAPI` dù gọi API vẫn được?

<details>
<summary>Đáp án</summary>

1. HS256 dùng cùng một khoá để ký và kiểm. Muốn WSO2 kiểm thì phải đưa khoá đó cho WSO2, khi đó WSO2 (và ai đọc được cấu hình của nó) cũng ký được token giả. RS256 chỉ cần đưa khoá công khai, qua JWKS.
2. Claim `azp` (Key Manager `NrappAuth` khai "Consumer Key Claim URI = azp"). Thiếu claim đó thì WSO2 không tìm ra Application, không kiểm được subscription, nên từ chối request.
3. Không. WSO2 không chuyển `Authorization` xuống. Backend nhận `X-JWT-Assertion`, một JWT do WSO2 ký, trong đó có claim chép từ access token.
4. Có nguy cơ. WSO2 chuyển tiếp nguyên header của client, và controller cũ đọc danh tính từ `x-user-payload`. Guard xoá header client gửi rồi ghi lại bằng danh tính lấy từ `X-JWT-Assertion` đã xác minh, nên header giả không có tác dụng (phép thử nhóm 6 nhận 403).
5. Chậm nhất 9:15 (access token 15 phút; lần refresh tiếp theo Auth đọc vai trò mới). Với Gateway cũ: ngay request sau, vì gateway hỏi Auth `/introspect` mỗi lần.
6. `stop` chỉ tắt container, giữ volume (CSDL, cấu hình WSO2, khoá RSA). `down -v` xoá cả volume. Sau `down -v` phải chạy lại cấu hình WSO2 và tạo tài khoản: `scripts/lab-up.sh` tự làm cả hai.
7. Publisher liệt kê API bằng chỉ mục tìm kiếm nằm trong filesystem của container. Container bị tạo lại thì chỉ mục mất, còn CSDL trong volume vẫn ghi là đã index, nên API cũ không được index lại. Gateway thì nạp API từ CSDL nên vẫn chạy.

</details>

---

## 11. Đọc tài liệu chính thức

Đọc sau khi đã chạy thử, theo thứ tự:

- **WSO2 API Manager** (https://apim.docs.wso2.com): các mục nên đọc là *Administer → Key Managers* (cấu hình Key Manager bên thứ ba: issuer, JWKS, consumer key claim, "self validate JWT"), *Passing End User Attributes to the Backend* (Backend JWT, `[apim.jwt]`), *Deploy and Publish → API revisions*. Trang tài liệu của WSO2 chặn công cụ đọc tự động nên mình **chưa kiểm được đường dẫn sâu** của từng trang; hãy tìm theo đúng tên mục trên thanh điều hướng của trang tài liệu.
- **Docker Compose:**
  - [docker compose up](https://docs.docker.com/reference/cli/docker/compose/up/): các cờ `-d`, `--build`, `--wait`, `--wait-timeout` mà `lab-up.sh` dùng.
  - [Compose Build Specification](https://docs.docker.com/reference/compose-file/build/): mục `additional_contexts`, cách hai web được build mà không sửa repo web.
  - [depends_on](https://docs.docker.com/reference/compose-file/workload-spec/#depends_on): các điều kiện `service_healthy`, `service_completed_successfully`.
- **Chuẩn:**
  - [RFC 7519: JSON Web Token](https://datatracker.ietf.org/doc/html/rfc7519): định nghĩa các claim `iss`, `sub`, `aud`, `exp`, `iat`, `jti`.
  - [RFC 7517: JSON Web Key](https://datatracker.ietf.org/doc/html/rfc7517): định dạng JWK và JWK Set (JWKS).

---

## 12. Các commit

Trên nhánh `cau-hinh-c` (tách từ `master`). Xem bằng `git log --oneline master..cau-hinh-c`.

| Commit | Nội dung |
| --- | --- |
| `fc5828b` | Cấu hình A: nạp 13 route Todo từ OpenAPI, kèm tài liệu học |
| `e896e3e` | Auth, User, Todo chạy sau WSO2: access token RS256 + JWKS, tin X-JWT-Assertion |
| `a38aba4` | WSO2 cấu hình C: Key Manager NrappAuth, 3 API, Application NrappWebApp |
| `0acc914` | APIM: giữ chỉ mục tìm kiếm cùng volume với CSDL, index lại một lần |
| `97a2a3b` | Compose: chạy đủ nrapp sau WSO2, kèm cổng nhân viên và cổng quản trị |
| `84c33f4` | Script tạo tài khoản mẫu và kiểm thử đầu-cuối cấu hình C |
| `e69a087` | Auth: access token 15 phút thay cho 7 ngày khi chạy sau WSO2 |
| `8c6314e` | lab-up.sh: bật cả lab cấu hình C chạy nền bằng một lệnh |
| `0fff4dd` | Script: đợi Gateway nạp xong API trước khi dùng |
| `b6596b9` | publish-todo-api.sh: chạy lại được, báo lỗi rõ khi khoá của Application hỏng |
| `cf546c3` | Báo cáo này, README, HUONG-DAN, ảnh chụp |
| (cuối) | Bản PDF của báo cáo và script xuất PDF |

Muốn đưa vào `master`: `git checkout master && git merge cau-hinh-c`.
