# Báo cáo cấu hình C: nrapp chạy sau WSO2 API Manager, đủ luồng "đăng nhập → giao việc → theo dõi"

Ngày 7/12/2026. Mọi lệnh và kết quả trong báo cáo đã chạy thật trên máy này (Docker Compose 5.5.1, WSO2 API Manager 4.7.0). Ảnh chụp ở [bao-cao/anh/](bao-cao/anh/).

## Tóm tắt

- **Luồng nghiệp vụ chạy được từ đầu đến cuối trên hai web:** admin đăng nhập bằng OTP, tạo việc giao cho nhân viên; nhân viên đăng nhập, thấy việc, bấm "Bắt đầu" rồi "Hoàn thành"; admin thấy trạng thái đổi từ "Cần làm" sang "Đang thực hiện" (50%) rồi "Hoàn tất" (100%). Mọi request của web đều đi qua WSO2.
- **Kiểm thử tự động [scripts/test-luong-c.sh](scripts/test-luong-c.sh): 42/42 phép thử đạt**, gồm cả các phép thử "phải bị chặn" (không token, sai vai trò, token bị sửa, gọi vòng qua WSO2).
- **Lần trước test web bị lỗi** vì lab chỉ có Todo đứng sau WSO2: không có Auth (đăng nhập), User (hồ sơ, danh bạ), Mail (gửi OTP). Lần này dựng đủ cả chuỗi.
- **Bật cả lab bằng một lệnh:** `scripts/lab-up.sh` (mục 4).
- **Ba điều cần biết trước khi dùng thật:** (1) đổi vai trò hay xoá tài khoản chỉ có hiệu lực sau tối đa 15 phút, vì WSO2 không hỏi lại Auth ở mỗi request như Gateway cũ; (2) các trang Lịch làm việc, Căn tin, Trò chuyện chưa có dịch vụ phía sau nên báo "Một phần dữ liệu chưa tải được"; (3) WSO2 4.7.0 trả mã 500 thay vì 401 với vài kiểu token hỏng (vẫn chặn đúng). Chi tiết ở mục 9.
- **Lỗi của cấu hình A đã tìm ra và sửa:** chạy lại `publish-todo-api.sh` không lấy được token vì WSO2 4.7.0 bật sẵn chế độ nhiều secret cho một client, không phải vì thiếu khoá mã hoá như từng nghi. Đã kiểm bằng thí nghiệm trên hai WSO2 mới tinh (mục 17.2).
- **Phần II (mục 13 đến 26) dành cho người làm DevOps:** WSO2 gồm những thành phần nào và một request đi qua chúng ra sao; cách triển khai (bản phân phối, 7 mô hình, Kubernetes); cấu hình, dữ liệu, khoá, cổng; phát hành API và giới hạn tốc độ; vận hành hằng ngày (health check, log), xử lý sự cố theo mã lỗi, định cỡ, danh sách kiểm tra trước khi lên production, từ điển thuật ngữ. Mỗi khái niệm có định nghĩa và được xem tận mắt trên lab.
- **Mã nguồn đã commit** trên nhánh `cau-hinh-c` (mục 12).

**Thử ngay** (chi tiết ở mục 4 và mục 5):

```bash
cd /mnt/data/webnrapp/wso2-lab
scripts/lab-up.sh          # bật cả lab chạy nền (khoảng 3 phút khi image đã có sẵn)
scripts/test-luong-c.sh    # 42 phép thử bằng curl
```

Rồi mở cổng quản trị http://localhost:3003 (`admin@nrapp.local` / `Admin@123`) và cổng nhân viên http://localhost:3002 (`nhanvien@nrapp.local` / `User@123`). Mã OTP lấy ở Mailpit http://localhost:8025.

