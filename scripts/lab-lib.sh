# Hàm dùng chung cho scripts/seed-c.sh và scripts/test-luong-c.sh. File này để `source`, không chạy.
#
# Đăng nhập nrapp có hai bước (giống hệt trên web):
#   1. POST /api/auth/login  {email, password}  -> Auth gửi mã OTP 6 số qua email (qua RabbitMQ -> mail)
#   2. POST /api/auth/verify {email, otp}       -> trả access token (RS256) + refresh token
# Trong lab, "email" rơi vào Mailpit (SMTP giả), nên script đọc OTP bằng API của Mailpit.

GW="${GW:-http://localhost:8280/api}"   # WSO2 Gateway, cổng HTTP. HTTPS: https://localhost:8243/api
MAILPIT="${MAILPIT:-http://localhost:8025}"
STATE_DIR="${STATE_DIR:-.state}"

# pyjson <file> <biểu thức Python trên biến d>: đọc một giá trị trong file JSON.
pyjson() { python3 -c "import sys,json; d=json.load(open(sys.argv[1])); print($2)" "$1"; }

# jwt_part <token> <0|1>: in phần header (0) hoặc payload (1) của JWT dưới dạng JSON.
# JWT = base64url(header) . base64url(payload) . chữ ký; hai phần đầu ai cũng đọc được, không bí mật.
jwt_part() {
  python3 -c 'import sys,json,base64; p=sys.argv[1].split(".")[int(sys.argv[2])]; print(json.dumps(json.loads(base64.urlsafe_b64decode(p+"="*(-len(p)%4))), ensure_ascii=False))' "$1" "$2"
}

# latest_mail_id <email>: ID thư mới nhất gửi tới email này trong Mailpit (rỗng nếu chưa có thư).
latest_mail_id() {
  curl -sS "$MAILPIT/api/v1/search?query=to:$1&limit=1" \
    | python3 -c 'import sys,json; m=json.load(sys.stdin).get("messages") or [{}]; print(m[0].get("ID",""))'
}

# login_otp <email> <mật khẩu> <file kết quả>: đăng nhập đủ hai bước, ghi JSON của /verify ra file
# (có token, refreshToken, user). Auth chỉ cho xin OTP mới sau 60 giây, nên gặp 429 thì chờ rồi thử lại.
login_otp() {
  local email=$1 pass=$2 out=$3 before code id="" otp attempt i
  before=$(latest_mail_id "$email")
  for attempt in 1 2; do
    code=$(curl -sS -m 20 -o "$out.login" -w '%{http_code}' -X POST "$GW/auth/login" \
      -H 'Content-Type: application/json' -d "{\"email\":\"$email\",\"password\":\"$pass\"}")
    [ "$code" = 200 ] && break
    if [ "$code" = 429 ] && [ "$attempt" = 1 ]; then
      echo "   ($email vừa xin OTP chưa đủ 60 giây, Auth trả 429: chờ 61 giây rồi thử lại)" >&2
      sleep 61
      continue
    fi
    echo "   đăng nhập $email thất bại: HTTP $code $(cat "$out.login")" >&2
    return 1
  done
  for i in $(seq 1 40); do # chờ thư OTP mới tới Mailpit (tối đa khoảng 20 giây)
    id=$(latest_mail_id "$email")
    [ -n "$id" ] && [ "$id" != "$before" ] && break
    id=""
    sleep 0.5
  done
  [ -n "$id" ] || { echo "   không thấy thư OTP mới cho $email trong Mailpit" >&2; return 1; }
  otp=$(curl -sS "$MAILPIT/api/v1/message/$id" \
    | python3 -c 'import sys,json,re; print(re.search(r"\b(\d{6})\b", json.load(sys.stdin)["Text"]).group(1))')
  code=$(curl -sS -m 20 -o "$out" -w '%{http_code}' -X POST "$GW/auth/verify" \
    -H 'Content-Type: application/json' -d "{\"email\":\"$email\",\"otp\":\"$otp\"}")
  [ "$code" = 200 ] || { echo "   xác thực OTP của $email thất bại: HTTP $code $(cat "$out")" >&2; return 1; }
}
