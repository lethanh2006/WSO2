#!/usr/bin/env bash
# Kiểm thử đầu-cuối cấu hình C chỉ bằng curl, đúng luồng nghiệp vụ trên web:
#   đăng nhập OTP -> admin giao việc -> nhân viên nhận, làm, báo tiến độ -> admin xem tình hình
# kèm các phép thử "phải bị chặn": không token, sai vai trò, token bị sửa, gọi vòng qua WSO2.
# Mỗi phép thử in một dòng [ĐẠT]/[LỖI] kèm mã HTTP; thoát mã 1 nếu có dòng [LỖI].
# Cần: scripts/lab-up.sh đã chạy (hoặc compose up + setup-wso2-c.sh + seed-c.sh).
# Lưu ý: mỗi lần chạy xin OTP cho 2 tài khoản; chạy lại trong vòng 60 giây sẽ phải chờ (Auth giới hạn).
set -uo pipefail
cd "$(dirname "$0")/.."
source scripts/lab-lib.sh
OUT="$STATE_DIR/test-c"
mkdir -p "$OUT"
TODO_DIRECT="http://localhost:5003/api/todo" # cổng Todo mở ra máy CHỈ để thử gọi vòng qua WSO2
PASS=0
FAIL=0

pass() { PASS=$((PASS + 1)); printf '  [ĐẠT] %s\n' "$1"; }
fail() { FAIL=$((FAIL + 1)); printf '  [LỖI] %s\n' "$1"; }

# Tóm tắt lý do từ chối trong phản hồi lỗi (mã lỗi WSO2 900xxx hoặc message của service).
reason() {
  python3 -c '
import json,re,sys
raw=open(sys.argv[1],encoding="utf-8",errors="replace").read()
try: d=json.loads(raw)
except Exception:
    m=re.search(r"<soapenv:Text[^>]*>(.*?)<", raw)   # Gateway trả lỗi dạng SOAP khi chính nó gặp sự cố
    if m: print("  <- lỗi SOAP:", m.group(1)[:90])
    sys.exit()
m=d.get("message"); c=d.get("code")
if isinstance(m,list): m="; ".join(map(str,m))
print("  <-", " ".join(str(x) for x in (c,m) if x)[:100])' "$OUT/body.json"
}

# check <mô tả> <mã HTTP mong đợi> <tham số curl...>: gọi một lần, so mã HTTP; thân phản hồi ở body.json.
check() {
  local name=$1 want=$2 got why=""
  shift 2
  got=$(curl -sS -m 20 -o "$OUT/body.json" -w '%{http_code}' "$@")
  [ "$got" -ge 400 ] 2>/dev/null && why=$(reason)
  if [ "$got" = "$want" ]; then pass "$got  $name$why"; else fail "$got  $name (mong đợi $want): $(head -c 300 "$OUT/body.json")"; fi
}

# check_blocked <mô tả> <tham số curl...>: request phải bị WSO2 chặn. Thường là 401, nhưng WSO2 4.7.0
# trả 500 (900900) khi gặp lần đầu một token hỏng và cả khi JWT thiếu claim iat (xem báo cáo).
# Mục 7 kiểm thêm rằng các request này không tới được Todo.
check_blocked() {
  local name=$1 got
  shift
  got=$(curl -sS -m 20 -o "$OUT/body.json" -w '%{http_code}' "$@")
  case "$got" in
    401 | 500) pass "$got  $name$(reason)" ;;
    *) fail "$got  $name (mong đợi bị chặn, 401 hoặc 500): $(head -c 300 "$OUT/body.json")" ;;
  esac
}

# expect <mô tả> <biểu thức Python trên d = JSON của lần gọi ngay trước>: kiểm nội dung phản hồi.
expect() {
  if python3 -c "import json,sys; d=json.load(open(sys.argv[1])); sys.exit(0 if ($2) else 1)" "$OUT/body.json" 2>/dev/null; then
    pass "     $1"
  else
    fail "     $1: $(head -c 300 "$OUT/body.json")"
  fi
}

