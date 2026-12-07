# Common của User

Luồng HTTP: `main.ts` khởi động `AppModule` → `CoreModule` đăng ký middleware, logger và exception filter → `RequestIdMiddleware` gắn `x-request-id` → guard của route (nếu có) → DTO validation → controller → service. Khi có lỗi, `GlobalExceptionFilter` giữ định dạng phản hồi và ghi log kèm request ID.

| Thư mục trong `src/common` | Trách nhiệm |
| --- | --- |
| `decorators/` | `CurrentUser` đọc `request.user`; `GatewayRoles` khai báo role của route. |
| `filters/` | Chuyển exception thành HTTP response và ghi log. |
| `guards/` | Kiểm tra identity theo yêu cầu của từng route. |
| `interfaces/` | Kiểu dữ liệu người dùng và request context. |
| `logging/` | Một file `logger.ts` tạo logger, adapter cho service và flush log khi ứng dụng dừng. |
| `middleware/` | Nhận hoặc tạo request ID trước khi xử lý route. |
| `security/` | Kiểm tra chữ ký và thời hạn của header do Gateway ký. |
| `utils/` | Parse identity và chuẩn hóa lỗi. |

`GatewayIdentityGuard` kiểm tra chữ ký, identity và role trước khi gán `request.user`; mọi route cần identity (kể cả `GET api/user/user/:id`) dùng chung guard này nên gọi thẳng vào User mà không có chữ ký sẽ bị 401. Các route tương thích trả profile công khai vẫn theo cấu hình guard hiện tại trong controller.

Nghiệp vụ nằm ở `modules/user`; mọi truy vấn MongoDB nằm trong `user.repository.ts` và `profile-sync.repository.ts` (schema ở `schemas/`), bộ nhớ đệm hồ sơ dùng `ReadCache` ở `common/utils/read-cache.ts`. Consumer RabbitMQ gọi profile sync trực tiếp, không đi qua HTTP middleware hoặc guard. Profile sync vẫn cần để nhận thay đổi từ Auth.

Logger dùng `@nrapp/observability` trong repo Logger để xuất log và nối log theo request ID. Test đặt cạnh file được kiểm tra; chỉ tạo thư mục khi service thực sự cần.

## Kho dữ liệu

MongoDB, hai collection: `users` (email duy nhất) và `user_profile_sync_states` (version đã
xử lý và dấu xóa lâu dài). Hồ sơ là bản nhân bản từ Auth qua RabbitMQ, nên consumer phải
ghi version và hồ sơ trong cùng một giao dịch để event đến trễ hoặc sai thứ tự không làm
hồ sơ lùi hay sống lại; vì vậy cần replica set. Đây là dùng được và chi phí nhỏ (mỗi event
chạm hai tài liệu), không phải ưu tiên đổi.

Đánh giá đầy đủ và các quyết định đang chờ: [docs/DATA_STORES.md](../docs/DATA_STORES.md).