Báo cáo có hai phần: **Phần I** (mục 1 đến 12) dựng, chạy và kiểm thử cấu hình C; **Phần II** (mục 13 đến 26) giải thích WSO2 API Manager cho người làm DevOps, từ triển khai đến vận hành.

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
13. [Bức tranh: WSO2 API Manager gồm những gì](#13-bức-tranh-wso2-api-manager-gồm-những-gì)
14. [Triển khai: bản phân phối và mô hình](#14-triển-khai-bản-phân-phối-và-mô-hình)
15. [Cấu hình: deployment.toml](#15-cấu-hình-deploymenttoml)
16. [Dữ liệu và trạng thái](#16-dữ-liệu-và-trạng-thái)
17. [Khoá, chứng chỉ và mã hoá](#17-khoá-chứng-chỉ-và-mã-hoá)
18. [Mạng và cổng](#18-mạng-và-cổng)
19. [Phát hành API: revision, deploy, vòng đời](#19-phát-hành-api-revision-deploy-vòng-đời)
20. [Giới hạn tốc độ và Traffic Manager](#20-giới-hạn-tốc-độ-và-traffic-manager)
21. [Vận hành hằng ngày](#21-vận-hành-hằng-ngày)
22. [Xử lý sự cố](#22-xử-lý-sự-cố)
23. [Mở rộng, HA và Kubernetes](#23-mở-rộng-ha-và-kubernetes)
24. [Từ điển thuật ngữ](#24-từ-điển-thuật-ngữ)
25. [Tự kiểm tra cho DevOps](#25-tự-kiểm-tra-cho-devops)
26. [Tài liệu chính thức cho DevOps](#26-tài-liệu-chính-thức-cho-devops)

---

# Phần I. Cấu hình C: dựng, chạy và kiểm thử

Phần này kể lại việc đã làm: vì sao lần trước test web bị lỗi, đã đổi gì để nrapp chạy được sau WSO2, cách bật lab chạy nền, cách test bằng tay trên hai web và bằng curl, sự cố đã gặp và giới hạn còn lại. Đọc phần này để **dùng** lab; Phần II (từ mục 13) giải thích WSO2 để **vận hành** nó.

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
| 10 | Cấu hình A: chạy lại `publish-todo-api.sh` thì không lấy được token ("Error while generating new consumer secret", rồi `invalid_client`) | WSO2 4.7.0 bật sẵn chế độ nhiều secret cho một client: secret chỉ hiện một lần, đường cũ `regenerate-secret` bị từ chối | Script dùng đường mới `generate-secret` (commit `ca1f064`, mục 17.2) |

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
| 7 | Mỗi lần khởi động, `apim` in cảnh báo "Automatic encryption key generation failed": WSO2 muốn tự sinh khoá mã hoá rồi ghi vào `deployment.toml`, nhưng file này được gắn đơn lẻ từ máy vào container nên không thay được ("Resource busy"; bỏ `:ro` cũng vậy) | WSO2 chạy không có bộ mã hoá đối xứng. Lab chưa lưu bí mật nào cần mã hoá nên chưa thấy hỏng gì. Lỗi `TodoLabApp` của cấu hình A từng bị nghi do chuyện này; đã kiểm là **không phải** (mục 17.2) | Đặt `[encryption] key` trước lần khởi động đầu, lấy từ biến môi trường `$env{...}`; cách làm đã thử ở mục 17.2, chưa áp vào lab |
| 8 | Cổng 5003 của Todo mở ra máy | Dùng để thử gọi vòng qua WSO2 | Đóng; backend chỉ nhận request từ WSO2 |
| 9 | Mật khẩu lab nằm thẳng trong `compose.yaml`, WSO2 dùng `admin/admin`, CSDL H2 nhúng | Chỉ cho lab | Secret thật, CSDL thật cho WSO2 |
| 10 | Dữ liệu thử của cấu hình A: mỗi lần chạy `smoke-test.sh` tạo thêm một việc "Học WSO2" (đến 8/12/2026 có 6 việc như vậy); API `TodoAPI` và `TodoAPI2` không rõ nguồn | Hiện lẫn trong danh sách | Xoá bằng tay nếu không cần; mình không xoá |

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

- **WSO2 API Manager** (https://apim.docs.wso2.com). Trang này chặn công cụ đọc tự động, nên mình đọc mã nguồn của chính các trang đó trong kho GitHub `wso2/docs-apim`, nhánh `4.7.0`; link dưới trỏ vào kho đó, còn trên trang tài liệu thì tìm theo đúng tên mục:
  - [Third-Party Key Manager Integration](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/api-security/key-management/third-party-key-managers/overview.md): Key Manager bên thứ ba (issuer, JWKS, consumer key claim, tự kiểm JWT), đúng việc của `NrappAuth`.
  - [Passing End User Attributes to the Backend](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/api-gateway/passing-enduser-attributes-to-the-backend-via-api-gateway.md): Backend JWT, khối `[apim.jwt]`.
  - [API Revisions](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/api-design-manage/design/create-api/create-api-revisions.md): revision và deploy.
  - Tài liệu cho triển khai và vận hành: mục 26.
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
| `eb9e33f` | Báo cáo: thêm phần "Thử ngay" |
| `695cfe7` | Bản PDF của báo cáo và script xuất PDF |
| `ca1f064` | `publish-todo-api.sh`: tạo secret bằng `generate-secret` của WSO2 4.7.0 (mục 17.2) |
| `c2ef80b` | HUONG-DAN: cách lấy token mới cho cấu hình A |
| (cuối) | Phần II cho DevOps (mục 13 đến 26), script PDF in được nhiều phần, PDF xuất lại |

Muốn đưa vào `master`: `git checkout master && git merge cau-hinh-c`.

---

# Phần II. WSO2 API Manager cho DevOps: triển khai và vận hành

Phần này dành cho người **dựng và giữ cho WSO2 chạy**: cài đặt, cấu hình, mở cổng, sao lưu, theo dõi, xử lý sự cố, mở rộng. Không cần biết viết API, nhưng nên đọc mục 2.3 trước (JWT, Key Manager, Application, revision).

Mỗi mục đi theo một thứ tự: **vì sao cần biết**, **định nghĩa**, **xem tận mắt trên lab** (lệnh và kết quả thật, chạy ngày 7/12/2026 trên WSO2 API Manager 4.7.0), **chỗ hay nhầm**. Việc lab một máy không thử được (nhiều node, Kubernetes) được ghi rõ là "theo tài liệu", lấy từ tài liệu chính thức bản 4.7.0 (mục 26).

Về đường dẫn: những đường dẫn như `repository/conf/deployment.toml` tính từ thư mục sản phẩm, trong container là `/home/wso2carbon/wso2am-4.7.0/`. Lệnh `docker compose exec apim ...` chạy ở `/home/wso2carbon`, nên trong lệnh phải ghi thêm `wso2am-4.7.0/` ở đầu.

Mới làm quen thì đọc lần lượt từ mục 13. Khi đang vận hành thì tra: cổng ở mục 18, health check và log ở mục 21, mã lỗi ở mục 22, thuật ngữ ở mục 24.

## 13. Bức tranh: WSO2 API Manager gồm những gì

**Vì sao cần biết.** Trong lab, cả WSO2 chạy trong **một** container `apim`. Nhìn từ ngoài là một khối, nhưng bên trong có nhiều thành phần với vai trò khác hẳn nhau. Lên production, các thành phần này thường được tách ra nhiều máy. Không biết thành phần nào làm gì thì không biết tách thế nào, mở cổng nào, sao lưu gì, và lỗi thì xem ở đâu.

### 13.1 Control plane và data plane

Hai khái niệm gốc, gặp ở hầu hết hệ thống mạng và API gateway (Kubernetes, service mesh, router):

- **Control plane** (mặt phẳng điều khiển): nơi con người và công cụ **thay đổi cấu hình**: tạo API, sửa route, đặt giới hạn tốc độ, cấp khoá. Nó **không nằm trên đường đi** của request người dùng.
- **Data plane** (mặt phẳng dữ liệu): nơi **request thật** của người dùng đi qua. Nó thi hành cấu hình mà control plane gửi xuống, nên phải nhanh và chịu tải lớn.

So sánh đời thường: control plane là phòng điều hành đường cao tốc (quyết định giá vé, mở làn nào), data plane là các trạm thu phí (thu vé từng xe theo quy định nhận được).

WSO2 API Manager 4.7.0 chia như sau (theo tài liệu kiến trúc):

| Nhóm | Gồm | Có nằm trên đường đi của request không |
| --- | --- | --- |
| API Control Plane | Publisher, Developer Portal, Service Catalog, Key Manager, Analytics | Không. Riêng Key Manager có khi bị hỏi, khi token không tự kiểm được |
| Data Plane | Gateway (Classic Gateway, bản phân phối tên Universal Gateway) | Có |
| Traffic Manager | Bộ máy giới hạn tốc độ | Gián tiếp: Gateway gửi sự kiện cho nó và nhận lại quyết định chặn |

Hệ quả cho DevOps:
- Data plane cần **nhiều bản** và **mở ra Internet**. Control plane chỉ cần 1 đến 2 bản và **chỉ mở cho nội bộ**.
- Gateway giữ API, Application, subscription trong **bộ nhớ** và cập nhật khi nhận sự kiện (mục 13.4). Suy ra từ kiến trúc (lab một node không thử được): control plane tạm ngừng thì Gateway đang chạy vẫn phục vụ được request mang JWT tự kiểm được, chỉ là không đổi được cấu hình; còn Gateway **mới** bật lên thì không lấy được API về.

### 13.2 Từng thành phần: định nghĩa và vị trí trong lab

| Thành phần | Định nghĩa | Trong lab |
| --- | --- | --- |
| **Publisher** | Cổng web cho người làm API: tạo, viết tài liệu, gắn bảo mật, thử, đánh phiên bản, phát hành API | https://localhost:9443/publisher, REST `/api/am/publisher/v4` |
| **Developer Portal** (DevPortal) | Cổng web cho người **dùng** API: tự đăng ký, tìm API, tạo Application, subscribe, lấy khoá | `/devportal`, REST `/api/am/devportal/v3` |
| **Admin Portal** | Cổng web cho quản trị: Key Manager, chính sách giới hạn tốc độ, môi trường Gateway | `/admin`, REST `/api/am/admin/v4` |
| **Service Catalog** | Danh bạ dịch vụ backend, để tạo API thẳng từ dịch vụ đã đăng ký | REST `/api/am/service-catalog/v1`. Lab không dùng |
| **Key Manager** | Nơi cấp và kiểm token (STS, Security Token Service): cấp token cho Application, thu hồi token, kiểm scope | Có sẵn Resident Key Manager (`/oauth2/token`, `/oauth2/jwks`). Cấu hình C thêm Key Manager ngoài `NrappAuth` |
| **Gateway** | Điểm vào của mọi request API: kiểm token và subscription, giới hạn tốc độ, chuyển tiếp xuống backend | Cổng 8280 (HTTP), 8243 (HTTPS) |
| **Traffic Manager** | Bộ máy giới hạn tốc độ: nhận sự kiện "vừa có request" từ Gateway, đếm theo chính sách, gửi lại quyết định chặn | Nhận ở 9611, 9711; gửi quyết định qua 5672 |
| **Event Hub** | Phần của control plane báo cho Gateway biết có thay đổi (API, Application, subscription, Key Manager) và cho Gateway kéo cấu hình về | Sự kiện qua 5672; API nội bộ `/internal/data/v1` |
| **Message broker** | Bộ chuyển tin nội bộ (JMS chạy trên giao thức AMQP) mà Event Hub và Traffic Manager dùng để phát tin cho Gateway | 5672, 8672 (có TLS); dữ liệu ở `WSO2MB_DB` |
| **Analytics** | Thống kê lưu lượng API, gửi sang hệ thống ngoài | Tắt: `[apim.analytics] enable = false` |
| **apictl** | Công cụ dòng lệnh: xuất, nhập API giữa các môi trường | Lab không dùng, mà gọi REST bằng curl (mục 19.4) |

Mọi thành phần chạy trên nền **Carbon**, khung chung của các sản phẩm WSO2. Vì vậy log và biến môi trường hay có chữ Carbon: `WSO2 Carbon started in 77 sec`, `CARBON_HOME`, và tenant mặc định tên `carbon.super`.

### 13.3 Một request đi qua Gateway

Gateway của WSO2 dựa trên **Synapse**, bộ máy chuyển tiếp tin nhắn gốc của Apache. Khi deploy, mỗi API được dịch thành một cấu hình Synapse gồm: các **resource** (route), một chuỗi **handler** chạy cho mọi request, và các **endpoint** (địa chỉ backend). Gateway có REST API riêng để xem cấu hình đó:

```bash
curl -ks -u admin:admin "https://localhost:9443/api/am/gateway/v2/api-artifact?apiName=NrappTodoAPI&version=1.0.0"
```

Kết quả thật (rút gọn): API tên `prod--NrappTodoAPI`, context `/api/todo/1.0.0`, 13 resource, và 7 handler theo đúng thứ tự:

```text
org.wso2.carbon.apimgt.gateway.handlers.common.APIMgtLatencyStatsHandler
org.wso2.carbon.apimgt.gateway.handlers.security.CORSRequestHandler
org.wso2.carbon.apimgt.gateway.handlers.common.APIStatusHandler
org.wso2.carbon.apimgt.gateway.handlers.security.APIAuthenticationHandler
org.wso2.carbon.apimgt.gateway.handlers.throttling.ThrottleHandler
org.wso2.carbon.apimgt.gateway.handlers.analytics.APIMgtGoogleAnalyticsTrackingHandler
org.wso2.carbon.apimgt.gateway.handlers.ext.APIManagerExtensionHandler
```

Đọc từ trên xuống là đường đi của một request:

| # | Handler | Làm gì | Khi chặn thì trả |
| --- | --- | --- | --- |
| 1 | LatencyStats | Ghi mốc thời gian, để tách thời gian ở Gateway và thời gian ở backend | |
| 2 | CORSRequest | Trả lời request `OPTIONS` của trình duyệt, thêm header CORS. Lab để `allow_origins = "*"` | |
| 3 | APIStatus | API đang ở trạng thái BLOCKED thì chặn ngay, trước cả bước kiểm token | 503, mã `700700` "API blocked" (mục 19.2) |
| 4 | APIAuthentication | Kiểm thông tin xác thực (OAuth2 token, Basic, API key, mTLS), chọn Key Manager theo claim `iss`, kiểm subscription trong bộ nhớ | 401, 403, mã `9009xx` (mục 22.1) |
| 5 | Throttle | Request thuộc khoá đang bị chặn thì từ chối; gửi sự kiện "vừa có request" cho Traffic Manager | 429, mã `9008xx` (mục 20.3) |
| 6 | GoogleAnalyticsTracking | Gửi số liệu sang Google Analytics nếu được bật. Lab không bật | |
| 7 | ManagerExtension | Chạy mediation tuỳ biến gắn vào API (đổi header, đổi body...) | |

Qua 7 handler, request vào **inSequence** của resource: chọn endpoint production hay sandbox theo loại khoá, rồi gửi đi. Endpoint thật của `NrappTodoAPI`, xem bằng `GET /api/am/gateway/v2/end-points?apiName=NrappTodoAPI&version=1.0.0`:

```text
NrappTodoAPI--v1.0.0_APIproductionEndpoint  ->  http://todo:5003/api/todo
NrappTodoAPI--v1.0.0_APIsandboxEndpoint     ->  http://todo:5003/api/todo
```

Response từ backend đi ngược qua **outSequence** rồi về client.

**Hay nhầm.** Lỗi 401, 403, 429 do **Gateway** trả thì backend chưa hề nhận request. Muốn chắc, bật log API (mục 21.3): request bị Gateway chặn chỉ có dòng `REQUEST_IN` rồi `RESPONSE_OUT`, không có `REQUEST_OUT` (đi xuống backend).

### 13.4 Một thay đổi đi từ Publisher tới Gateway

1. Publisher lưu API vào CSDL `WSO2AM_DB`. Đây là bản "Current API", **chưa** ảnh hưởng Gateway.
2. Tạo **revision**: ảnh chụp cố định của API (mục 19.1).
3. Deploy revision lên một **môi trường Gateway** (gateway environment). Lab có một môi trường tên `Default`.
4. Event Hub phát sự kiện qua JMS. Gateway nào được gắn nhãn `Default` thì nhận.
5. Gateway gọi API nội bộ của control plane để kéo cấu hình API về, dịch thành cấu hình Synapse **trong bộ nhớ**, rồi báo lại trạng thái deploy.
6. Từ lúc đó, request mới dùng cấu hình mới.

Trong lab, Gateway và control plane cùng một tiến trình, nhưng vẫn nói chuyện với nhau bằng HTTP như hai máy riêng. Log truy cập (`http_access_*.log`) ghi lại các lần gọi đó:

```text
GET  /internal/data/v1/runtime-artifacts?gatewayLabel=RGVmYXVsdA&type=Synapse                 <- lúc khởi động: lấy mọi API
GET  /internal/data/v1/runtime-artifacts?apiId=4ef92eaa-...&gatewayLabel=RGVmYXVsdA&type=Synapse  <- sau một lần deploy
POST /internal/data/v1/notify-api-deployment-status                                          <- báo lại: đã deploy
POST /internal/data/v1/notify-gateway                                                        <- báo "còn sống", 30 giây một lần
```

`RGVmYXVsdA` là chữ `Default` mã hoá base64 (thử `echo RGVmYXVsdA== | base64 -d`). Đếm trong log từ lúc lab chạy: mỗi lần khởi động, Gateway kéo về khoảng 20 loại dữ liệu (`apis`, `subscriptions`, `applications`, `keymanagers`, `scopes`, `revokedjwt`, các loại chính sách...), tức là dựng lại toàn bộ bộ nhớ từ control plane.

Log của control plane khi deploy (trích `wso2carbon.log`):

```text
INFO {org.wso2.carbon.apimgt.impl.APIProviderImpl} - Deploying API revision: 11be3a9d-... to 1 environments
INFO {org.wso2.carbon.apimgt.impl.APIGatewayManager} - Deploying API: NrappAuthAPI version: 1.0.0 to tenant: carbon.super
```

**Hay nhầm.** Bước 4 và 5 diễn ra **sau** khi Publisher đã báo thành công. Script gọi API ngay sau lệnh deploy có thể nhận 404 vì Gateway chưa kéo xong cấu hình (sự cố 7 ở mục 8). Cách chờ đúng ở mục 19.3.

---

## 14. Triển khai: bản phân phối và mô hình

**Vì sao cần biết.** "Cài WSO2" có nhiều cách: một node chạy tất cả, hay tách control plane, Gateway, Traffic Manager ra các máy riêng. Chọn sai thì hoặc tốn tài nguyên vô ích, hoặc không chịu được tải, hoặc một máy hỏng là cả hệ thống dừng.

### 14.1 Bản phân phối và image

**Bản phân phối** (distribution) là một gói phần mềm tải về và chạy được. Từ 4.5.0, WSO2 API Manager có bốn bản:

| Bản phân phối | Chạy những gì | Image trên Docker Hub |
| --- | --- | --- |
| All-in-one (WSO2 API Manager) | Tất cả: control plane, Key Manager, Gateway, Traffic Manager | `wso2/wso2am:4.7.0` (lab dùng) |
| API Control Plane (ACP) | Publisher, DevPortal, Admin, Key Manager, Event Hub | `wso2/wso2am-acp:4.7.0` |
| Classic Gateway (Universal) | Chỉ Gateway | `wso2/wso2am-universal-gw:4.7.0` |
| Traffic Manager | Chỉ Traffic Manager | `wso2/wso2am-tm:4.7.0` |

Theo tài liệu Kubernetes của 4.7.0: image trên Docker Hub đóng gói bản phát hành gốc (GA), hợp cho thử nghiệm và phát triển. Image ở registry riêng của WSO2 (`registry.wso2.com/wso2-apim/am-acp:4.7.0.0`...) có thêm các bản vá (WSO2 Updates) và cần gói hỗ trợ trả phí.

**Hay nhầm.** Tài liệu cũ và nhiều bài trên mạng hướng dẫn chạy một bản all-in-one với `-Dprofile=gateway-worker` để thành Gateway. **Từ 4.5.0 không còn hỗ trợ cách này**: phải dùng bản phân phối riêng (tài liệu nâng cấp, mục "Upgrade WSO2 API Manager"). Image all-in-one 4.7.0 vẫn còn sót thư mục và mẫu cấu hình của profile, đừng vì thế mà dùng.

### 14.2 Bảy mô hình triển khai

**Mô hình triển khai** (deployment pattern) là cách xếp các thành phần lên các node. Theo tài liệu, mô hình không phụ thuộc hạ tầng: dùng được trên máy ảo hay Kubernetes như nhau.

| Mô hình | Gồm | Dùng khi |
| --- | --- | --- |
| 0. Single node | 1 node all-in-one | Phát triển, thử nghiệm, học. **Không dùng cho production**: hỏng một node là dừng hết. **Lab đang ở mô hình này** |
| 1. All-in-one HA | 2 node all-in-one trở lên, chạy song song (active-active) sau bộ cân bằng tải | Production nhỏ, tải thấp đến vừa, cần chịu được một node hỏng |
| 2. Simple scalable | Control plane all-in-one + các Gateway riêng | Lưu lượng API là nút thắt; muốn tăng Gateway độc lập |
| 3. Distributed (khuyên dùng) | ACP + Traffic Manager + Gateway, mỗi loại một lớp riêng | Production lưu lượng lớn: tăng từng lớp, lỗi lớp này không kéo lớp kia |
| 4. Fully distributed | Như 3, tách thêm Key Manager | Hệ thống lớn, yêu cầu bảo mật cao, nối với IAM tập trung |
| 5. Simple scalable + Key Manager riêng | Như 2, tách thêm Key Manager | Cần tăng Gateway và cách ly Key Manager |
| 6. WSO2 Identity Server làm Key Manager | All-in-one + WSO2 Identity Server | Dùng WSO2 IS làm nơi cấp token |

Ngoài ra có mô hình **nhiều trung tâm dữ liệu** (multi-datacenter): mỗi vùng một bộ đầy đủ chạy song song (active-active), hoặc một vùng giữ control plane còn các vùng khác chỉ có Gateway (active-passive với control plane tập trung).

Cấu hình C của lab dùng Auth của nrapp làm Key Manager ngoài, nên về ý tưởng gần mô hình 6 (Key Manager nằm ngoài WSO2), nhưng vẫn chạy trên một node.

### 14.3 Các node nói chuyện với nhau qua đâu

Mô hình 3 (khuyên dùng cho production), vẽ theo cấu hình mẫu trong tài liệu:

```text
                 Internet
                    │ HTTPS 443
             ┌──────▼───────┐
             │ Cân bằng tải │──────────────────────────────┐
             └──────┬───────┘                              │ chỉ mạng nội bộ / VPN
                    │ 8243                                 │ 9443 (Publisher, DevPortal, Admin, REST)
   ┌────────────────▼───────────────┐            ┌─────────▼──────────────────┐
   │ Gateway 1..n (Universal GW)    │── 9443 ───>│ API Control Plane 1..2     │
   │  kiểm token, chặn, chuyển tiếp │  kéo API,  │  Publisher, DevPortal,     │
   │                                │  Key Mgr   │  Admin, Key Manager,       │
   │                                │<── 5672 ───│  Event Hub (phát sự kiện)  │
   │                                │  sự kiện   └─────────┬──────────────────┘
   │                                │                      │ JDBC
   │                                │── 9611/9711 ─┐ ┌─────▼──────────────────┐
   │                                │<── 5672 ─────┤ │ CSDL: apim_db,         │
   └────────────────┬───────────────┘  quyết định  │ │ shared_db              │
                    │ HTTP(S)          chặn        │ └─────▲──────────────────┘
                    ▼                    ┌─────────▼─────┐ │
                 Backend                 │ Traffic Mgr   │─┘
                                         └───────────────┘
```

Gateway khai báo các đường nối này trong `deployment.toml` của nó. Cấu hình mẫu cho Gateway trong tài liệu (mô hình 2, control plane tên `cp.example`), chú thích từng dòng:

```toml
[apim.key_manager]
service_url = "https://cp.example:9443/services/"          # hỏi Key Manager (token không tự kiểm được)

[apim.event_hub]
enable = true
service_url = "https://cp.example:9443/services/"          # API nội bộ để kéo API, subscription...
event_listening_endpoints = ["tcp://cp.example:5672"]      # nghe sự kiện thay đổi (JMS)

[apim.throttling]
throttle_decision_endpoints = ["tcp://cp.example:5672"]    # nghe quyết định chặn

[[apim.throttling.url_group]]
traffic_manager_urls = ["tcp://cp.example:9611"]           # gửi sự kiện "vừa có request"
traffic_manager_auth_urls = ["ssl://cp.example:9711"]      # cổng xác thực của kênh trên

[apim.sync_runtime_artifacts.gateway]
gateway_labels = ["Default"]                               # Gateway này nhận API của môi trường nào
```

Lab không có các khối này vì Gateway và control plane cùng một node: giá trị mặc định đã trỏ về chính nó.

**Hay nhầm.** `gateway_labels` của Gateway phải trùng tên môi trường Gateway khai báo ở control plane (`[[apim.gateway.environment]] name = "Default"`). Sai một chữ là Gateway khởi động bình thường nhưng **không có API nào**, và mọi request nhận 404.

### 14.4 Lab đang chạy WSO2 thế nào

Đọc khối `apim` trong [compose.yaml](compose.yaml) (rút gọn, bỏ chú thích) bằng con mắt DevOps:

```yaml
apim:
  image: wso2/wso2am:4.7.0
  volumes:
    - ./apim/deployment.toml:/home/wso2carbon/wso2am-4.7.0/repository/conf/deployment.toml:ro
    - apim-db:/home/wso2carbon/wso2am-4.7.0/repository/database
  environment:
    JAVA_OPTS: "-Xms512m -Xmx1536m"
  mem_limit: 3g
  ports: ["127.0.0.1:9443:9443", "127.0.0.1:8243:8243", "127.0.0.1:8280:8280"]
  healthcheck:
    test: ["CMD-SHELL", "curl -fs http://localhost:9763/services/Version >/dev/null"]
```

| Dòng | Ý nghĩa | Nhận xét |
| --- | --- | --- |
| `deployment.toml:ro` | Gắn **một file** cấu hình từ git vào thẳng chỗ của sản phẩm, chỉ đọc | Gây cảnh báo khoá mã hoá ở mục 17.2 |
| `apim-db` | Volume chứa CSDL H2 và chỉ mục tìm kiếm | Mọi trạng thái cần giữ nằm ở đây (mục 16) |
| `JAVA_OPTS` | Bộ nhớ heap của JVM: khởi đầu 512 MB, tối đa 1536 MB | Xem dưới |
| `mem_limit: 3g` | Giới hạn bộ nhớ của cả container | Heap + metaspace + bộ nhớ ngoài heap + tiến trình phụ phải lọt trong 3 GB |
| `127.0.0.1:...` | Chỉ mở 3 cổng, chỉ trên máy này | Trong container WSO2 mở 17 cổng (mục 18) |
| `healthcheck` | Docker coi container khoẻ khi `/services/Version` trả lời | Đây là kiểm tra "còn sống", chưa phải "sẵn sàng" (mục 21.1) |

Số liệu đo trên lab:

```text
$ docker compose logs apim | grep "Using Java memory\|Carbon started"
apim-1  | Using Java memory options: -Xms256m -Xmx1024m
apim-1  | INFO - StartupFinalizerServiceComponent WSO2 Carbon started in 77 sec

$ docker compose exec apim ps -o pid,rss,args -C java     (rút gọn)
   59  138384 java -Xms512m -Xmx1536m -Xms128m -Xmx256m ... -Dapp.name=runtime-diagnostics ...
  105 1800160 java ... -Xms256m -Xmx1024m -XX:+HeapDumpOnOutOfMemoryError
                  -XX:HeapDumpPath=.../repository/logs/heap-dump.hprof -Xms512m -Xmx1536m ...

$ docker stats --no-stream
wso2-lab-apim-1   1.836GiB / 3GiB
```

Đọc kết quả:
- **Khởi động mất khoảng 77 giây.** Khi hai WSO2 khởi động cùng lúc trên máy này (thí nghiệm ở mục 17.2), mỗi cái mất khoảng 140 giây. Probe sức khoẻ phải chờ đủ lâu (lab đặt `start_period: 60s`, thử lại 40 lần, mỗi lần 15 giây).
- **Dòng `-Xms256m -Xmx1024m` là mặc định của `api-manager.sh`.** `JAVA_OPTS` được nối vào **sau**, mà JVM lấy giá trị **cuối cùng** của mỗi cờ, nên heap thật là 512 MB đến 1536 MB.
- **Có hai tiến trình Java.** Ngoài server (pid 105) còn công cụ chẩn đoán `runtime-diagnostics` (pid 59, heap tối đa 256 MB) chạy kèm. Khi tính `mem_limit` phải cộng cả nó.
- **JVM tự ghi heap dump khi hết bộ nhớ** vào `repository/logs/heap-dump.hprof`. Thư mục log nằm trong filesystem của container, không trong volume: container bị tạo lại là mất file này (mục 21.2).

Cách image khởi động (đọc file `/home/wso2carbon/docker-entrypoint.sh` trong container):
- Có gì trong `/home/wso2carbon/wso2-config-volume/` thì **chép đè** vào thư mục sản phẩm; tương tự với `wso2-artifact-volume/`. Đây là chỗ WSO2 dành sẵn để đưa cấu hình vào container: gắn `deployment.toml` vào `wso2-config-volume/repository/conf/` thì sản phẩm nhận một **bản sao ghi được**, thay vì gắn đè lên chính file của sản phẩm như lab.
- Thư mục `executionplans` và `synapse-configs` mà trống thì chép lại bản mặc định.
- Nhận tín hiệu SIGTERM (`docker stop`, Kubernetes xoá pod) thì gọi `api-manager.sh stop` để tắt êm, không giết ngang.

---

## 15. Cấu hình: deployment.toml

### 15.1 Một file toml sinh ra nhiều file XML

**Định nghĩa.** `repository/conf/deployment.toml` là file cấu hình **duy nhất** bạn sửa. Mỗi lần khởi động, bộ chuyển cấu hình (config mapper, `lib/config-mapper-*.jar`) đọc toml, trộn với giá trị mặc định trong `repository/resources/conf/default.json`, rồi điền vào các mẫu `repository/resources/conf/templates/**/*.j2` để **sinh lại** các file XML mà sản phẩm thật sự đọc: `api-manager.xml`, `carbon.xml`, `user-mgt.xml`...

Xem tận mắt trên lab: khối `[apim.jwt] enable = true` trong [apim/deployment.toml](apim/deployment.toml) trở thành dòng XML này, và file XML có giờ sửa đúng lúc khởi động:

```text
$ docker compose exec apim grep -A2 "<JWTConfiguration>" wso2am-4.7.0/repository/conf/api-manager.xml
    <JWTConfiguration>
        <!-- Enable/Disable JWT generation. Default is false. -->
        <EnableJWTGeneration>true</EnableJWTGeneration>

$ docker compose exec -w /home/wso2carbon/wso2am-4.7.0/repository/conf apim \
    ls -l --time-style=+%H:%M:%S deployment.toml api-manager.xml
-rw-r--r-- 1 wso2carbon wso2   61045 12:03:09 api-manager.xml     <- sinh lại lúc khởi động
-rwxr-xr-x 1 ubuntu     ubuntu 10088 11:39:58 deployment.toml     <- file gắn từ git
```

Ba quy tắc rút ra:
1. **Không sửa file XML.** Lần khởi động sau nó bị sinh lại từ toml, mọi sửa đổi mất sạch.
2. **Sửa toml xong phải khởi động lại** thì mới có hiệu lực. Trong lab: `docker compose up -d --force-recreate apim`.
3. **Toml có biến.** Bộ chuyển cấu hình hiểu `$env{TEN_BIEN}` (lấy từ biến môi trường), `$sys{ten.thuoc.tinh}` (thuộc tính JVM) và `$secret{bi_danh}` (mật khẩu đã mã hoá, mục 15.3). Đã kiểm: ba chuỗi này có trong lớp `ReferenceResolver` của `config-mapper-1.0.26.jar`. Nhờ vậy một file toml dùng chung được cho nhiều môi trường, phần khác nhau đưa vào bằng biến môi trường.

### 15.2 Các khối cấu hình cần biết

| Khối | Dùng để | Giá trị trong lab |
| --- | --- | --- |
| `[server]` | `hostname` (tên miền mà portal và URL sinh ra dùng), `offset` (cộng thêm vào mọi cổng khi chạy nhiều bản trên một máy) | `hostname = "localhost"` |
| `[super_admin]` | Tài khoản quản trị tạo lúc khởi động đầu | `admin` / `admin` |
| `[database.apim_db]`, `[database.shared_db]` | Hai CSDL chính (mục 16) | H2 nhúng, file trong volume |
| `[keystore.tls]`, `[keystore.primary]`, `[truststore]` | Khoá và chứng chỉ (mục 17.1) | `wso2carbon.jks`, mật khẩu `wso2carbon` |
| `[encryption]` | Khoá mã hoá đối xứng (mục 17.2) | **Không có**, nên có cảnh báo |
| `[[apim.gateway.environment]]` | Khai báo môi trường Gateway mà Publisher deploy lên được | `Default`, kiểu `hybrid` |
| `[apim.sync_runtime_artifacts.gateway]` | Gateway này nhận API của môi trường nào | `gateway_labels = ["Default"]` |
| `[apim.key_manager]`, `[apim.event_hub]`, `[apim.throttling]` | Đường nối giữa các node (mục 14.3) | Mặc định, trỏ về chính nó |
| `[apim.cors]` | CORS ở Gateway | `allow_origins = "*"` (nên thu hẹp khi làm thật) |
| `[apim.analytics]` | Gửi số liệu lưu lượng ra ngoài | `enable = false` |
| `[apim.jwt]` | Backend JWT `X-JWT-Assertion` | Lab bật (mục 2.3) |
| `[indexing]` | Chỗ để chỉ mục tìm kiếm của Publisher | Lab đưa vào volume (mục 3.7) |
| `[oauth.token_cleanup]` | Dọn token cũ (mục 21.6) | Mặc định: bật |

### 15.3 Không để mật khẩu dạng chữ thường

Toml của lab ghi mật khẩu thẳng (`admin`, `wso2carbon`). Ai đọc được file là có mật khẩu. WSO2 có **Secure Vault** để thay mật khẩu bằng bí danh (theo tài liệu "Working with Encrypted Passwords"):

```toml
[super_admin]
password = "$secret{admin_password}"     # chỉ còn bí danh

[secrets]
admin_password = "[admin]"               # giá trị thật để trong ngoặc vuông, cipher tool sẽ mã hoá
```

Rồi chạy `bin/ciphertool.sh -Dconfigure`: công cụ mã hoá giá trị trong `[secrets]` bằng keystore và **ghi đè lại** `deployment.toml`. Khi khởi động, server cần mật khẩu keystore để giải mã: gõ tay, hoặc để trong file `password-tmp` (tự xoá sau khi đọc).

**Hay nhầm.** Vì cipher tool ghi đè lên `deployment.toml`, cách lab gắn một file chỉ-đọc vào thẳng chỗ của sản phẩm sẽ làm nó hỏng (cùng lý do với mục 17.2). Trên Docker hay Kubernetes, thường chạy cipher tool một lần ở máy build rồi gắn file đã mã hoá vào, hoặc đưa bí mật vào bằng `$env{...}` từ Secret của Kubernetes.

---

## 16. Dữ liệu và trạng thái

**Vì sao cần biết.** Câu hỏi đầu tiên khi vận hành bất kỳ hệ thống nào: **trạng thái nằm ở đâu**. Biết thì mới biết sao lưu gì, node nào thay được thoải mái, node nào phải giữ.

### 16.1 Cái gì nằm ở đâu

Tài liệu "Backup and Recovery" viết: sản phẩm WSO2 không giữ dữ liệu trong filesystem; mặc định filesystem chỉ có log, còn dữ liệu nằm trong CSDL và thư mục `repository`. Trong lab:

```text
$ docker compose exec apim ls -l wso2am-4.7.0/repository/database/      (rút gọn, chú thích bên phải)
-rw-r--r-- 7094272 WSO2AM_DB.mv.db         API, Application, subscription, revision, chính sách, token...
-rw-r--r-- 2998272 WSO2SHARED_DB.mv.db     người dùng (bảng UM_*), registry (bảng REG_*)
-rw-r--r--  262144 WSO2MB_DB.mv.db         hàng đợi của message broker
-rw-r--r--  163840 WSO2CARBON_DB.mv.db     dữ liệu cục bộ của riêng node này
-rw-r--r--   24576 WSO2METRICS_DB.mv.db    số liệu đo; không đổi từ lúc build image (23/4/2026)
drwxr-xr-x         solr-data/              chỉ mục tìm kiếm của Publisher, DevPortal (mục 3.7)
```

| Dữ liệu | Ở đâu trong lab | Mất thì sao | Cách giữ khi làm thật |
| --- | --- | --- | --- |
| `apim_db` (`WSO2AM_DB`) | Volume `apim-db` | Mất toàn bộ API, Application, subscription | CSDL thật (MySQL, PostgreSQL, Oracle, MSSQL...), sao lưu định kỳ |
| `shared_db` (`WSO2SHARED_DB`) | Volume `apim-db` | Mất người dùng, vai trò, registry | Như trên |
| Chỉ mục tìm kiếm | Volume `apim-db` (sau sửa ở mục 3.7) | Portal không liệt kê được API cho tới khi index lại | Index lại được từ CSDL |
| `deployment.toml` | Git: [apim/deployment.toml](apim/deployment.toml) | Không khởi động đúng được | Git, cộng bí mật để riêng |
| Keystore, truststore | Có sẵn trong image | Token cũ không kiểm được, HTTPS đổi chứng chỉ | Kho bí mật (Vault, Secret của Kubernetes) |
| Log | Filesystem của container | Mất khi tạo lại container | Đẩy ra hệ thống log tập trung |
| Cấu hình API trong Gateway | Chỉ trong bộ nhớ | Không sao: khởi động lại thì kéo về từ control plane | Không cần giữ |

Theo tài liệu "Deployment Patterns": control plane và Traffic Manager dùng cả `apim_db` lẫn `shared_db`; Gateway **không** dùng `apim_db`, chỉ cần `shared_db` trong vài trường hợp (nhiều tenant), nhưng vẫn phải khai báo registry và user store. H2 nhúng **không** được hỗ trợ cho mô hình phân tán (tài liệu Kubernetes mô hình 3: "H2 is not supported").

### 16.2 Gateway không giữ trạng thái

**Stateless** (không trạng thái) nghĩa là xoá node đi, dựng node mới từ cùng image và cấu hình, thì node mới làm việc y như cũ, không cần chép dữ liệu gì từ node cũ. Kiểm trên lab:

```text
$ docker compose exec apim ls wso2am-4.7.0/repository/deployment/server/synapse-configs/default/api/
_OpenService_.xml                              <- không có file nào của 5 API

$ curl -ks -u admin:admin https://localhost:9443/api/am/gateway/v2/apis      (rút gọn)
{"count":5,"list":[{"name":"NrappAuthAPI","context":"/api/auth/1.0.0",...},
  {"name":"NrappUserAPI",...},{"name":"NrappTodoAPI",...},{"name":"TodoAPI2",...},{"name":"TodoAPI",...}]}
```

Gateway đang phục vụ 5 API nhưng trên đĩa không có file nào của chúng: tất cả nằm trong bộ nhớ, kéo từ control plane lúc khởi động (mục 13.4). Hệ quả:
- Tăng, giảm số Gateway thoải mái; không sao lưu Gateway.
- Gateway mới cần control plane còn sống để lấy API. Tài liệu khuyên bật Gateway lần lượt, mỗi đợt không quá 10, để control plane không quá tải (mục 23.1).

### 16.3 Sao lưu và khôi phục

Theo tài liệu "Backup and Recovery":
- **Sao lưu CSDL**: mọi CSDL khai báo trong cấu hình nguồn dữ liệu (`repository/conf/datasources/`), bằng công cụ của chính hệ quản trị CSDL.
- **Sao lưu thư mục sản phẩm một lần**, lúc server sẵn sàng lên production (cấu hình, phần mở rộng). Với container, image và git đã đóng vai trò này.
- Xác định **RPO** (Recovery Point Objective: chấp nhận mất tối đa bao nhiêu dữ liệu, quyết định tần suất sao lưu; RPO một ngày thì sao lưu hằng ngày) và **RTO** (Recovery Time Objective: mất bao lâu để khôi phục xong).
- **Diễn tập khôi phục định kỳ.** Bản sao lưu chưa từng khôi phục thử thì chưa chắc dùng được.

**Diễn tập trên lab** (chưa chạy; dừng WSO2 khoảng 2 phút). CSDL H2 là file đang mở, chép khi server đang chạy có thể ra bản hỏng, nên dừng trước:

```bash
docker compose stop apim
docker run --rm -v wso2-lab_apim-db:/du-lieu:ro -v "$PWD":/sao-luu alpine \
  tar czf /sao-luu/apim-db-$(date +%F).tgz -C /du-lieu .
docker compose start apim
```

Khôi phục thử vào một volume **mới** rồi bật một WSO2 khác trên đó, để không đụng volume đang dùng. Với CSDL thật thì dùng công cụ của nó (`pg_dump`, `mysqldump`, sao lưu theo thời điểm của dịch vụ đám mây) và không phải dừng WSO2.

---

## 17. Khoá, chứng chỉ và mã hoá

**Vì sao cần biết.** Ba thứ hay bị gọi chung là "khoá": keystore, truststore và khoá mã hoá. Chúng làm ba việc khác nhau, thay sai cái nào thì hỏng chỗ đó. Và trong cài đặt mặc định, cả ba đều là bí mật **ai cũng có**: chúng nằm sẵn trong bản WSO2 mà ai cũng tải về được.

### 17.1 Keystore và truststore

- **Keystore**: file chứa **khoá riêng** (private key) cùng chứng chỉ của chính mình. Dùng để chứng minh "mình là mình": ký token, làm HTTPS.
- **Truststore**: file chứa **chứng chỉ của bên khác** mà mình tin. Dùng khi mình gọi ra ngoài qua HTTPS (backend, Key Manager ngoài) để kiểm bên kia có đúng là họ không.
- **JKS** (Java KeyStore) là định dạng file keystore của Java.

WSO2 dùng các keystore sau (theo tài liệu "Configuring Keystores"):

| Keystore | Khai báo trong toml | Dùng để | Mặc định |
| --- | --- | --- | --- |
| Primary | `[keystore.primary]` | Ký JWT: token do Resident Key Manager cấp, Backend JWT `X-JWT-Assertion` | `wso2carbon.jks` |
| TLS | `[keystore.tls]` | Chứng chỉ HTTPS của 9443, 8243 và các kênh TLS nội bộ | `wso2carbon.jks` |
| Internal | `[keystore.internal]` | Chỉ dùng khi chọn mã hoá bất đối xứng | `wso2carbon.jks` |
| Truststore | `[truststore]` | Danh sách chứng chỉ được tin | `client-truststore.jks` |

Mật khẩu mặc định của tất cả là `wso2carbon`. Tài liệu yêu cầu mật khẩu của khoá trùng mật khẩu của keystore chứa nó.

Xem chứng chỉ HTTPS mà lab đang dùng:

```text
$ echo | openssl s_client -connect localhost:9443 2>/dev/null | openssl x509 -noout -subject -issuer -dates
subject=C = US, ST = CA, L = Mountain View, O = WSO2, OU = WSO2, CN = localhost
issuer=C = US, ST = CA, L = Mountain View, O = WSO2, OU = WSO2, CN = localhost
notBefore=Mar  4 08:00:24 2026 GMT
notAfter=Jun  6 08:00:24 2028 GMT
```

Đọc kết quả:
- `subject` trùng `issuer`: chứng chỉ **tự ký**, không trình duyệt nào tin. Đó là lý do các service của lab phải tắt kiểm TLS khi gọi WSO2 (mục 9).
- `CN = localhost`: chỉ khớp tên `localhost`.
- Hết hạn ngày 6/6/2028. Chứng chỉ hết hạn là nguyên nhân sự cố kinh điển; nên có cảnh báo trước vài tuần.
- Khoá riêng đi kèm chứng chỉ này nằm trong mọi bản WSO2 tải về. Để mặc định thì ai cũng ký được JWT "do WSO2 của bạn ký", và backend tin `X-JWT-Assertion` sẽ tin luôn token giả đó.

Khi làm thật: tạo keystore riêng cho primary và TLS; chứng chỉ TLS do CA cấp, đúng tên miền; thêm chứng chỉ của backend và Key Manager ngoài vào truststore. Đổi khoá primary thì mọi JWT cũ không còn kiểm được, và backend đang nhớ (cache) JWKS cũ của WSO2 phải tải lại.

### 17.2 Khoá mã hoá đối xứng: chuyện thật của lab

**Định nghĩa.** Mã hoá đối xứng dùng **một** khoá cho cả mã hoá và giải mã. Từ 4.7.0, WSO2 mặc định dùng AES-256 (`AES/GCM/NoPadding`) để mã hoá dữ liệu nhạy cảm **trước khi ghi vào CSDL**: mật khẩu của backend, secret của Key Manager và Gateway, secret trong policy, token (khi bật mã hoá token), mật khẩu user store, API key của AI API. Khoá đặt trong toml:

```toml
[encryption]
key = "<64 ký tự hex, sinh bằng: openssl rand -hex 32>"
```

Quy tắc (theo tài liệu "Symmetric Encryption" và tài liệu Kubernetes của 4.7.0):
1. Đặt khoá **trước lần khởi động đầu tiên**. Đổi về sau thì phải chạy công cụ xoay khoá (key rotation) để mã hoá lại dữ liệu cũ.
2. **Mọi node dùng đúng một khoá.** Khác khoá thì node này không giải mã được dữ liệu node kia ghi.
3. Không đặt khoá thì lúc khởi động WSO2 tự sinh khoá ngẫu nhiên và ghi vào `deployment.toml`. Tài liệu cấm dựa vào cách này khi có nhiều node: mỗi node sẽ tự sinh một khoá khác nhau.
4. Tài liệu Kubernetes ghi thẳng: "Encryption key is mandatory" (bắt buộc có khoá).

**Chuyện thật của lab.** Mỗi lần `apim` khởi động, log in ra:

```text
##################################  ALERT  ##################################
[ERROR]: Automatic encryption key generation failed.
No encryption key was added to deployment.toml at /home/wso2carbon/wso2am-4.7.0/repository/conf/deployment.toml.
Please add [encryption] key manually and follow the guidelines in the documentation for a safe production deployment.
#############################################################################

java.nio.file.FileSystemException: .../deployment.toml17883092043945207203.tmp -> .../deployment.toml: Device or resource busy
```

và trong `wso2carbon.log`:

```text
INFO {org.wso2.carbon.crypto.provider.internal.DefaultCryptoProviderComponent} - 'CryptoService.Secret' property has not
been set. 'org.wso2.carbon.crypto.provider.SymmetricKeyInternalCryptoProvider' won't be registered as an internal crypto
provider. Please set the secret if the provider needs to be registered.
```

Đọc từng dòng:
- Công cụ sinh khoá ghi ra một file tạm rồi **đổi tên đè** lên `deployment.toml`. Nhưng ở lab, `deployment.toml` là **một file gắn từ máy vào** (bind mount). Linux không cho đổi tên đè lên chỗ đang là điểm gắn, nên báo "Device or resource busy". Đã thử riêng bằng container `alpine`: gắn một file vào rồi `mv` đè lên, cả khi gắn `rw` lẫn `ro` đều báo "Resource busy". Vậy **bỏ `:ro` cũng không hết lỗi**; lỗi nằm ở cách gắn một file đơn.
- Hậu quả: WSO2 chạy mà **không có** bộ mã hoá đối xứng (dòng log thứ hai). Lab chưa lưu bí mật nào cần mã hoá (Key Manager `NrappAuth` không có client secret, backend không có mật khẩu) nên chưa thấy hỏng gì. Nhưng đây vẫn là cấu hình sai, vì tài liệu ghi khoá là bắt buộc.

**Thí nghiệm.** Để biết thiếu khoá có gây ra lỗi `TodoLabApp` của cấu hình A hay không, mình dựng hai WSO2 4.7.0 mới tinh, dùng một lần (mạng Docker riêng, không mở cổng ra máy, không đụng lab), cùng `deployment.toml` của lab, chỉ khác khoá. Script: tạo Application, sinh khoá, lấy token; khởi động lại; dùng lại secret cũ; tạo secret mới.

| Bước | Có `[encryption] key` | Không có (giống lab) |
| --- | --- | --- |
| Cảnh báo "Automatic encryption key generation failed" | Không | Có |
| Dòng "'CryptoService.Secret' property has not been set" | Không | Có |
| Tạo Application, lấy token `client_credentials` | 200 | 200 |
| Khởi động lại, lấy token bằng secret cũ | 200 | 200 |
| Tạo secret mới bằng đường cũ `regenerate-secret` | 500 (Key Manager trả 400) | 500 (Key Manager trả 400) |
| Tạo secret mới bằng đường mới `generate-secret` | 201, secret mới lấy được token | 201, secret mới lấy được token |

Kết luận: **lỗi của `TodoLabApp` không do khoá mã hoá.** Nguyên nhân thật: WSO2 4.7.0 bật sẵn chế độ nhiều secret cho một client (`"oauth.multiple_client_secrets.enable": true` trong `default.json`). Ở chế độ này secret chỉ hiện **một lần** lúc tạo; sau đó `GET .../oauth-keys` chỉ trả bản che (kiểu `NcP*************`), và đường cũ `regenerate-secret` bị từ chối. Script cấu hình A dùng đúng hai chỗ đó. Đã sửa script sang `generate-secret`, chạy lại cấu hình A thành công (commit `ca1f064`).

Bài học cho DevOps: một giả thuyết hợp lý ("chắc do khoá") vẫn có thể sai. Muốn chắc thì **tái hiện trên môi trường sạch** và đổi đúng một yếu tố mỗi lần.

**Sửa lab cho đúng.** Không ghi khoá thẳng vào file trong git. Bộ chuyển cấu hình hiểu `$env{...}` (mục 15.1), nên:

```toml
# apim/deployment.toml
[encryption]
key = "$env{APIM_ENCRYPTION_KEY}"
```

```yaml
# compose.yaml, service apim
environment:
  APIM_ENCRYPTION_KEY: ${APIM_ENCRYPTION_KEY:?thiếu khoá; tạo bằng: openssl rand -hex 32}
```

và khoá thật để trong file `.env` cạnh `compose.yaml`, không commit. Đã thử cách này trên một WSO2 dùng một lần: khởi động 64 giây, không còn cảnh báo, không còn dòng "has not been set", và `carbon.xml` sinh ra có `<Secret>` mang đúng giá trị của biến môi trường. **Chưa áp vào lab**: dữ liệu hiện có được tạo khi chưa có khoá, nên làm đúng là chạy trên volume trống (`docker compose down -v`, rồi `scripts/lab-up.sh`) và chạy lại toàn bộ kiểm thử.

---

## 18. Mạng và cổng

### 18.1 17 cổng WSO2 mở trong lab

Container không có `ss` hay `netstat`, nhưng nhân Linux liệt kê socket trong `/proc/net/tcp`: cột trạng thái `0A` là đang nghe (LISTEN), số cổng viết ở hệ 16.

```text
$ docker compose exec apim bash -c 'for f in /proc/net/tcp /proc/net/tcp6; do
    awk "NR>1 && \$4==\"0A\" {split(\$2,a,\":\"); print a[2]}" $f; done |
    sort -u | while read h; do printf "%d " 0x$h; done'
5672 8021 8099 8243 8280 8672 9021 9099 9443 9611 9711 9763 9999 10711 11111 40091 42051
```

| Cổng | Là gì | Ai gọi tới | Khi làm thật |
| --- | --- | --- | --- |
| 8243 | Gateway, HTTPS | Client của API | Mở ra Internet, qua cân bằng tải |
| 8280 | Gateway, HTTP | Client của API | Thường đóng, hoặc chỉ để chuyển sang HTTPS |
| 9443 | HTTPS cho Publisher, DevPortal, Admin, các REST API, `/oauth2/token`, `/services/` | Người quản trị; Gateway gọi control plane; client xin token của Resident Key Manager | Chỉ mạng nội bộ hoặc VPN. DevPortal và `/oauth2/token` mở ra ngoài chỉ khi cho đối tác tự đăng ký |
| 9763 | HTTP cho servlet, có `/services/Version` | Health check | Chỉ nội bộ |
| 5672 | Message broker (AMQP): sự kiện của Event Hub, quyết định chặn của Traffic Manager | Gateway | Chỉ giữa các node |
| 8672 | Như 5672, có TLS | Gateway, khi bật TLS cho JMS | Chỉ giữa các node |
| 9611 | Nhận sự kiện throttling (TCP) | Gateway | Chỉ giữa các node |
| 9711 | Như 9611, có TLS | Gateway | Chỉ giữa các node |
| 9099 | WebSocket (`ws://`) | Client của WebSocket API | Mở khi có WebSocket API |
| 8099 | WebSocket có TLS (`wss://`) | Như trên | Như trên |
| 9021 | WebSub, WebHook (HTTP) | Bên gửi sự kiện webhook | Mở khi có WebSub API |
| 8021 | WebSub, WebHook (HTTPS) | Như trên | Như trên |
| 9999, 11111 | JMX: theo dõi JVM từ xa | Công cụ giám sát | Chỉ nội bộ, có mật khẩu |
| 10711 | Dịch vụ xác thực Thrift (`repository/conf/thrift-authentication.xml`) | Nội bộ | Không mở |
| 40091, 42051 | Cổng tạm số lớn; 40091 thuộc tiến trình WSO2 chính | | Không mở |

Nguồn: bảng "Default Product Ports" của tài liệu cho 9443, 9763, 5672, 8280, 8243, 9611, 9711, 9099, 9999, 11111. Các cổng còn lại bảng đó không liệt kê, mình tra trong chính container: 8099, 9021, 8021 trong `synapse-configs/default/inbound-endpoints/` và khối `[[apim.gateway.environment]]` của toml; 8672 trong `repository/conf/broker.xml`; 10711 trong `thrift-authentication.xml`.

`[server] offset = N` cộng N vào **mọi** cổng. Hướng dẫn chạy thử nhiều bản phân phối trên một máy dùng offset 0, 1, 2 cho control plane, Traffic Manager và Gateway, nên Gateway khi đó nghe ở 8245 thay vì 8243.

### 18.2 Mở cổng nào cho ai

Chia ba vùng, mỗi vùng chỉ thấy đúng cổng nó cần:

| Vùng | Thấy cổng | Lý do |
| --- | --- | --- |
| Internet | 443 của cân bằng tải, chuyển vào 8243 của Gateway | Chỉ Gateway được tiếp xúc người lạ |
| Mạng quản trị (nội bộ, VPN) | 9443 của control plane | Portal và REST quản trị đổi được mọi cấu hình |
| Giữa các node | 9443 (API nội bộ), 5672 hoặc 8672, 9611, 9711 | Gateway kéo cấu hình, nhận sự kiện, gửi số liệu throttling |
| Giám sát | 9763, 9999, 11111 | Health check, JMX |

Lab chỉ mở 3 cổng (9443, 8243, 8280) và chỉ trên `127.0.0.1` (mục 3.5). Cổng 5003 của Todo mở thêm để thử gọi vòng qua WSO2; khi làm thật phải đóng (mục 9).

---

## 19. Phát hành API: revision, deploy, vòng đời

### 19.1 Revision và deploy

Theo tài liệu "API Revisions":
- **Publish** (chuyển trạng thái sang PUBLISHED) chỉ làm API **hiện trên DevPortal**.
- **Deploy** là đưa một **revision** lên một hoặc nhiều **môi trường Gateway** để gọi được. Hai việc này tách rời.
- **Revision** là ảnh chụp cố định của API tại một thời điểm. Không sửa được revision. Mỗi API giữ tối đa **5** revision; đủ 5 thì phải xoá bớt mới tạo tiếp được. Revision đang deploy thì không xoá được, phải gỡ (undeploy) trước.
- Có nhiều Gateway thì mỗi môi trường có thể chạy một revision khác nhau.
- **Restore**: đưa bản đang sửa (Current API) về đúng một revision cũ, để bỏ các thay đổi chưa ổn.

**Môi trường Gateway** (gateway environment) là một nhóm Gateway có cùng tên nhãn; Publisher deploy theo tên môi trường, không theo từng máy. Xem trong lab:

```text
$ curl -ks -H "Authorization: Bearer $ADMIN_TOKEN" https://localhost:9443/api/am/admin/v4/environments   (rút gọn)
name=Default  type=hybrid  gatewayType=Regular  provider=wso2  vhost=localhost  httpPort=8280  httpsPort=8243

$ curl -ks -H "Authorization: Bearer $PUB_TOKEN" https://localhost:9443/api/am/publisher/v4/apis/<id NrappTodoAPI>/revisions
Revision 1   42a7cb9e-aec1-458a-ae80-641f6042b8b7   deploymentInfo: Default, APPROVED, deployedTime=1796642634000
```

- `type=hybrid`: môi trường nhận cả khoá production lẫn sandbox.
- `vhost`: tên máy và cổng dùng để ghép URL của API hiện trên DevPortal.
- `deployedTime` tính bằng mili giây từ 1/1/1970: 1796642634000 là 11:23:54 UTC ngày 7/12/2026, đúng lúc chạy `setup-wso2-c.sh`.

### 19.2 Vòng đời API

Mỗi API có một **trạng thái vòng đời** (lifecycle state). Bảng theo tài liệu "API Lifecycle", cột cuối là ảnh hưởng tới vận hành:

| Trạng thái | Nghĩa | DevPortal | Gateway |
| --- | --- | --- | --- |
| CREATED | Mới tạo, chưa cho dùng | Không hiện | Không phục vụ |
| PRE-RELEASED | Bản mẫu cho người dùng thử sớm | Hiện, ghi là pre-release | Phục vụ |
| PUBLISHED | Sẵn sàng cho mọi người | Hiện, subscribe được | Phục vụ |
| BLOCKED | Tạm khoá | Ẩn | **Chặn mọi lời gọi**: HTTP 503, mã `700700` |
| DEPRECATED | Sắp bỏ, đã có phiên bản mới | Không cho subscribe mới | Vẫn phục vụ người đã subscribe |
| RETIRED | Đã bỏ | Xoá khỏi DevPortal | Gỡ khỏi Gateway |

BLOCKED là công tắc khẩn cấp hữu ích cho DevOps: API đang bị lạm dụng hoặc backend đang hỏng nặng thì chuyển sang BLOCKED, Gateway chặn ngay ở handler thứ 3 (mục 13.3), trước cả bước kiểm token, không cần gỡ deploy. Đã thử trên `TodoAPI` của cấu hình A, rồi trả lại như cũ:

```text
$ P=https://localhost:9443/api/am/publisher/v4      # REST của Publisher nhận cả xác thực Basic
$ curl -ks -u admin:admin -X POST "$P/apis/change-lifecycle?apiId=$API_ID&action=Block"       # 13:22:50
$ curl -s -w ' HTTP %{http_code}' http://localhost:8280/todo/1.0.0/my-tasks                  # 13:22:52
{"code":"700700","type":"API blocked","description":"This API has been blocked temporarily. Please try again
later or contact the system administrators."} HTTP 503
$ curl -ks -u admin:admin -X POST "$P/apis/change-lifecycle?apiId=$API_ID&action=Re-Publish"  # 13:22:59
$ curl -s -w ' HTTP %{http_code}' http://localhost:8280/todo/1.0.0/my-tasks                  # 13:23:01
{"code":"900902","message":"Missing Credentials",...} HTTP 401                                 <- như trước khi khoá
```

Hai giây sau khi khoá là Gateway đã chặn. Body này do sequence `_api_blocked_sequence_` (file `_block_api_handler_.xml` trong `synapse-configs/default/sequences/`) sinh ra, nên client thấy HTTP 503 và mã `700700`; hằng số `900907` trong mã nguồn Gateway không hiện ra cho client. Mở lại bằng **Re-Publish**: subscription còn nguyên, token cũ gọi lại được ngay (đã thử, nhận 200). Năm API trong lab đều đang PUBLISHED.

### 19.3 Deploy bất đồng bộ: chờ thế nào cho đúng

Deploy xong chưa có nghĩa Gateway đã nạp xong (mục 13.4). Có ba cách chờ:

1. **Cả Gateway đã nạp đủ API chưa** (dùng khi Gateway vừa khởi động): `GET /api/am/gateway/v2/server-startup-healthcheck`. Theo tài liệu, trả 200 khi **mọi** API đã deploy xong. Lab:
   ```text
   $ curl -ks -o /dev/null -w '%{http_code}\n' https://localhost:9443/api/am/gateway/v2/server-startup-healthcheck
   200
   ```
2. **Một API cụ thể đã lên chưa**: gọi thử API đó và đọc câu trả lời. `setup-wso2-c.sh` làm theo cách này:
   ```text
   $ curl -s http://localhost:8280/khong-co-api-nay
   {"code":"404","type":"Status report","message":"Not Found","description":"The requested resource is not available."}
   $ curl -s -X POST http://localhost:8280/api/auth/introspect
   {"code":"404","type":"Status report","message":"Runtime Error","description":"No matching resource found for given API Request"}
   $ curl -s http://localhost:8280/api/todo/my-tasks
   {"code":"900902","message":"Missing Credentials","description":"Invalid Credentials. Make sure your API invocation call has a header: ..."}
   ```
   Hai kiểu 404 khác nhau: "Not Found / requested resource is not available" là Gateway **không có API nào** ở đường dẫn đó (chưa deploy xong, sai nhãn Gateway, sai URL). "Runtime Error / No matching resource" là **có API** nhưng route này không được khai báo. Còn 401 `900902` nghĩa là API đã sẵn sàng, chỉ thiếu token.
3. **Hỏi chính Gateway**: `GET /api/am/gateway/v2/apis` (mục 16.2) có tên API là đã nạp.

### 19.4 Tự động hoá: REST hay apictl

**Cách lab làm: gọi REST bằng curl** ([scripts/setup-wso2-c.sh](scripts/setup-wso2-c.sh)):
1. **DCR** (Dynamic Client Registration, đăng ký client OAuth bằng API): `POST /client-registration/v0.17/register` với Basic `admin:admin`, nhận `clientId`, `clientSecret`.
2. Xin token kiểu password grant, kèm **scope**: quyền hẹp gắn vào token, ví dụ `apim:api_create apim:api_publish` cho Publisher, `apim:admin` cho Admin.
3. Gọi REST của Publisher, Admin, DevPortal. Mỗi bước in ra màn hình; chạy lại được nhiều lần.

Ưu điểm: chỉ cần curl, thấy rõ từng bước. Nhược điểm: tự viết mọi thứ, kể cả chuyện đủ 5 revision.

**Cách chính thức: apictl** (theo tài liệu "CI/CD for APIs: Using the CLI", apictl 4.7.3):

```bash
apictl add env dev  --apim https://localhost:9443        # khai báo môi trường
apictl add env prod --apim https://localhost:9444
apictl login dev -u admin -p admin
apictl export api -e dev -n NrappTodoAPI -v 1.0.0 --provider admin --latest   # ra file zip
apictl gen deployment-dir -s Source/NrappTodoAPI-1.0.0 -d Deployment          # tách tham số theo môi trường
apictl import api -f Source/NrappTodoAPI-1.0.0 -e prod --update=true --rotate-revision \
  --params Deployment/DeploymentArtifacts_NrappTodoAPI-1.0.0
```

- Dự án API (định nghĩa, policy, tài liệu) nằm trong **git**, là nguồn sự thật duy nhất. Không sửa tay trên Publisher của production.
- Giá trị khác nhau giữa các môi trường (URL backend, chứng chỉ) để trong `params.yaml` của thư mục Deployment, không sửa vào dự án.
- `--rotate-revision`: đủ 5 revision thì tự xoá cái cũ nhất rồi tạo cái mới; đúng chỗ script tự viết hay vấp.
- `apictl vcs init`, `apictl vcs status -e prod`, `apictl vcs deploy -e prod`: so git với môi trường đích, chỉ đẩy phần đã đổi.

---

## 20. Giới hạn tốc độ và Traffic Manager

**Định nghĩa.** **Giới hạn tốc độ** (rate limiting, WSO2 gọi là throttling) là giới hạn số request trong một khoảng thời gian. Mục đích: bảo vệ backend khỏi quá tải, và chia quota theo gói (ai trả nhiều thì gọi được nhiều).

### 20.1 Các loại chính sách

Lấy thật từ Admin REST API của lab (`/api/am/admin/v4/throttling/policies/...`):

| Loại | Áp cho | Có sẵn trong lab (số request mỗi phút) |
| --- | --- | --- |
| Subscription policy | Một Application gọi một API, chọn lúc subscribe. Quota dùng chung cho mọi người dùng của Application | Gold 5000, Silver 2000, Bronze 1000, Unauthenticated 500, DefaultSubscriptionless 100000, Unlimited |
| Application policy | Tổng request của một Application qua mọi API, tính riêng cho từng access token (tức từng người dùng) | 10PerMin, 20PerMin, 50PerMin, Unlimited |
| Advanced policy | Một API, hoặc từng resource của nó (chọn một trong hai mức), cộng mọi người gọi | 10KPerMin, 20KPerMin, 50KPerMin, Unlimited |
| Custom policy | Điều kiện tuỳ ý, viết bằng Siddhi | Không có |

Ngoài ra có gói tính theo **số sự kiện** cho API bất đồng bộ (`AsyncGold`, `AsyncWHGold`...) và theo **quota token** cho AI API (`AIGold`...). Lab subscribe mọi API với gói Unlimited, nên chưa bao giờ bị chặn.

Khi một request khớp nhiều chính sách, Gateway kiểm theo thứ tự sau và chặn ở tầng **đầu tiên** bị vượt (theo tài liệu "Understand Rate Limit Enforcement"):

1. Điều kiện chặn (deny policy, blocking condition): ví dụ chặn một địa chỉ IP.
2. Giới hạn của API hoặc của resource.
3. Giới hạn của subscription.
4. Chặn dồn dập (burst control) của subscription: ví dụ gói 1000 request mỗi giờ nhưng không quá 25 request mỗi phút.
5. Giới hạn của Application.
6. Chặn dồn dập của Application.
7. Custom policy.
8. Giới hạn của backend: trần tổng số request xuống backend, bất kể ai gọi.

### 20.2 Bên trong Traffic Manager

Mỗi chính sách được dịch thành một chương trình **Siddhi**: ngôn ngữ xử lý luồng sự kiện (stream processing), viết gần giống SQL nhưng chạy liên tục trên dòng sự kiện thay vì trên bảng. Lab có 22 chương trình như vậy:

```text
$ docker compose exec apim ls wso2am-4.7.0/repository/deployment/server/executionplans/      (rút gọn)
carbon.super_app_10PerMin.siddhiql     carbon.super_sub_Bronze.siddhiql    carbon.super_resource_10KPerMin_default.siddhiql
carbon.super_sub_Gold.siddhiql         carbon.super_sub_Silver.siddhiql    RequestPreProcessorExecutionPlan.siddhiql   ...
```

Phần chính của gói Bronze (`carbon.super_sub_Bronze.siddhiql`):

```text
FROM RequestStream
SELECT messageID, (apiTenant == 'carbon.super' and subscriptionTier == 'Bronze') AS isEligible,
       subscriptionKey AS throttleKey, propertiesMap
INSERT INTO EligibilityStream;

FROM EligibilityStream[isEligible==true]#throttler:timeBatch(1 min, 0)
select throttleKey, (count(messageID) >= 1000) as isThrottled, expiryTimeStamp group by throttleKey
INSERT ALL EVENTS into ResultStream;

from ResultStream#throttler:emitOnStateChange(throttleKey, isThrottled) select * insert into GlobalThrottleStream;
```

Đọc từng khối:
1. Mỗi request là một sự kiện trong `RequestStream`. Lọc những request thuộc gói Bronze; **khoá đếm** (`throttleKey`) là cặp Application và API (`subscriptionKey`).
2. Đếm theo khoá trong từng cửa sổ 1 phút; đủ 1000 thì `isThrottled = true`.
3. Chỉ phát ra khi trạng thái **đổi** (từ không chặn sang chặn và ngược lại), vào `GlobalThrottleStream`, rồi qua JMS tới mọi Gateway.

Cả vòng đi:

```text
Gateway (ThrottleHandler) ──sự kiện mỗi request, 9611──> Traffic Manager (Siddhi đếm)
        ▲                                                        │
        └────────── quyết định "khoá X bị chặn tới T", JMS 5672 ──┘
Gateway giữ danh sách khoá đang bị chặn trong bộ nhớ, request khớp danh sách thì trả 429.
```

Gateway **không hỏi** Traffic Manager ở mỗi request: nó cho request đi tiếp, gửi sự kiện đi sau (bất đồng bộ), và chỉ chặn khi đã nhận quyết định. Tài liệu nói rõ hệ quả: lúc lưu lượng dồn dập có thể **vượt quota một chút** vì độ trễ mạng. Đó là hành vi bình thường, không phải lỗi. Cần chặn sát hơn thì đặt ngưỡng thấp hơn mức thật một chút. Riêng burst control đếm ngay trên từng Gateway (hoặc trong Redis khi chạy phân tán), không qua Traffic Manager.

### 20.3 Mã lỗi khi bị chặn

Gateway trả HTTP 429. Mã lỗi trong body cho biết tầng nào chặn; danh sách đọc thẳng từ lớp `APIThrottleConstants` trong `org.wso2.carbon.apimgt.gateway_9.33.122.jar` của lab:

| Mã | Tầng chặn |
| --- | --- |
| `900800` | Giới hạn của API (advanced policy) |
| `900801` | Giới hạn cứng của backend (hard limit) |
| `900802` | Giới hạn của một resource |
| `900803` | Giới hạn của Application |
| `900804` | Giới hạn của subscription |
| `900805` | Bị chặn theo điều kiện (blocking condition: IP, người dùng, Application...) |
| `900806` | Custom policy |
| `900807`, `900809` | Burst control (chặn dồn dập trong thời gian ngắn) của subscription, của Application |
| `900808` | Giới hạn số kết nối hoặc số sự kiện (API bất đồng bộ) |

Đừng nhầm với 429 của chính nrapp: Auth tự giới hạn OTP 60 giây mỗi email (mục 4.6). 429 đó có body của Auth, không có mã `9008xx`.

### 20.4 Mở rộng Traffic Manager

Theo tài liệu "Scaling the Gateway" và "Distributed Throttling":
- Một Traffic Manager xử lý khoảng **20.000 sự kiện mỗi giây**; nên ghép tối đa khoảng **10 Gateway** cho một Traffic Manager. Con số đo với 5 API, 10 Application và chính sách mặc định; chính sách tuỳ biến thì phải đo lại.
- Traffic Manager **không tăng ngang** (thêm node không chia được tải). Cần nhiều hơn thì dựng thêm **cụm**, mỗi cụm phục vụ một nhóm Gateway.
- Có nhiều node Traffic Manager thì bộ đếm phải dùng chung, qua Redis hoặc Valkey (`[apim.distributed_throttling]`, chế độ replication, không hỗ trợ cụm chia shard).

---

## 21. Vận hành hằng ngày

### 21.1 Kiểm tra sức khoẻ: liveness và readiness

Hai câu hỏi khác nhau, hai cách xử lý khác nhau:
- **Liveness** (còn sống không): tiến trình còn chạy và trả lời được không. Hỏng thì **khởi động lại** container.
- **Readiness** (sẵn sàng chưa): đã nhận được request thật chưa. Chưa thì **đừng chuyển request tới** (rút khỏi cân bằng tải), nhưng cũng đừng khởi động lại.

WSO2 khởi động mất khoảng 77 giây, nên còn cần cho nó thời gian khởi động mà không bị kiểm liveness giết giữa chừng (Kubernetes có `startupProbe` cho việc này; bài [hoc/k8s/18-probe-va-tai-nguyen.md](hoc/k8s/18-probe-va-tai-nguyen.md) của khoá học giải thích ba loại probe).

| Kiểm | Gọi | Lab trả |
| --- | --- | --- |
| Liveness (mọi node) | `GET http://<node>:9763/services/Version` | `<ns:getVersionResponse ...><return>WSO2 API Manager-4.7.0</return></ns:getVersionResponse>` |
| Readiness của Gateway | `GET https://<gateway>:9443/api/am/gateway/v2/server-startup-healthcheck` | `200` (body rỗng) |
| Cổng WebSocket (9099, 8099) | `GET http://<gateway>:9099/health` | `200` |
| Traffic Manager | Mở được TCP 5672 và 9611 | Chưa thử riêng |

Tài liệu "Basic Health Checks" nhắc: cổng mở được chưa chắc dịch vụ đã chạy, nên kiểm ở mức dịch vụ như bảng trên; và khuyên dùng `server-startup-healthcheck` cho Gateway, kèm mẫu cho Kubernetes:

```yaml
readinessProbe:
  httpGet:
    path: /api/am/gateway/v2/server-startup-healthcheck
    port: 9443
    scheme: HTTPS
```

Healthcheck trong `compose.yaml` của lab đang kiểm `/services/Version`, tức là **liveness**. Hai web chờ `apim` "khoẻ" theo nghĩa còn sống, chưa chắc đã nạp xong API. Lab không gặp chuyện vì web chỉ gọi API khi có người dùng. Bài tập: đổi healthcheck sang URL readiness, chạy `scripts/lab-up.sh` trên volume trống và so thời gian.

### 21.2 Các file log

Log nằm trong `wso2am-4.7.0/repository/logs/` của container. Kích thước đo lúc viết báo cáo, sau khoảng hai giờ chạy:

| File | Ghi gì | Dùng khi |
| --- | --- | --- |
| `wso2carbon.log` (559 KB) | Log chính: khởi động, deploy, lỗi Java | Mọi sự cố; tìm `ERROR` |
| `wso2-apigw-errors.log` (107 KB) | Cảnh báo và lỗi của Gateway | Client báo 401, 5xx |
| `wso2-apigw-service.log` (32 KB) | Request không khớp API nào | Client báo 404 "Not Found" |
| `http_access.log` (122 KB) | Truy cập Gateway (8280, 8243) | Đếm lưu lượng, xem IP gọi |
| `http_access_YYYY-MM-DD.log` (264 KB) | Truy cập 9443 và 9763: portal, REST, API nội bộ, health check | Thấy Gateway gọi control plane (mục 13.4) |
| `audit.log` (305 KB) | Ai làm gì trên portal và REST quản trị | Kiểm toán, tìm ai đổi cấu hình |
| `api.log` | Log theo từng API (mục 21.3) | Gỡ lỗi một API |
| `correlation.log` | Log tương quan (mục 21.4); mặc định tắt | Đo thời gian từng chặng bên trong |
| `apim_governance_audit.log` (51 KB) | Kết quả chấm API theo bộ quy tắc governance | |
| `patches.log` | Kiểm tra bản vá lúc khởi động | Biết đã áp bản cập nhật nào |
| `heap-dump.hprof` | Chỉ có khi JVM hết bộ nhớ (mục 14.4) | Phân tích rò bộ nhớ |

Vài dòng thật:

```text
wso2-apigw-errors.log:
  WARN {org.wso2.carbon.apimgt.gateway.handlers.security.APIAuthenticationHandler} API authentication failure
  due to Missing Credentials for requestURI=/todo/1.0.0/my-tasks
wso2-apigw-service.log:
  INFO __SynapseService STATUS = Message dispatched to the main sequence. Invalid URL., RESOURCE = /khong-co-api-nay
audit.log:
  INFO {AUDIT_LOG} - Initiator=w**************r Action=Get-User-Claim-Values Target=a***n ... Outcome=Success
http_access_2026-12-07.log:
  127.0.0.1 - - [07/Dec/2026:13:09:36 +0000] GET /services/Version HTTP/1.1 200 153 - curl/8.5.0 0.002
```

Dòng cuối là healthcheck của Docker, 15 giây một lần. `audit.log` che tên người làm (`w**************r`, `a***n`) để log không thành nơi lộ danh tính.

**Hay nhầm.**
- **Giờ trong log là UTC.** Máy lab ở UTC+7, nên 12:03 trong log là 19:03 giờ máy. Đối chiếu log của nhiều hệ thống thì quy hết về UTC.
- **`docker compose logs apim` chỉ thấy phần in ra console**, gần giống `wso2carbon.log`. Các file khác phải vào container đọc, ví dụ `docker compose exec apim tail -f wso2am-4.7.0/repository/logs/wso2-apigw-errors.log`.
- **Log nằm trong filesystem của container**, không trong volume: tạo lại container là mất. Khi làm thật, đẩy log ra hệ thống tập trung.
- **Log được xoay vòng** (log4j2 `RollingFile` trong `wso2am-4.7.0/repository/conf/log4j2.properties`): `wso2carbon.log` sang file mới mỗi ngày hoặc khi đủ 10 MB, file cũ tên `wso2carbon-MM-dd-yyyy-N.log`, mỗi ngày tối đa 20 file (`strategy.max = 20`). Cấu hình của lab không có bước xoá file theo tuổi, nên file của những ngày trước nằm lại mãi: phải tự dọn hoặc đẩy log đi.

### 21.3 Bật log cho một API mà không khởi động lại

**Log API** (API Logs) ghi đường đi của từng request qua Gateway, bật riêng cho từng API, đổi lúc đang chạy. Theo tài liệu "Monitoring API Logs" có bốn mức: OFF (mặc định), BASIC (đường đi, mã trạng thái, IP, correlation ID), STANDARD (thêm header), FULL (thêm body). Điều khiển bằng **DevOps REST API** (chỉ super admin, xác thực Basic):

```text
$ curl -ks -u admin:admin https://localhost:9443/api/am/devops/v0/tenant-logs/carbon.super/apis     (rút gọn)
{"apis":[{"context":"/api/auth/1.0.0","logLevel":"OFF","apiId":"4ef92eaa-...","resourceMethod":null,"resourcePath":null},
  {"context":"/api/auth/1.0.0","logLevel":"OFF","apiId":"4ef92eaa-...","resourceMethod":"POST","resourcePath":"/login"}, ...]}

$ curl -ks -u admin:admin -X PUT -H 'Content-Type: application/json' -d '{"logLevel":"basic"}' \
    https://localhost:9443/api/am/devops/v0/tenant-logs/carbon.super/apis/4ef92eaa-741e-4e68-8125-f6bc49079ae1
{"logLevel":"basic","resourceMethod":null,"resourcePath":null}

$ curl -s -X POST http://localhost:8280/api/auth/login -H 'Content-Type: application/json' \
    -d '{"email":"khong-ton-tai@nrapp.local","password":"sai"}'          # trả 400

$ docker compose exec apim cat wso2am-4.7.0/repository/logs/api.log
[2026-12-07 12:51:27,752]  INFO {API_LOG} NrappAuthAPI - {"sourceIP":"172.18.0.1","verb":"POST","correlationId":"5b9b7307-...","apiTo":"/api/auth/1.0.0/login","flow":"REQUEST_IN"}
[2026-12-07 12:51:27,760]  INFO {API_LOG} NrappAuthAPI - {...,"flow":"REQUEST_OUT"}
[2026-12-07 12:51:27,785]  INFO {API_LOG} NrappAuthAPI - {...,"flow":"RESPONSE_IN","statusCode":400}
[2026-12-07 12:51:27,786]  INFO {API_LOG} NrappAuthAPI - {...,"flow":"RESPONSE_OUT","statusCode":400}
```

Bốn chặng, cộng mốc thời gian là đo được độ trễ từng đoạn:

| Chặng | Nghĩa | Mốc | Tốn |
| --- | --- | --- | --- |
| `REQUEST_IN` | Client tới Gateway | 27,752 | |
| `REQUEST_OUT` | Gateway gửi xuống backend | 27,760 | 8 ms ở Gateway (xác thực, throttling) |
| `RESPONSE_IN` | Backend trả về Gateway | 27,785 | 25 ms ở backend (Auth trả 400 vì email không tồn tại) |
| `RESPONSE_OUT` | Gateway trả client | 27,786 | 1 ms |

Request bị Gateway chặn thì chỉ có hai chặng. Gọi `NrappTodoAPI` không kèm token:

```text
{"sourceIP":"172.18.0.1","verb":"GET","correlationId":"9399eeb5-...","apiTo":"/api/todo/1.0.0/my-tasks","flow":"REQUEST_IN"}
{"verb":"GET","correlationId":"9399eeb5-...","apiTo":"/api/todo/1.0.0/my-tasks","flow":"RESPONSE_OUT","statusCode":401}
```

Không có `REQUEST_OUT`: backend chưa hề nhận request này.

**Lần theo một request cụ thể.** Client gửi kèm header `activityid` thì Gateway dùng đúng giá trị đó làm `correlationId`. Đã thử: gửi `-H 'activityid: ma-theo-doi-0001'`, cả bốn dòng của `api.log` mang `"correlationId":"ma-theo-doi-0001"`. Nhờ vậy client báo lỗi kèm mã của họ, DevOps tìm thẳng được.

Xong việc thì **tắt lại** (`{"logLevel":"off"}`), lab đã tắt. Mức FULL ghi cả body: với `NrappAuthAPI` là mật khẩu và mã OTP nằm trong log. Không bật FULL cho API xác thực trên production.

### 21.4 Correlation log và wire log

**Correlation log** đo thời gian bên trong từng thành phần (HTTP, JDBC, LDAP, Synapse, lời gọi hàm), gắn chung một correlation ID. Lab đang tắt cả năm thành phần:

```text
$ curl -ks -u admin:admin https://localhost:9443/api/am/devops/v0/config/correlation
{"components":[{"name":"http","enabled":"false","properties":[]},{"name":"jdbc","enabled":"false",...},
  {"name":"ldap","enabled":"false",...},{"name":"synapse","enabled":"false",...},{"name":"method-calls","enabled":"false",...}]}
```

Bật lúc đang chạy bằng `PUT` cùng địa chỉ (body liệt kê thành phần và `"enabled":"true"`), hoặc lúc khởi động bằng `-DenableCorrelationLogs=true`; ghi vào `correlation.log`. Theo tài liệu, correlation log làm Gateway chậm đi (WSO2 làm thêm log API chính vì log API nhẹ hơn), nên chỉ bật khi đang điều tra.

**Wire log** in nguyên văn từng byte HTTP qua Gateway, cả hai chiều (client và backend). Bật bằng cách sửa `wso2am-4.7.0/repository/conf/log4j2.properties`: bỏ dấu `#` ở hai dòng `logger.synapse-wire.*` và thêm `synapse-wire` vào dòng `loggers = ...`. Đã thử trên lab: **không cần khởi động lại**, khoảng 20 giây sau là có, và trả file cũ về thì tắt. Kết quả với một lần đăng nhập sai:

```text
DEBUG {org.apache.synapse.transport.http.wire} - HTTP-Listener I/O dispatcher-6 >> "POST /api/auth/login HTTP/1.1[\r][\n]"
DEBUG {org.apache.synapse.transport.http.wire} - HTTP-Listener I/O dispatcher-6 >> "{"email":"thu-wire@nrapp.local","password":"sai"}"
DEBUG {org.apache.synapse.transport.http.wire} - HTTP-Listener I/O dispatcher-6 << "HTTP/1.1 400 Bad Request[\r][\n]"
```

`>>` là dữ liệu đi vào Gateway, `<<` là dữ liệu Gateway gửi ra. Thấy rõ vấn đề: **mật khẩu nằm nguyên văn trong log**. Wire log chỉ để gỡ lỗi ngắn trên môi trường thử; tài liệu còn nói lúc tải cao nó có thể bỏ sót chiều Gateway và backend.

### 21.5 Theo dõi tài nguyên

- **Bộ nhớ container**: `docker stats` cho thấy `apim` dùng khoảng 1,8 đến 2 GiB trên giới hạn 3 GiB (đo nhiều lần trong ngày; heap tối đa 1,5 GiB, phần còn lại là metaspace, luồng, bộ đệm). Container chạm giới hạn thì bị nhân Linux giết (OOM kill), không có log Java nào giải thích; vì vậy luôn để giới hạn container cao hơn heap tối đa một khoảng.
- **JVM**: tiến trình chạy với `-Dcom.sun.management.jmxremote`, cổng JMX 9999 và 11111 (mục 18.1). Nối JConsole, VisualVM hoặc một bộ xuất số liệu JMX sang Prometheus để xem: heap sau mỗi lần GC, thời gian dừng do GC, số luồng, số file đang mở.
- **Lưu lượng và lỗi**: lab tắt Analytics, nên số liệu lấy từ log (`http_access.log`, `wso2-apigw-errors.log`). Khi làm thật nên bật Analytics hoặc gom log để vẽ biểu đồ tỉ lệ lỗi và độ trễ theo API.

### 21.6 Dọn dữ liệu cũ

CSDL của WSO2 phình dần vì token hết hạn, token bị thu hồi, phiên đăng nhập, log của registry. Theo tài liệu "Managing Data Growth and Improving Performance":
- **Dọn thường xuyên** (regular cleaning): bật sẵn. Mỗi lần cấp, làm mới hay thu hồi token, WSO2 chuyển token không còn dùng sang bảng `IDN_OAUTH2_ACCESS_TOKEN_AUDIT` (khi `retain_access_tokens_for_auditing = true`) hoặc xoá hẳn. Khối cấu hình là `[oauth.token_cleanup]`.
- **Dọn sâu** (deep cleaning): chạy stored procedure của CSDL theo lịch, cho token, phiên và registry. Tài liệu dặn chạy thử trên bản sao trước khi chạy trên CSDL production.

---

## 22. Xử lý sự cố

### 22.1 Đọc mã lỗi của Gateway

Body lỗi của Gateway thường có dạng `{"code":"...","message":"...","description":"..."}`. Mã cho biết **tầng nào** từ chối. Bảng dưới đọc từ chính các lớp hằng số trong container (`APISecurityConstants`, `APIThrottleConstants` của Gateway, `SynapseConstants` của Synapse) và các sequence lỗi trong `synapse-configs/default/sequences/`, cộng các mã đã thấy thật trong lab:

| HTTP | Mã | Thông báo | Nghĩa |
| --- | --- | --- | --- |
| 401 | `900902` | Missing Credentials | Không gửi token |
| 401 | `900901` | Invalid Credentials | Token sai chữ ký, không Key Manager nào nhận, hoặc không còn hợp lệ |
| 401 | `900903` | Access Token Expired | Token hết hạn |
| 401 | `900904` | Access Token Inactive | Token đã bị thu hồi |
| 403 | `900908` | Resource forbidden | Token hợp lệ nhưng không được dùng resource này |
| 403 | `900910` | The access token does not allow you to access the requested resource | Thiếu scope |
| 404 | `404` | Not Found: The requested resource is not available | Không có API nào ở đường dẫn này |
| 404 | `404` | Runtime Error: No matching resource found for given API Request | Có API, nhưng route không được khai báo |
| 429 | `9008xx` | (bị giới hạn tốc độ) | Xem mục 20.3 |
| 500 | `900900` | Unclassified Authentication Failure | Lỗi xác thực không phân loại. Lab gặp với token rác ở lần đầu (mục 9) |
| 503 | `700700` | API blocked | API đang bị khoá (BLOCKED, mục 19.2) |
| 5xx | `101503` | Connection failed | Không nối được backend: sai địa chỉ, backend chết |
| 5xx | `101504` | Connection timeout | Backend trả lời quá chậm |
| 5xx | `101505` | Connection closed | Backend đóng kết nối giữa chừng |
| 5xx | `303001` | Endpoint suspended | Backend lỗi liên tiếp nên Gateway **tạm ngừng gửi** một lúc rồi tự thử lại. Cấu hình A từng gặp (README) |

Quy tắc nhanh: mã `9009xx` là **xác thực và quyền**, `9008xx` là **giới hạn tốc độ**, `700700` là **API đang bị khoá**, `101xxx` và `303xxx` là **backend và mạng**. Chỉ nhóm cuối mới cần gọi người lo backend.

### 22.2 Quy trình khi một API lỗi

1. **Gateway còn sống và đã nạp API chưa?** `/services/Version`, `server-startup-healthcheck`, `GET /api/am/gateway/v2/apis` (mục 21.1, 16.2).
2. **Đọc mã lỗi** trong body, khoanh tầng theo bảng 22.1.
3. **Bật log API mức BASIC** cho đúng API đó (mục 21.3): có `REQUEST_OUT` không, backend trả gì, mất bao lâu. Xong thì tắt.
4. **Tìm trong log theo thời điểm hoặc correlation ID**: `wso2-apigw-errors.log`, `wso2carbon.log`. Nhớ giờ UTC.
5. **Gọi thẳng backend từ chỗ Gateway đứng**, để tách lỗi WSO2 với lỗi backend: `docker compose exec apim curl -s http://todo:5003/api/todo/...`. Gọi được mà qua Gateway hỏng thì lỗi ở WSO2; gọi thẳng cũng hỏng thì lỗi ở backend hoặc mạng.

### 22.3 Sự cố đã gặp trong lab, nhìn bằng con mắt vận hành

| Sự cố | Thuộc loại | Bài học |
| --- | --- | --- |
| Publisher không liệt kê API dù API vẫn chạy (mục 3.7) | Trạng thái nằm ngoài volume | Liệt kê mọi chỗ sản phẩm ghi dữ liệu trước khi đưa vào container |
| Gọi API ngay sau khi cấu hình thì bị 404 (sự cố 7, mục 8) | Deploy bất đồng bộ | Chờ theo trạng thái thật (mục 19.3), không theo "lệnh đã chạy xong" |
| `network ... not found` khi bật `apim` (sự cố 9, mục 8) | Container giữ tham chiếu tới mạng đã xoá | `docker compose up -d --force-recreate apim` |
| Cảnh báo "Automatic encryption key generation failed" (mục 17.2) | Gắn một file đơn vào chỗ sản phẩm cần ghi | Đặt sẵn `[encryption] key`; đưa cấu hình qua `wso2-config-volume` |
| `TodoLabApp` không lấy được token (mục 17.2) | Hành vi đổi giữa các phiên bản | Đọc ghi chú phát hành; tái hiện trên môi trường sạch, đổi từng yếu tố |
| Token rác nhận 500 thay vì 401 (mục 9) | Lỗi của sản phẩm | Ghi lại, báo hãng; che thông báo lỗi bằng fault sequence |
| Endpoint `303001` SUSPENDED (README, cấu hình A) | Backend chết, Gateway tự ngắt | Chờ Gateway tự thử lại, hoặc chỉnh cấu hình suspend của endpoint |

---

## 23. Mở rộng, HA và Kubernetes

### 23.1 Con số để định cỡ

Các con số WSO2 công bố, đo trong phòng thí nghiệm của họ. Luôn thử tải với API thật của mình trước khi tin.

| Chỉ số | Con số | Tài liệu |
| --- | --- | --- |
| All-in-one, 1 node | Tới 500 request mỗi giây (khoảng 43 triệu mỗi ngày) | All-in-One Deployment Overview |
| All-in-one, 2 node active-active | Tới 1000 request mỗi giây (khoảng 86 triệu mỗi ngày) | như trên |
| Kiểm khoá ở Gateway (có cache) và ở Key Manager | Khoảng 3000 TPS so với 500 TPS | Scaling the Gateway |
| Traffic Manager | Khoảng 20.000 sự kiện mỗi giây, khoảng 10 Gateway mỗi Traffic Manager | như trên |
| Control plane | Khi bật nhiều Gateway cùng lúc: khoảng 10 Gateway trên 1 node control plane; nên có 2 node; control plane không tự co giãn | như trên |
| Kubernetes: ACP, Traffic Manager, Gateway | Mỗi thành phần tối thiểu 2 CPU, 2 GiB | Pattern 3 |
| JVM của Gateway | `-Xms2048m -Xmx2048m -XX:MaxMetaspaceSize=1024m` | Tuning Performance |
| Hệ điều hành | `nofile` mềm 4096, cứng 65535; `fs.file-max = 2097152`; `net.ipv4.tcp_fin_timeout = 30`... | Tuning Performance |

So với lab: heap tối đa 1536 MB, chưa tới mức tài liệu khuyên cho Gateway, nhưng đủ cho vài người thử.

### 23.2 Kubernetes với Helm

Theo tài liệu Kubernetes của 4.7.0 (mô hình 3):

```bash
helm repo add wso2 https://helm.wso2.com && helm repo update
export APIM_ENCRYPTION_KEY=$(openssl rand -hex 32)        # một khoá, dùng cho cả ba thành phần
V=https://raw.githubusercontent.com/wso2/helm-apim/4.7.x/resources/am-pattern-3-ACP_TM_GW
helm install apim-acp wso2/wso2am-acp --version 4.7.0-1 -n apim --create-namespace --dependency-update \
  -f values-acp.yaml --set wso2.apim.configurations.encryption.key=$APIM_ENCRYPTION_KEY
kubectl get pods -n apim -w                                 # chờ pod ACP 1/1 Running rồi mới cài tiếp
helm install apim-tm wso2/wso2am-tm --version 4.7.0-1 -n apim --dependency-update \
  -f $V/default_tm_values.yaml --set wso2.apim.configurations.encryption.key=$APIM_ENCRYPTION_KEY
helm install apim-gw wso2/wso2am-universal-gw --version 4.7.0-1 -n apim --dependency-update \
  -f $V/default_gw_values.yaml --set wso2.apim.configurations.encryption.key=$APIM_ENCRYPTION_KEY
```

Điều kiện trước khi cài (tài liệu ghi là bắt buộc):
- **CSDL ngoài** (H2 không được hỗ trợ), đã chạy script tạo bảng cho cả `apim_db` và `shared_db` trước khi pod khởi động.
- **Image riêng cho ACP** có thêm JDBC driver của CSDL (build `FROM wso2/wso2am-acp:4.7.0`).
- **Secret `apim-keystore-secret`** chứa keystore; thiếu nó thì pod không khởi động.
- **Khoá mã hoá** giống nhau cho cả ba (mục 17.2).
- Định tuyến: Envoy Gateway là mặc định và được khuyên dùng; NGINX Ingress Controller vẫn dùng được nhưng đã bị đánh dấu ngừng phát triển (deprecated).
- Phiên bản: Kubernetes 1.27 trở lên (EKS, GKE, AKS), Helm 3.10 trở lên.

### 23.3 Từ Compose của lab sang Kubernetes

Ánh xạ khái niệm, để thấy lab đã tập đúng những gì (các bài [hoc/k8s/](hoc/k8s/) của khoá học giải thích từng đối tượng):

| Lab (Docker Compose) | Kubernetes |
| --- | --- |
| Một image all-in-one `wso2/wso2am:4.7.0` | Ba chart: ACP, Traffic Manager, Universal Gateway |
| `deployment.toml` gắn từ git | Values của chart (`wso2.apim.configurations...`), chart sinh ra toml |
| Mật khẩu viết thẳng trong toml và compose | Secret, đưa vào toml bằng `$env{...}` |
| Volume `apim-db` chứa H2 | CSDL ngoài; không dùng volume cho CSDL nhúng |
| Keystore mặc định trong image | Secret `apim-keystore-secret` |
| `healthcheck` gọi `/services/Version` | `livenessProbe`, `readinessProbe` (`server-startup-healthcheck`) |
| `ports: 127.0.0.1:8243` | Service, cộng Envoy Gateway cho lưu lượng từ ngoài |
| `mem_limit: 3g`, `JAVA_OPTS` | `resources.requests` và `limits`, tham số JVM |
| `auth-keygen` chạy một lần rồi thoát | initContainer hoặc Job |
| `docker compose up --wait` | `helm install --wait`, `kubectl rollout status` |

### 23.4 Danh sách kiểm tra trước khi lên production

Gộp từ "Production Deployment Checklist" của tài liệu và những gì lab đã vấp:

1. Chọn mô hình có HA (mục 14.2); không dùng mô hình 0.
2. CSDL thật cho `apim_db` và `shared_db`, sao lưu tự động, đã diễn tập khôi phục (mục 16.3).
3. `[encryption] key` đặt trước lần khởi động đầu, giống nhau trên mọi node, cất trong kho bí mật (mục 17.2).
4. Secret dùng để sinh URL WSDL cũng giống nhau trên mọi node (checklist của tài liệu ghi rõ).
5. Thay keystore primary và TLS; chứng chỉ TLS do CA cấp; có cảnh báo trước khi chứng chỉ hết hạn (mục 17.1).
6. Đổi mật khẩu `admin` và thông tin xác thực nội bộ mặc định. Log của lab có cảnh báo "Internal authentication is utilizing default credentials" (khuyến cáo bảo mật WSO2-2023-2617).
7. Không để mật khẩu dạng chữ thường trong toml: Secure Vault hoặc `$env{...}` từ Secret (mục 15.3).
8. `hostname` đúng tên miền; khai `proxyPort` khi đứng sau cân bằng tải.
9. Mở cổng theo vùng (mục 18.2); 9443 không ra Internet.
10. Thu hẹp CORS (`[apim.cors] allow_origins`, lab đang để `*`).
11. Readiness probe dùng `server-startup-healthcheck` (mục 21.1).
12. Log đẩy ra hệ thống tập trung; không để log API mức FULL hay wire log; thống nhất giờ UTC (mục 21.2 đến 21.4).
13. Heap JVM, giới hạn bộ nhớ, `nofile`, tham số TCP theo tài liệu tuning; thử tải trước (mục 23.1).
14. Dọn token đang bật; có lịch dọn sâu (mục 21.6).
15. Image có bản vá (registry riêng của WSO2 hoặc WSO2 Updates); theo dõi khuyến cáo bảo mật.
16. API đi qua CI/CD (apictl và git), không sửa tay trên production (mục 19.4).

---

## 24. Từ điển thuật ngữ

| Thuật ngữ | Nghĩa | Xem |
| --- | --- | --- |
| Access token | Chuỗi chứng minh quyền gọi API, gửi trong header `Authorization: Bearer ...` | mục 2.3 |
| Advanced policy | Chính sách giới hạn tốc độ cho một API hoặc một resource | mục 20.1 |
| All-in-one | Bản phân phối chạy mọi thành phần trong một tiến trình | mục 14.1 |
| API context | Phần đầu của đường dẫn xác định một API, ví dụ `/api/todo` | mục 13.3 |
| apictl | Công cụ dòng lệnh xuất, nhập API giữa các môi trường | mục 19.4 |
| Application | Đại diện một ứng dụng client; token, subscription, quota gắn vào nó | mục 2.3 |
| Backend JWT | JWT do Gateway ký, gửi xuống backend trong `X-JWT-Assertion` | mục 2.3 |
| Bản phân phối (distribution) | Gói phần mềm tải về và chạy được: all-in-one, ACP, Gateway, Traffic Manager | mục 14.1 |
| Burst control | Chặn lưu lượng dồn dập trong thời gian ngắn, dù quota tổng còn | mục 20.1 |
| Carbon | Khung nền chung của mọi sản phẩm WSO2 | mục 13.2 |
| `carbon.super` | Tenant mặc định (super tenant) | mục 13.2 |
| Config mapper | Bộ sinh các file XML từ `deployment.toml` lúc khởi động | mục 15.1 |
| Control plane | Phần quản lý cấu hình, không nằm trên đường đi của request | mục 13.1 |
| Correlation ID | Mã gắn cho một request để lần theo nó qua mọi dòng log | mục 21.3 |
| Data plane | Phần xử lý request thật: Gateway | mục 13.1 |
| DCR | Dynamic Client Registration: tạo client OAuth bằng API | mục 19.4 |
| Deploy | Đưa một revision lên một môi trường Gateway | mục 19.1 |
| DevOps REST API | REST `/api/am/devops/v0` để đổi log lúc đang chạy | mục 21.3 |
| Endpoint | Địa chỉ backend mà Gateway chuyển request tới | mục 13.3 |
| Event Hub | Phần của control plane phát sự kiện thay đổi cho Gateway | mục 13.4 |
| Execution plan | Chương trình Siddhi do một chính sách giới hạn tốc độ sinh ra | mục 20.2 |
| Gateway environment | Nhóm Gateway cùng nhãn; Publisher deploy theo tên môi trường | mục 19.1 |
| Handler | Một bước xử lý trong chuỗi mọi request phải đi qua ở Gateway | mục 13.3 |
| JKS | Định dạng file keystore của Java | mục 17.1 |
| JMS, AMQP | Chuẩn gửi tin nhắn của Java và giao thức mạng bên dưới; WSO2 dùng để phát sự kiện | mục 13.2 |
| JMX | Chuẩn của Java để theo dõi và điều khiển JVM từ xa | mục 21.5 |
| Key Manager | Nơi cấp và kiểm token | mục 13.2 |
| Keystore, truststore | File chứa khoá riêng của mình; file chứa chứng chỉ của bên mình tin | mục 17.1 |
| Lifecycle state | Trạng thái vòng đời của API: CREATED, PUBLISHED, BLOCKED... | mục 19.2 |
| Liveness, readiness | Còn sống không; đã sẵn sàng nhận request chưa | mục 21.1 |
| Mediation | Xử lý thêm trên request, response (đổi header, body) | mục 13.3 |
| Mô hình triển khai (deployment pattern) | Cách xếp thành phần lên các node, từ 0 đến 6 | mục 14.2 |
| Revision | Ảnh chụp cố định của API, tối đa 5 cho mỗi API | mục 19.1 |
| RPO, RTO | Lượng dữ liệu tối đa chấp nhận mất; thời gian để khôi phục | mục 16.3 |
| Scope | Quyền hẹp gắn vào token | mục 19.4 |
| Secure Vault | Cơ chế thay mật khẩu trong cấu hình bằng bí danh đã mã hoá | mục 15.3 |
| Siddhi | Ngôn ngữ xử lý luồng sự kiện mà Traffic Manager dùng | mục 20.2 |
| Stateless | Không giữ trạng thái: xoá node, dựng lại là chạy y như cũ | mục 16.2 |
| Subscription | Việc một Application đăng ký dùng một API, kèm gói giới hạn | mục 20.1 |
| Synapse | Bộ máy chuyển tiếp tin nhắn mà Gateway dựa vào | mục 13.3 |
| Tenant | Một tổ chức độc lập trong cùng một WSO2 | mục 13.2 |
| Throttling | Cách WSO2 gọi giới hạn tốc độ | mục 20 |
| Traffic Manager | Bộ máy đếm request và ra quyết định chặn | mục 20.2 |
| VHost | Tên máy và cổng dùng để ghép URL của API trên DevPortal | mục 19.1 |
| Wire log | Log in nguyên văn từng byte HTTP qua Gateway | mục 21.4 |

---

## 25. Tự kiểm tra cho DevOps

Tự trả lời trước khi mở đáp án.

1. Control plane và data plane khác nhau thế nào? Trong WSO2, thành phần nào thuộc mỗi bên, và bên nào được mở ra Internet?
2. Bạn sửa thẳng `api-manager.xml` trong container rồi khởi động lại. Chuyện gì xảy ra? Phải sửa ở đâu?
3. Vì sao xoá một node Gateway rồi dựng lại không mất API nào? Gateway lấy API từ đâu, vào lúc nào?
4. Bạn chạy ba Gateway. Một cái khởi động bình thường nhưng mọi request tới nó đều nhận 404 "The requested resource is not available". Bạn nghi gì trước tiên?
5. Vì sao bỏ `:ro` khỏi dòng gắn `deployment.toml` vẫn không hết cảnh báo khoá mã hoá? Sửa thế nào cho đúng?
6. Một cụm hai node, mỗi node tự sinh `[encryption] key` riêng. Chuyện gì sẽ hỏng?
7. Liveness và readiness khác nhau thế nào? Với WSO2 Gateway, dùng URL nào cho mỗi loại?
8. Client báo 429. Làm sao biết bị chặn vì gói subscription hay vì giới hạn của Application? Gateway có hỏi Traffic Manager ở mỗi request không?
9. Cần biết request của một API có tới backend không và backend mất bao lâu, mà không được khởi động lại server. Làm thế nào? Xong việc phải nhớ gì?
10. Muốn chặn ngay một API đang bị lạm dụng mà không gỡ deploy. Làm gì? Client nhận mã gì?
11. Trong mô hình 3, kể các cổng giữa Gateway và control plane hoặc Traffic Manager, kèm chiều kết nối và việc của mỗi cổng.
12. Sao lưu WSO2 gồm những gì? Gateway có cần sao lưu không?

<details>
<summary>Đáp án</summary>

1. Control plane là nơi đổi cấu hình (Publisher, DevPortal, Admin, Key Manager), không nằm trên đường đi của request. Data plane là Gateway, nơi request thật đi qua. Chỉ Gateway được mở ra Internet (qua cân bằng tải, cổng 8243); control plane chỉ mở cho mạng quản trị. Traffic Manager đứng riêng, chỉ nói chuyện với Gateway.
2. Sửa đó mất ngay khi khởi động lại, vì config mapper sinh lại `api-manager.xml` từ `deployment.toml` mỗi lần khởi động. Phải sửa `deployment.toml` (trong lab là [apim/deployment.toml](apim/deployment.toml)) rồi tạo lại container.
3. Gateway không giữ API trên đĩa (`synapse-configs/default/api` chỉ có `_OpenService_.xml`). Lúc khởi động, nó gọi API nội bộ `/internal/data/v1/...` của control plane để kéo mọi API, subscription, chính sách về bộ nhớ; sau đó nghe sự kiện qua JMS (5672) để kéo phần thay đổi.
4. `gateway_labels` của Gateway đó không khớp tên môi trường mà API được deploy (ví dụ gõ sai `Default`). Gateway chạy nhưng không nhận API nào. Kiểm bằng `GET /api/am/gateway/v2/apis` trên chính Gateway đó.
5. Lỗi không do chỉ-đọc mà do gắn **một file**: công cụ sinh khoá đổi tên file tạm đè lên `deployment.toml`, mà Linux không cho đổi tên đè lên điểm gắn ("Resource busy", gắn `rw` cũng vậy). Sửa đúng: tự đặt `[encryption] key`, tốt nhất là `key = "$env{APIM_ENCRYPTION_KEY}"` với khoá thật nằm ngoài git; làm trên volume trống rồi chạy lại kiểm thử.
6. Dữ liệu một node mã hoá thì node kia không giải mã được (secret của Key Manager, mật khẩu backend...). Lỗi xuất hiện lúc chạy và tuỳ request rơi vào node nào, rất khó lần. Tài liệu bắt buộc một khoá chung, đặt trước lần khởi động đầu.
7. Liveness: còn sống không, hỏng thì khởi động lại; dùng `http://<node>:9763/services/Version`. Readiness: đã nhận request được chưa, chưa thì rút khỏi cân bằng tải; dùng `https://<gateway>:9443/api/am/gateway/v2/server-startup-healthcheck`, trả 200 khi mọi API đã deploy xong.
8. Đọc mã trong body: `900804` là subscription, `900803` là Application (`900807`, `900809` là burst control của hai loại đó). Gateway không hỏi Traffic Manager ở mỗi request: nó gửi sự kiện đi sau và chỉ chặn khi đã nhận quyết định qua JMS, nên có thể vượt quota một chút.
9. Bật log API mức BASIC cho đúng API đó bằng DevOps REST API (`PUT /api/am/devops/v0/tenant-logs/carbon.super/apis/{apiId}`), rồi đọc `api.log`: có `REQUEST_OUT` là tới backend; hiệu thời gian `REQUEST_OUT` và `RESPONSE_IN` là thời gian ở backend. Xong phải tắt lại (`off`), và không dùng FULL với API có mật khẩu.
10. Chuyển API sang trạng thái BLOCKED (nút Block trong mục Lifecycle của Publisher, hoặc REST `change-lifecycle?action=Block`). Gateway chặn sau khoảng hai giây, ở `APIStatusHandler`, trước cả bước kiểm token; client nhận HTTP 503 với mã `700700` "API blocked". Hết sự cố thì chọn Re-Publish: subscription và token cũ dùng tiếp được.
11. Gateway gọi control plane ở 9443 (API nội bộ để kéo cấu hình, hỏi Key Manager); Gateway nối tới 5672 (hoặc 8672 có TLS) để nghe sự kiện của Event Hub và quyết định chặn; Gateway gửi sự kiện request tới Traffic Manager ở 9611, xác thực kênh đó ở 9711.
12. CSDL (`apim_db`, `shared_db`, bằng công cụ của hệ quản trị CSDL); cấu hình trong git; keystore và khoá mã hoá trong kho bí mật; một bản thư mục sản phẩm lúc lên production (với container thì image đóng vai trò này). Gateway không cần sao lưu vì không giữ trạng thái. Sao lưu phải được khôi phục thử định kỳ.

</details>

---

## 26. Tài liệu chính thức cho DevOps

Trang https://apim.docs.wso2.com chặn công cụ đọc tự động, nên mình đọc mã nguồn của chính các trang đó trong kho GitHub `wso2/docs-apim`, nhánh `4.7.0`. Link dưới trỏ vào kho đó; trên trang tài liệu, tìm theo đúng tên mục.

- **Kiến trúc, mô hình:** [Architecture and Key Components](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/get-started/apim-architecture.md), [Deployment Patterns](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/get-started/deployment-patterns.md), [All-in-One Deployment Overview](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/install-and-setup/setup/single-node/all-in-one-deployment-overview.md), [Simple Scalable Setup](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/install-and-setup/setup/distributed-deployment/deploying-wso2-api-m-in-a-simple-scalable-setup.md).
- **Cổng, sức khoẻ, production:** [Default Product Ports](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/reference/default-product-ports.md), [Basic Health Checks](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/install-and-setup/setup/deployment-best-practices/basic-health-checks.md), [Production Deployment Checklist](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/install-and-setup/setup/deployment-best-practices/production-deployment-guidelines.md), [Tuning Performance](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/install-and-setup/setup/deployment-best-practices/tuning-performance.md), [Backup and Recovery](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/install-and-setup/setup/deployment-best-practices/backup-recovery.md).
- **Bảo mật:** [Symmetric Encryption](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/install-and-setup/setup/security/encryption/symmetric-encryption.md), [Configuring Keystores](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/install-and-setup/setup/security/configuring-keystores/configuring-keystores-in-wso2-api-manager.md), [Working with Encrypted Passwords](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/install-and-setup/setup/security/logins-and-passwords/working-with-encrypted-passwords.md).
- **Phát hành API:** [API Revisions](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/api-design-manage/design/create-api/create-api-revisions.md), [API Lifecycle](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/api-design-manage/design/lifecycle-management/api-lifecycle.md), [CI/CD Using the CLI](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/apiops/cli/cicd-using-cli.md), [Getting Started with apictl](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/apiops/cli/getting-started-with-wso2-api-controller.md).
- **Giới hạn tốc độ, mở rộng:** [Understand Rate Limit Enforcement](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/api-gateway/rate-limiting/understand-rate-limit-enforcement.md), [Distributed Throttling](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/api-gateway/rate-limiting/distributed-throttling.md), [Scaling the Gateway](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/api-gateway/scaling-the-gateway.md).
- **Log:** [Configuring Logging](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/monitoring/observability/configuring-logging.md), [Monitoring API Logs](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/monitoring/observability/monitoring-api-logs.md), [Monitoring Correlation Logs](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/monitoring/observability/monitoring-correlation-logs.md).
- **Dữ liệu, nâng cấp:** [Managing Data Growth](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/install-and-setup/setup/setting-up-databases/managing-data-growth-and-improving-performance.md), [Upgrade WSO2 API Manager](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/install-and-setup/upgrading-wso2-api-manager/upgrading-api-manager.md).
- **Kubernetes:** [Deploying on Kubernetes](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/install-and-setup/setup/kubernetes-deployment/kubernetes/kubernetes-overview.md), [Pattern 3: Distributed Setup](https://github.com/wso2/docs-apim/blob/4.7.0/en/docs/install-and-setup/setup/kubernetes-deployment/kubernetes/am-pattern-3-acp-tm-gw.md), Helm chart [wso2/helm-apim](https://github.com/wso2/helm-apim) nhánh `4.7.x`.
- **Kubernetes nói chung:** [Configure Liveness, Readiness and Startup Probes](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/).
