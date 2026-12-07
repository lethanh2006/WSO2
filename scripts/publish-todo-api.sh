#!/usr/bin/env bash
# Làm bằng REST đúng những việc người dùng làm trên giao diện WSO2:
#   Publisher : tạo API Todo -> tạo revision -> deploy lên Gateway "Default" -> publish
#   DevPortal : tạo Application -> subscribe API -> sinh key -> lấy access token
# In ra từng bước để đối chiếu với giao diện https://localhost:9443/publisher và /devportal.
set -euo pipefail

HOST="${APIM_HOST:-https://localhost:9443}"
ADMIN_USER="${APIM_ADMIN_USER:-admin}"
ADMIN_PASS="${APIM_ADMIN_PASS:-admin}" # mặc định của image, chỉ dùng cho lab
API_NAME="TodoAPI"
API_CONTEXT="/todo"
API_VERSION="1.0.0"
BACKEND="${TODO_BACKEND_URL:-http://todo:5003/api/todo}" # địa chỉ Todo nhìn từ trong mạng Compose
APP_NAME="TodoLabApp"
OUT_DIR="$(cd "$(dirname "$0")/.." && pwd)/.state"
mkdir -p "$OUT_DIR"

step() { printf '\n== %s\n' "$*"; }
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print($1)"; }
curlj() { curl -ksS -H 'Content-Type: application/json' "$@"; }

step "1. Đăng ký OAuth client (DCR) để script gọi được REST API của APIM"
DCR=$(curlj -u "$ADMIN_USER:$ADMIN_PASS" -X POST "$HOST/client-registration/v0.17/register" \
  -d '{"clientName":"todo-lab-script","owner":"'"$ADMIN_USER"'","grantType":"password refresh_token client_credentials","saasApp":true}')
CID=$(printf '%s' "$DCR" | json "d['clientId']")
CSEC=$(printf '%s' "$DCR" | json "d['clientSecret']")
basic=$(printf '%s:%s' "$CID" "$CSEC" | base64 -w0)

token() { # token <scopes>
  curl -ksS -X POST "$HOST/oauth2/token" -H "Authorization: Basic $basic" \
    -d "grant_type=password&username=$ADMIN_USER&password=$ADMIN_PASS&scope=$1" | json "d['access_token']"
}

step "2. Lấy token quản trị (scope Publisher)"
PUB=$(token "apim:api_view apim:api_create apim:api_publish apim:api_manage")
auth_pub=(-H "Authorization: Bearer $PUB")

step "3. Publisher: nạp API $API_NAME ($API_CONTEXT/$API_VERSION) từ apim/todo-openapi.json, backend $BACKEND"
# apim/todo-openapi.json là 13 route /api/todo lấy từ OpenAPI của Gateway cũ (scripts/make-todo-openapi.py).
# Mỗi route thành một resource riêng, route không khai báo thì Gateway chặn (404/405).
OPENAPI="$(cd "$(dirname "$0")/.." && pwd)/apim/todo-openapi.json"
API_ID=$(curlj "${auth_pub[@]}" "$HOST/api/am/publisher/v4/apis?query=name:$API_NAME" \
  | json "next((a['id'] for a in d.get('list',[]) if a['name']=='$API_NAME'), '')")
if [ -z "$API_ID" ]; then
  PROPS=$(python3 - "$API_NAME" "$API_CONTEXT" "$API_VERSION" "$BACKEND" <<'PY'
import json,sys
name,ctx,ver,backend=sys.argv[1:5]
print(json.dumps({
  "name":name,"context":ctx,"version":ver,"policies":["Unlimited"],
  "endpointConfig":{"endpoint_type":"http",
    "production_endpoints":{"url":backend},"sandbox_endpoints":{"url":backend}},
  "securityScheme":["oauth2"],"gatewayType":"wso2/synapse",
}))
PY
)
  API_ID=$(curl -ksS "${auth_pub[@]}" -X POST "$HOST/api/am/publisher/v4/apis/import-openapi" \
    -F "file=@$OPENAPI;type=application/json" -F "additionalProperties=$PROPS" | json "d['id']")
  echo "   đã tạo API id=$API_ID"
else
  curl -ksS "${auth_pub[@]}" -X PUT "$HOST/api/am/publisher/v4/apis/$API_ID/swagger" \
    -F "apiDefinition=@$OPENAPI;type=application/json" >/dev/null
  echo "   API đã có (id=$API_ID), đã cập nhật lại resource từ OpenAPI"
fi

step "4. Publisher: tạo revision và deploy lên Gateway 'Default'"
# WSO2 giữ tối đa 5 revision mỗi API: xóa revision cũ nhất đang không deploy trước khi tạo mới.
REVS=$(curlj "${auth_pub[@]}" "$HOST/api/am/publisher/v4/apis/$API_ID/revisions")
if [ "$(printf '%s' "$REVS" | json "d.get('count',0)")" -ge 5 ]; then
  OLD=$(printf '%s' "$REVS" | json "next((r['id'] for r in d['list'] if not r.get('deploymentInfo')), '')")
  [ -n "$OLD" ] && curlj "${auth_pub[@]}" -X DELETE "$HOST/api/am/publisher/v4/apis/$API_ID/revisions/$OLD" >/dev/null