uuid() { python3 -c 'import uuid; print(uuid.uuid4())'; }
# Gắn X-Request-Id này vào mọi request phải bị chặn; Todo ghi request id vào log, nên mục 7 tìm nó
# trong log Todo để chứng minh không request nào lọt qua WSO2.
RID_BLOCKED=$(uuid)
B=(-H "X-Request-Id: $RID_BLOCKED")
b64url() { python3 -c 'import sys,base64; print(base64.urlsafe_b64encode(sys.argv[1].encode()).decode().rstrip("="))' "$1"; }
J=(-H 'Content-Type: application/json')

echo "== 1. WSO2 chặn ngay ở cổng (chưa cần đăng nhập)"
check "không có token" 401 "$GW/todo/my-tasks" "${B[@]}"
check_blocked "token rác Gateway chưa gặp lần nào" "$GW/todo/my-tasks" "${B[@]}" -H "Authorization: Bearer rac.$RANDOM.$RANDOM"
NO_IAT="$(b64url '{"alg":"RS256","typ":"JWT"}').$(b64url '{"iss":"nrapp-auth","azp":"nrapp-web","sub":"x"}').ZmFrZQ"
check_blocked "JWT tự chế: iss=nrapp-auth nhưng chữ ký giả, thiếu iat" "$GW/todo/my-tasks" "${B[@]}" -H "Authorization: Bearer $NO_IAT"
check "route nội bộ không publish: POST /auth/introspect" 404 -X POST "$GW/auth/introspect"
check "route nội bộ không publish: GET /auth/jwks" 404 "$GW/auth/jwks"
check "route công khai /auth/login với mật khẩu sai (Auth trả 400)" 400 -X POST "$GW/auth/login" "${J[@]}" \
  -d '{"email":"nhanvien@nrapp.local","password":"sai-mat-khau"}'

echo
echo "== 2. Đăng nhập hai bước: mật khẩu -> OTP (đọc trong Mailpit) -> token"
for who in admin nv; do
  if [ $who = admin ]; then email=admin@nrapp.local pass=Admin@123; else email=nhanvien@nrapp.local pass=User@123; fi
  if login_otp "$email" "$pass" "$OUT/$who.json"; then
    pass "200  $email đăng nhập được"
  else
    fail "$email không đăng nhập được, dừng ở đây"
    exit 1
  fi
done
AT=$(pyjson "$OUT/admin.json" "d['token']")
NT=$(pyjson "$OUT/nv.json" "d['token']")
NREF=$(pyjson "$OUT/nv.json" "d['refreshToken']")
ADMIN_ID=$(pyjson "$OUT/admin.json" "d['user']['_id']")
NV_ID=$(pyjson "$OUT/nv.json" "d['user']['_id']")
A=(-H "Authorization: Bearer $AT")
N=(-H "Authorization: Bearer $NT")
jwt_part "$NT" 0 >"$OUT/body.json"
expect "header token: alg=RS256, có kid (WSO2 dùng kid để chọn khoá trong JWKS)" "d['alg']=='RS256' and d.get('kid')"
jwt_part "$NT" 1 >"$OUT/body.json"
expect "payload token: iss=nrapp-auth, azp=nrapp-web, sub=id người dùng, role=user" \
  "d['iss']=='nrapp-auth' and d['azp']=='nrapp-web' and d['sub']=='$NV_ID' and d['role']=='user'"
echo "       thời hạn access token: $(pyjson "$OUT/body.json" "d['exp']-d['iat']") giây"

