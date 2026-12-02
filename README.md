# wso2-lab: cấu hình A (Todo đứng sau WSO2 API Manager)



```text
curl ──Bearer access token──▶ WSO2 Gateway :8243 ──X-JWT-Assertion (JWT RS256 do WSO2 ký)──▶ Todo :5003 ──▶ Mongo
                                  │  kiểm tra token, subscription, throttling
                              WSO2 Key Manager (cấp token)    ⟵ thay cho `gateway` + `auth` cũ
```

Chỉ có 3 container: `apim` (WSO2 4.7.0, CSDL H2 nhúng), `mongo` (Mongo thường), `todo`. Không có Auth, User, Mail, RabbitMQ, Redis.

## Chạy

```bash
cd /mnt/data/webnrapp/wso2-lab
docker compose up -d                  # APIM khởi động khoảng 75 giây, dùng khoảng 1,5 GiB RAM
./scripts/publish-todo-api.sh         # làm bằng REST những việc người dùng làm trên giao diện (9 bước, có in ra)
./scripts/smoke-test.sh               # 8 phép thử
docker compose down                   # dừng, giữ dữ liệu (thêm -v để xóa cả dữ liệu)
```

Giao diện (chứng chỉ tự ký nên trình duyệt sẽ cảnh báo), đăng nhập `admin` / `admin` (mặc định của image, chỉ dùng cho lab):
- Publisher: https://localhost:9443/publisher (xem API `TodoAPI`, revision, nơi deploy)
- Developer Portal: https://localhost:9443/devportal (xem Application `TodoLabApp`, subscription, key)
- Admin Portal: https://localhost:9443/admin (throttling policy, Gateway environment)

## Todo đã sửa gì so với bản gốc

Chỉ 3 chỗ, đều trong `todo/src` (đối chiếu với `../backend/todo`):
- `common/security/wso2-jwt.service.ts` (mới): xác minh `X-JWT-Assertion` bằng JWKS của APIM (RS256, kiểm `iss`, `exp`).
- `common/guards/roles.guard.ts`: khi `AUTH_MODE=wso2` thì dùng service trên thay cho chữ ký HMAC.
- `core/core.module.ts`: đăng ký service.

Khi `AUTH_MODE` khác `wso2` thì guard chạy đúng như bản gốc.

## Những gì quan sát được (đã chạy thật)

| # | Quan sát |
|---|---|
| 1 | WSO2 **không chuyển tiếp `Authorization`** xuống backend. Backend chỉ nhận đúng một header danh tính: `x-jwt-assertion` (cộng vài header kỹ thuật). |
| 2 | JWT này là RS256, `iss = wso2.org/products/am`, có `sub` (UUID), `enduser`, `subscriber`, `applicationname`, `apicontext`... **Không có claim role, không có `aud`.** |
| 3 | `kid` trong header JWT khác định dạng `kid` trong JWKS, nên guard thử từng khóa của JWKS thay vì tra theo `kid`. |
| 4 | Role: WSO2 không biết role của nrapp. Lab tự gán: `WSO2_ADMIN_SUBJECTS` (mặc định `admin@carbon.super`) là `admin`, còn lại là `user`. |
| 5 | Định danh: `sub` là UUID, còn Todo lưu `createdBy`/`assignedTo` là ObjectId của User. Lần đầu chạy bị lỗi 500 vì đúng chuyện này. Lab băm `sub` thành ObjectId cho có (`toInternalUserId`). **Hệ thống thật phải tra User nội bộ.** |
| 6 | Đường dẫn: gọi `/todo/1.0.0/my-tasks` thì Todo nhận `/api/todo/my-tasks` (context + version bị cắt, ghép với URL backend `http://todo:5003/api/todo`). |
| 7 | Khi backend không nối được, WSO2 đánh dấu endpoint `SUSPENDED` (lỗi `303001`) một lúc rồi tự thử lại. |
| 8 | JWT bị sửa payload hoặc bỏ chữ ký thì bị 401. **Nhưng một JWT thật vẫn gọi thẳng vào Todo được cho đến khi hết hạn**, khác với chữ ký HMAC cũ (hạn 5 phút, dùng một lần). Chặn bằng mạng (Todo chỉ cho WSO2 gọi tới) hoặc bằng claim `aud`/IP, không bằng JWT đơn thuần. |

## Giới hạn, chưa làm

- Chưa thử nhiều người dùng, nên **chưa kiểm chứng đường 403 theo role** (chỉ có người dùng `admin`).
- Chưa thử throttling/429 và chưa thử hết hạn token.
- Cổng `5003` đang mở ra máy để so sánh gọi thẳng; trong cách dùng thật nên đóng.
- `NODE_TLS_REJECT_UNAUTHORIZED=0` trong `compose.yaml` chỉ vì chứng chỉ mặc định của APIM tự ký.
- Image công khai `wso2/wso2am:4.7.0`, không phải image tự build của công ty; cấu hình là bản mặc định cộng `[apim.jwt]` (xem `apim/deployment.toml`).

## Bước tiếp theo gợi ý

- **Cấu hình B:** thêm `auth` làm Key Manager ngoài (cần đổi Auth sang RS256 + JWKS), để WSO2 xác minh token do Auth cấp.
- Thử trên giao diện: đổi throttling policy của Application xuống thấp, gọi liên tục để thấy 429.
