#!/usr/bin/env bash
# Tạo hai tài khoản mẫu cho cấu hình C và nâng tài khoản đầu tiên lên admin. Chạy lại được nhiều lần.
#
#   admin@nrapp.local    / Admin@123  "Quản trị viên Lab"  -> vai trò admin (giao việc)
#   nhanvien@nrapp.local / User@123   "Nguyễn Văn An"      -> vai trò user  (nhận việc)
#
# Vì sao phải đụng vào CSDL? Route đổi vai trò PATCH /api/auth/users/{id}/role chỉ admin gọi được,
# mà lúc đầu chưa có admin nào ("con gà và quả trứng"). Nên admin ĐẦU TIÊN được nâng thẳng trong
# bảng credentials của Auth (Postgres). Sau đó admin gọi chính route PATCH kia một lần để Auth ghi sự
# kiện vào outbox -> RabbitMQ -> User cập nhật hồ sơ (Mongo) cho khớp vai trò.
# Cần: docker compose up -d và scripts/setup-wso2-c.sh đã chạy (đăng ký đi qua WSO2).
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lab-lib.sh
mkdir -p "$STATE_DIR"

ACCOUNTS=(
  "admin@nrapp.local|Admin@123|Quản trị viên Lab"
  "nhanvien@nrapp.local|User@123|Nguyễn Văn An"
)
ADMIN_EMAIL=admin@nrapp.local
ADMIN_PASS=Admin@123

echo "== 1. Đăng ký tài khoản qua WSO2 (route công khai POST /api/auth/register)"
for acc in "${ACCOUNTS[@]}"; do
  IFS='|' read -r email pass name <<<"$acc"
  body=$(python3 -c 'import json,sys; print(json.dumps({"email":sys.argv[1],"password":sys.argv[2],"username":sys.argv[3]}, ensure_ascii=False))' "$email" "$pass" "$name")
  code=$(curl -sS -m 20 -o "$STATE_DIR/register.json" -w '%{http_code}' -X POST "$GW/auth/register" \
    -H 'Content-Type: application/json' -d "$body")
  case "$code" in
    201) echo "   $email: đã tạo" ;;
    400) echo "   $email: $(pyjson "$STATE_DIR/register.json" "d.get('message')")" ;; # đã có thì bỏ qua
    *) echo "   $email: lỗi HTTP $code $(cat "$STATE_DIR/register.json")" >&2; exit 1 ;;
  esac
done

psql() { docker compose exec -T postgres psql -U postgres -d nrapp -tAc "$1"; }
mongo_role() {
  docker compose exec -T mongo mongosh --quiet nrapp \
    --eval "const u = db.users.findOne({email: '$1'}); print(u ? u.role : '')"
}

echo "== 2. Nâng $ADMIN_EMAIL lên admin trong bảng credentials (Postgres của Auth)"
for i in $(seq 1 20); do # hồ sơ được tạo bất đồng bộ, đợi credentials có dòng của admin
  role=$(psql "SELECT role FROM credentials WHERE email = '$ADMIN_EMAIL'")
  [ -n "$role" ] && break
  sleep 0.5
done
if [ "$role" = admin ]; then
  echo "   đã là admin"
else
  psql "UPDATE credentials SET role = 'admin' WHERE email = '$ADMIN_EMAIL'" >/dev/null
  echo "   $role -> admin"
fi

echo "== 3. Đồng bộ vai trò sang hồ sơ bên User (Mongo)"
if [ "$(mongo_role "$ADMIN_EMAIL")" = admin ]; then
  echo "   hồ sơ đã có vai trò admin"
else
  login_otp "$ADMIN_EMAIL" "$ADMIN_PASS" "$STATE_DIR/login-admin.json"
  T=$(pyjson "$STATE_DIR/login-admin.json" "d['token']")
  ID=$(pyjson "$STATE_DIR/login-admin.json" "d['user']['_id']")
  # Ngay sau setup, Gateway có thể chưa nhận xong Key Manager/subscription (đồng bộ qua sự kiện),
  # nên 401/403 ở vài lần đầu thì thử lại.
  for i in $(seq 1 10); do
    code=$(curl -sS -m 20 -o "$STATE_DIR/role.json" -w '%{http_code}' -X PATCH "$GW/auth/users/$ID/role" \
      -H "Authorization: Bearer $T" -H 'Content-Type: application/json' -d '{"role":"admin"}')
    [ "$code" = 200 ] && break
    sleep 3
  done
  [ "$code" = 200 ] || { echo "   đổi vai trò thất bại: HTTP $code $(cat "$STATE_DIR/role.json")" >&2; exit 1; }
  echo "   PATCH /api/auth/users/$ID/role -> $(pyjson "$STATE_DIR/role.json" "d.get('message')")"
  for i in $(seq 1 30); do
    [ "$(mongo_role "$ADMIN_EMAIL")" = admin ] && break
    sleep 0.5
  done
  echo "   vai trò trong hồ sơ User: $(mongo_role "$ADMIN_EMAIL")"
fi

echo
echo "Tài khoản lab:"
for acc in "${ACCOUNTS[@]}"; do
  IFS='|' read -r email pass name <<<"$acc"
  printf '   %-22s mật khẩu %-10s vai trò %s\n' "$email" "$pass" "$(psql "SELECT role FROM credentials WHERE email = '$email'")"
done