echo
echo "== 3. Admin giao việc"
check "admin GET /auth/me" 200 "$GW/auth/me" "${A[@]}"
check "admin GET /user/user/all (danh bạ để chọn người)" 200 "$GW/user/user/all" "${A[@]}"
expect "danh bạ có nhanvien@nrapp.local" "any(u['_id']=='$NV_ID' for u in d['users'])"
TITLE="E2E cấu hình C $(date +%H:%M:%S)"
DEADLINE=$(date -u -d '+3 days' +%Y-%m-%dT10:00:00.000Z)
BODY=$(python3 -c 'import json,sys; print(json.dumps({"title":sys.argv[1],"description":"Tạo bởi scripts/test-luong-c.sh","priority":"high","deadline":sys.argv[2],"assignedTo":sys.argv[3]}, ensure_ascii=False))' "$TITLE" "$DEADLINE" "$NV_ID")
check "admin POST /todo: tạo việc, giao cho Nguyễn Văn An" 201 -X POST "$GW/todo" "${A[@]}" "${J[@]}" -d "$BODY"
TASK=$(pyjson "$OUT/body.json" "d['task']['_id']")
check "admin POST /todo: thêm một việc KHÔNG giao cho ai (dùng ở mục 6)" 201 -X POST "$GW/todo" "${A[@]}" "${J[@]}" \
  -d '{"title":"E2E việc không giao","priority":"low"}'
OTHER=$(pyjson "$OUT/body.json" "d['task']['_id']")

echo
echo "== 4. Nhân viên nhận việc và làm"
RID_OK=$(uuid)
check "nhân viên GET /todo/my-tasks" 200 "$GW/todo/my-tasks" "${N[@]}" -H "X-Request-Id: $RID_OK"
expect "thấy việc vừa được giao" "any(t['_id']=='$TASK' for t in d['tasks'])"
check "nhân viên nhảy cóc todo -> done (sai quy trình, Todo trả 409)" 409 -X PATCH "$GW/todo/$TASK/status" "${N[@]}" "${J[@]}" -d '{"status":"done"}'
check "nhân viên chuyển sang in_progress" 200 -X PATCH "$GW/todo/$TASK/status" "${N[@]}" "${J[@]}" -d '{"status":"in_progress"}'
check "nhân viên báo tiến độ 60%" 200 -X PATCH "$GW/todo/$TASK/progress" "${N[@]}" "${J[@]}" -d '{"progress":60}'

echo
echo "== 5. Admin xem tình hình"
check "admin GET /todo (danh sách cả đội)" 200 "$GW/todo?limit=100" "${A[@]}"
expect "việc test: in_progress, 60%, người phụ trách có tên 'Nguyễn Văn An'" \
  "any(t['_id']=='$TASK' and t['status']=='in_progress' and t['progress']==60 and t['assignedTo']['username']=='Nguyễn Văn An' for t in d['tasks'])"
check "nhân viên báo hoàn thành (done)" 200 -X PATCH "$GW/todo/$TASK/status" "${N[@]}" "${J[@]}" -d '{"status":"done"}'
check "admin GET /todo/{id}" 200 "$GW/todo/$TASK" "${A[@]}"
expect "admin thấy status=done, progress=100" "d['task']['status']=='done' and d['task']['progress']==100"

echo
echo "== 6. Phân quyền: nhân viên không làm được việc của admin"
check "nhân viên POST /todo (tạo việc)" 403 -X POST "$GW/todo" "${N[@]}" "${J[@]}" -d '{"title":"tự giao"}'
check "nhân viên GET /todo (xem việc cả đội)" 403 "$GW/todo" "${N[@]}"
check "nhân viên GET /todo/{id} của việc không giao cho mình" 403 "$GW/todo/$OTHER" "${N[@]}"
check "nhân viên GET /auth/users/{id admin}" 403 "$GW/auth/users/$ADMIN_ID" "${N[@]}"
check "nhân viên tự nâng quyền PATCH /auth/users/{mình}/role" 403 -X PATCH "$GW/auth/users/$NV_ID/role" "${N[@]}" "${J[@]}" -d '{"role":"admin"}'
FAKE_USER=$(printf '{"_id":"%s","role":"admin"}' "$NV_ID" | base64 -w0)
check "nhân viên gửi kèm header x-user-payload giả role=admin" 403 -X POST "$GW/todo" "${N[@]}" "${J[@]}" \
  -H "x-user-payload: $FAKE_USER" -d '{"title":"giả admin"}'

