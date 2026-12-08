# wso2-lab: nrapp chạy sau WSO2 API Manager

Lab thay `gateway` của nrapp bằng WSO2 API Manager 4.7.0 (image công khai `wso2/wso2am:4.7.0`), chạy bằng Docker Compose trên máy.

| Cấu hình | Nội dung | Tài liệu |
| --- | --- | --- |
| A | Chỉ Todo sau WSO2; WSO2 tự cấp token (Key Manager nội bộ). API `TodoAPI` ở `/todo/1.0.0` | [HUONG-DAN.md](HUONG-DAN.md), mục "Cấu hình A" bên dưới |
| B | Auth của nrapp làm Key Manager ngoài: WSO2 chỉ kiểm token do Auth cấp | Gộp vào C |
| **C** | Cơ chế B + đủ hệ thống (Auth, User, Mail, Postgres, Redis, RabbitMQ, Mailpit) + hai web. Test được luồng đăng nhập OTP → giao việc → theo dõi | **[BAO-CAO-CAU-HINH-C.pdf](BAO-CAO-CAU-HINH-C.pdf)** (bản để đọc, kèm ảnh); nguồn [BAO-CAO-CAU-HINH-C.md](BAO-CAO-CAU-HINH-C.md) |

Báo cáo cấu hình C có hai phần: **Phần I** (mục 1 đến 12) dựng, chạy, kiểm thử lab; **Phần II** (mục 13 đến 26) giải thích WSO2 cho người làm DevOps: các thành phần và đường đi của request, bản phân phối và mô hình triển khai, `deployment.toml`, dữ liệu, khoá, cổng, phát hành API, giới hạn tốc độ, health check, log, mã lỗi, Kubernetes, danh sách kiểm tra trước production, từ điển thuật ngữ.

Khoá học Docker và Kubernetes đi kèm lab: [hoc/README.md](hoc/README.md).

## Chạy nhanh (cấu hình C)

```bash
cd /mnt/data/webnrapp/wso2-lab
scripts/lab-up.sh          # build, chạy nền, cấu hình WSO2, tạo tài khoản mẫu (chạy lại được)
scripts/test-luong-c.sh    # 42 phép thử bằng curl
docker compose stop        # tắt, giữ dữ liệu (down -v để xoá sạch)
```

| Địa chỉ | Là gì | Đăng nhập |
| --- | --- | --- |
| http://localhost:3002 | Cổng nhân viên | `nhanvien@nrapp.local` / `User@123` |
| http://localhost:3003 | Cổng quản trị | `admin@nrapp.local` / `Admin@123` |
| http://localhost:8025 | Mailpit: lấy mã OTP | |
| https://localhost:9443/publisher, `/devportal`, `/admin` | Giao diện WSO2 | `admin` / `admin` |

Mật khẩu chỉ dùng cho lab. Chi tiết, ảnh chụp, giới hạn: [BAO-CAO-CAU-HINH-C.pdf](BAO-CAO-CAU-HINH-C.pdf).

## Thư mục

| Đường dẫn | Nội dung |
| --- | --- |
| `compose.yaml` | 13 service của cấu hình C (cấu hình A vẫn chạy trên cùng stack) |
| `apim/deployment.toml` | Cấu hình WSO2: bật Backend JWT, đặt chỉ mục tìm kiếm vào volume |
| `apim/*-openapi.json` | Route nạp vào WSO2, lấy từ OpenAPI của Gateway cũ (`gateway-openapi.snapshot.json`) |
| `auth/`, `user/`, `todo/` | Service nrapp chép từ `../backend` rồi sửa để chạy sau WSO2 |
| `web/Dockerfile` | Build hai web Next.js mà không sửa repo web |
| `scripts/lab-up.sh` | Bật cả lab cấu hình C |
| `scripts/setup-wso2-c.sh` | Cấu hình WSO2 cho C: Key Manager, 3 API, Application |
| `scripts/seed-c.sh` | Tạo tài khoản mẫu |
| `scripts/test-luong-c.sh`, `lab-lib.sh` | Kiểm thử đầu-cuối bằng curl |
| `scripts/publish-todo-api.sh`, `smoke-test.sh` | Cấu hình A |
| `BAO-CAO-CAU-HINH-C.pdf` | Báo cáo cấu hình C bản PDF (70 trang, hai phần): bìa, mục lục, ảnh chụp, số trang, phụ lục đáp án. Sinh ra từ file `.md` cùng tên |
| `bao-cao/xuat-pdf.py`, `bao-cao/pdf.css` | Xuất lại PDF sau khi sửa báo cáo: `python3 bao-cao/xuat-pdf.py` (cần `google-chrome`, `poppler-utils`, `python3-markdown-it`) |
| `bao-cao/anh/` | Ảnh chụp của báo cáo |
| `hoc/` | Khoá học Docker, Kubernetes |
| `.state/` | Token, id sinh ra khi chạy script. Không commit |