fi
REV=$(curlj "${auth_pub[@]}" -X POST "$HOST/api/am/publisher/v4/apis/$API_ID/revisions" \
  -d '{"description":"lab"}' | json "d['id']")
curlj "${auth_pub[@]}" -X POST "$HOST/api/am/publisher/v4/apis/$API_ID/deploy-revision?revisionId=$REV" \
  -d '[{"name":"Default","vhost":"localhost","displayOnDevportal":true}]' >/dev/null
echo "   revision=$REV"

step "5. Publisher: chuyển trạng thái sang PUBLISHED"
curlj "${auth_pub[@]}" -X POST "$HOST/api/am/publisher/v4/apis/change-lifecycle?apiId=$API_ID&action=Publish" >/dev/null || true

step "6. DevPortal: tạo Application $APP_NAME"
DEV=$(token "apim:subscribe apim:app_manage apim:sub_manage apim:app_update")
auth_dev=(-H "Authorization: Bearer $DEV")
APP_ID=$(curlj "${auth_dev[@]}" "$HOST/api/am/devportal/v3/applications?query=$APP_NAME" \
  | json "next((a['applicationId'] for a in d.get('list',[]) if a['name']=='$APP_NAME'), '')")
if [ -z "$APP_ID" ]; then
  APP_ID=$(curlj "${auth_dev[@]}" -X POST "$HOST/api/am/devportal/v3/applications" \
    -d '{"name":"'"$APP_NAME"'","throttlingPolicy":"Unlimited","tokenType":"JWT"}' | json "d['applicationId']")
fi
echo "   applicationId=$APP_ID"

step "7. DevPortal: subscribe Application vào API"
curlj "${auth_dev[@]}" -X POST "$HOST/api/am/devportal/v3/subscriptions" \
  -d '{"applicationId":"'"$APP_ID"'","apiId":"'"$API_ID"'","throttlingPolicy":"Unlimited"}' >/dev/null || \
  echo "   (đã subscribe từ trước hoặc API chưa PUBLISHED)"

step "8. DevPortal: lấy key (consumer key/secret) của Application, chưa có thì sinh"
KEYS=$(curlj "${auth_dev[@]}" "$HOST/api/am/devportal/v3/applications/$APP_ID/oauth-keys" \
  | json "json.dumps(next((k for k in d.get('list',[]) if k.get('keyType')=='PRODUCTION' and k.get('keyManager')=='Resident Key Manager'), {}))")
if [ "$(printf '%s' "$KEYS" | json "bool(d.get('consumerKey'))")" = "True" ]; then
  # WSO2 4.7.0 bật sẵn "nhiều secret cho một client" (oauth.multiple_client_secrets.enable = true
  # trong repository/resources/conf/default.json). Hệ quả:
  #   - secret chỉ hiện MỘT lần, lúc tạo; GET oauth-keys trả bản che (kiểu "NcP*************"),
  #     dùng bản che xin token thì nhận invalid_client;
  #   - đường cũ regenerate-secret bị Key Manager từ chối (400, DevPortal trả 500 "General Error").
  # Đường đúng: generate-secret (tạo thêm một secret, có hạn dùng), đọc secretValue trong kết quả.
  AK=$(printf '%s' "$KEYS" | json "d['consumerKey']")
  MAP_ID=$(printf '%s' "$KEYS" | json "d['keyMappingId']")
  GEN=$(curlj "${auth_dev[@]}" -X POST "$HOST/api/am/devportal/v3/applications/$APP_ID/oauth-keys/$MAP_ID/generate-secret" \
    -d '{"additionalProperties":{"description":"publish-todo-api.sh","expiresIn":86400}}')
  AS=$(printf '%s' "$GEN" | json "d.get('secretValue','')")
  if [ -z "$AS" ]; then
    echo "   WSO2 không tạo được secret mới: $(printf '%s' "$GEN" | json "d.get('description') or d")" >&2
    echo "   Khôi phục: DevPortal -> Applications -> xoá $APP_NAME, rồi chạy lại script này (nó tạo lại từ đầu)." >&2
    exit 1
  fi
  echo "   Application đã có key: giữ consumer key, tạo thêm một consumer secret (hạn 1 ngày)"
else
  KEYS=$(curlj "${auth_dev[@]}" -X POST "$HOST/api/am/devportal/v3/applications/$APP_ID/generate-keys" \
    -d '{"keyType":"PRODUCTION","grantTypesToBeSupported":["client_credentials","password","refresh_token"],"validityTime":3600}')
  AK=$(printf '%s' "$KEYS" | json "d['consumerKey']")
  AS=$(printf '%s' "$KEYS" | json "d['consumerSecret']")
  echo "   đã sinh key mới"
fi

step "9. Lấy access token của Application (client_credentials)"
TOK=$(curl -ksS -X POST "$HOST/oauth2/token" -u "$AK:$AS" -d 'grant_type=client_credentials' | json "d['access_token']")
printf '%s' "$TOK" > "$OUT_DIR/access_token"
printf 'API_ID=%s\nAPP_ID=%s\n' "$API_ID" "$APP_ID" > "$OUT_DIR/ids"
echo "   token đã lưu ở .state/access_token (không commit thư mục này)"

echo
echo "Xong. Thử gọi:"
echo "  curl -k https://localhost:8243$API_CONTEXT/$API_VERSION/my-tasks -H \"Authorization: Bearer \$(cat $OUT_DIR/access_token)\""