echo
echo "== 7. Token bị sửa, gọi vòng qua WSO2"
TAMPERED=$(python3 - "$NT" <<'PY'
import sys,json,base64
h,p,s=sys.argv[1].split(".")
d=json.loads(base64.urlsafe_b64decode(p+"="*(-len(p)%4)))
d["role"]="admin"; d["user"]["role"]="admin"          # sửa payload, giữ nguyên chữ ký cũ
print(h+"."+base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")+"."+s)
PY
)
check "token nhân viên bị sửa role=admin (chữ ký không còn khớp)" 401 "$GW/todo" "${B[@]}" -H "Authorization: Bearer $TAMPERED"
check "gọi thẳng Todo :5003 bằng access token của Auth (không có X-JWT-Assertion)" 401 "$TODO_DIRECT/my-tasks" "${N[@]}"
FAKE_JWT="$(b64url '{"alg":"RS256","typ":"JWT"}').$(b64url "{\"iss\":\"wso2.org/products/am\",\"sub\":\"$NV_ID\",\"role\":\"admin\",\"exp\":$(($(date +%s) + 600))}").ZmFrZQ"
check "gọi thẳng Todo với X-JWT-Assertion tự chế" 401 "$TODO_DIRECT/my-tasks" -H "X-JWT-Assertion: $FAKE_JWT"
check "gọi thẳng Todo với x-user-payload kiểu Gateway cũ" 401 "$TODO_DIRECT/my-tasks" -H "x-user-payload: $FAKE_USER"
todo_log_has() { docker compose logs --no-log-prefix --since 15m todo 2>/dev/null | grep -c "$1"; }
if [ "$(todo_log_has "$RID_OK")" -gt 0 ]; then
  pass "     đối chứng: request hợp lệ ở mục 4 có hiện trong log Todo (request id $RID_OK)"
else
  fail "     đối chứng: không thấy request id $RID_OK trong log Todo, phép kiểm dưới đây không đáng tin"
fi
if [ "$(todo_log_has "$RID_BLOCKED")" = 0 ]; then
  pass "     không request nào bị WSO2 chặn (mục 1 và token bị sửa) lọt tới Todo"
else
  fail "     có request bị chặn mà vẫn tới Todo (request id $RID_BLOCKED)"
fi

echo
echo "== 8. Làm mới token (refresh token dùng được đúng một lần)"
check "POST /auth/refresh" 200 -X POST "$GW/auth/refresh" "${J[@]}" -d "{\"refreshToken\":\"$NREF\"}"
NT2=$(pyjson "$OUT/body.json" "d['token']")
check "access token mới gọi được /todo/my-tasks" 200 "$GW/todo/my-tasks" -H "Authorization: Bearer $NT2"
check "dùng lại refresh token cũ lần hai" 401 -X POST "$GW/auth/refresh" "${J[@]}" -d "{\"refreshToken\":\"$NREF\"}"

echo
echo "== 9. Dọn dữ liệu test"
check "admin DELETE /todo/{việc test}" 200 -X DELETE "$GW/todo/$TASK" "${A[@]}"
check "admin DELETE /todo/{việc không giao}" 200 -X DELETE "$GW/todo/$OTHER" "${A[@]}"

echo
echo "== 10. Bằng chứng: claim trong X-JWT-Assertion (JWT do WSO2 ký) mà Todo vừa nhận"
docker compose logs --no-log-prefix --since 5m todo 2>/dev/null | grep 'Backend JWT claims' | tail -1 \
  | python3 -c '
import sys,json,re
line=sys.stdin.read()
m=re.search(r"Backend JWT claims: (\{.*?\}) \{\"severity", line)
if not m: print("  (không thấy log; cần WSO2_DEBUG_CLAIMS=true cho todo)"); sys.exit()
d=json.loads(m.group(1)); w="http://wso2.org/claims/"
for k in ("iss","sub",w+"enduser",w+"applicationname",w+"apiname",w+"keytype","role","azp"):
    print("  %-40s %s" % (k, d.get(k)))
print("  %-40s %s giây" % ("exp - iat", d["exp"]-d["iat"]))'

echo
echo "Tổng: $PASS đạt, $FAIL lỗi."
[ "$FAIL" = 0 ]