## Cấu hình A (giữ lại để đối chiếu)

```text
curl ──Bearer access token──▶ WSO2 Gateway :8243 ──X-JWT-Assertion (JWT RS256 do WSO2 ký)──▶ Todo :5003 ──▶ Mongo
                                  │  kiểm tra token, subscription, throttling
                              WSO2 Key Manager (cấp token)    ⟵ thay cho `gateway` + `auth` cũ
```

Chạy trên cùng stack với cấu hình C (bật bằng `scripts/lab-up.sh` hoặc `docker compose up -d`):

```bash
./scripts/publish-todo-api.sh   # tạo hoặc cập nhật API TodoAPI, Application TodoLabApp, lấy token (9 bước, có in ra)
./scripts/smoke-test.sh         # 8 phép thử
```

**Đã sửa ngày 7/12/2026:** trước đó `publish-todo-api.sh` chạy lần hai thì hỏng ở bước 8 ("Error while generating new consumer secret", rồi `invalid_client`). Nguyên nhân: WSO2 4.7.0 bật sẵn chế độ nhiều secret cho một client (`oauth.multiple_client_secrets.enable = true`), nên secret chỉ hiện một lần lúc tạo, `GET oauth-keys` chỉ trả bản che (`NcP*****...`), và đường cũ `regenerate-secret` bị từ chối. Script nay dùng đường mới `generate-secret`. Đã thử trên hai WSO2 4.7.0 mới tinh: lỗi y hệt, có hay không có khoá `[encryption]` cũng vậy, nên không phải do khoá mã hoá như từng nghi. Chi tiết ở mục 17.2 của báo cáo.

Bản `compose.yaml` gốc của cấu hình A (3 container): `git show 99c2b64:compose.yaml`.

### Những gì quan sát được ở cấu hình A (đã chạy thật)

| # | Quan sát |
|---|---|
| 1 | WSO2 **không chuyển tiếp `Authorization`** xuống backend. Backend chỉ nhận đúng một header danh tính: `x-jwt-assertion` (cộng vài header kỹ thuật). |
| 2 | JWT này là RS256, `iss = wso2.org/products/am`, có `sub` (UUID), `enduser`, `subscriber`, `applicationname`, `apicontext`... **Không có claim role, không có `aud`.** |
| 3 | `kid` trong header JWT khác định dạng `kid` trong JWKS, nên guard thử từng khóa của JWKS thay vì tra theo `kid`. |
| 4 | Role: WSO2 không biết role của nrapp. Lab tự gán: `WSO2_ADMIN_SUBJECTS` (mặc định `admin@carbon.super`) là `admin`, còn lại là `user`. Cấu hình C hết vấn đề này vì WSO2 chép claim `role` từ token của Auth. |
| 5 | Định danh: `sub` là UUID, còn Todo lưu `createdBy`/`assignedTo` là ObjectId của User. Lab băm `sub` thành ObjectId cho có. Năm việc tạo ở cấu hình A vì thế hiện người tạo là "Người dùng" trong web. Cấu hình C dùng `sub` = id thật của User. |
| 6 | Đường dẫn: gọi `/todo/1.0.0/my-tasks` thì Todo nhận `/api/todo/my-tasks` (context + version bị cắt, ghép với URL backend `http://todo:5003/api/todo`). |
| 7 | Khi backend không nối được, WSO2 đánh dấu endpoint `SUSPENDED` (lỗi `303001`) một lúc rồi tự thử lại. |
| 8 | JWT bị sửa payload hoặc bỏ chữ ký thì bị 401. **Nhưng một JWT thật vẫn gọi thẳng vào Todo được cho đến khi hết hạn**, khác với chữ ký HMAC cũ (hạn 5 phút, dùng một lần). Chặn bằng mạng (Todo chỉ cho WSO2 gọi tới) hoặc bằng claim `aud`/IP, không bằng JWT đơn thuần. |

### Giới hạn của cấu hình A

- Chỉ có một người dùng WSO2 (`admin`), nên không kiểm được đường 403 theo vai trò. Cấu hình C đã kiểm (mục 6 của báo cáo).
- `NODE_TLS_REJECT_UNAUTHORIZED=0` chỉ vì chứng chỉ mặc định của APIM tự ký.
