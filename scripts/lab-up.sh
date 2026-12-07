#!/usr/bin/env bash
# Bật toàn bộ lab cấu hình C ở chế độ nền bằng một lệnh, chạy lại bao nhiêu lần cũng được:
#   1. docker compose up -d --build --wait   build image còn thiếu, chạy nền, đợi tới khi healthy
#   2. scripts/setup-wso2-c.sh               cấu hình WSO2 (chỉ chạy khi Gateway chưa có API,
#                                            hoặc khi gọi: scripts/lab-up.sh --setup)
#   3. scripts/seed-c.sh                     tạo hai tài khoản mẫu
# Tắt: docker compose stop (giữ dữ liệu) | docker compose down -v (xoá sạch, lần sau làm lại từ đầu).
set -euo pipefail
cd "$(dirname "$0")/.."
GW=http://localhost:8280/api

for cmd in docker curl python3; do
  command -v "$cmd" >/dev/null || { echo "Thiếu lệnh $cmd" >&2; exit 1; }
done
for dir in ../backend ../nrapp-user-web ../nrapp-admin-web; do
  [ -d "$dir" ] || { echo "Thiếu thư mục $dir (compose.yaml build mail và hai web từ đây)" >&2; exit 1; }
done

echo "== 1. Build và chạy nền mọi container, đợi healthy"
echo "   Lần đầu: tải image WSO2 (~1,5 GB) và build 6 image, có thể mất 10-15 phút. Các lần sau vài giây."
docker compose up -d --build --wait --wait-timeout 900

echo
echo "== 2. Cấu hình WSO2"
# Gateway nạp API từ CSDL sau khi khởi động; đợi tối đa 60 giây để phân biệt
# "chưa có API" (404) với "có API, thiếu token" (401). Lần chạy đầu tiên sẽ đợi đủ 60 giây.
echo "   Kiểm tra Gateway đã có API chưa (tối đa 60 giây)..."
code=000
for i in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$GW/todo/my-tasks" || true)
  [ "$code" = 401 ] && break
  sleep 2
done
if [ "$code" = 401 ] && [ "${1:-}" != "--setup" ]; then
  echo "   Gateway đã có API (thiếu token thì trả 401), bỏ qua. Muốn chạy lại: scripts/lab-up.sh --setup"
else
  scripts/setup-wso2-c.sh
fi

echo
echo "== 3. Tài khoản mẫu"
scripts/seed-c.sh

cat <<'EOF'

Lab đang chạy nền. Mở trên trình duyệt:
   Cổng nhân viên (user-web)   http://localhost:3002   nhanvien@nrapp.local / User@123
   Cổng quản trị (admin-web)   http://localhost:3003   admin@nrapp.local    / Admin@123
   Hộp thư OTP (Mailpit)       http://localhost:8025   đăng nhập xong thì lấy mã 6 số ở đây
   WSO2 Publisher/DevPortal    https://localhost:9443/publisher  /devportal  /admin  (admin / admin)
   RabbitMQ                    http://localhost:15672  nrapp / lab-only-rabbit
Kiểm thử tự động:  scripts/test-luong-c.sh
Xem log:           docker compose logs -f todo      (hoặc auth, user, apim, ...)
Tắt:               docker compose stop              (bật lại: scripts/lab-up.sh)
EOF
