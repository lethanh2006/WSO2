#!/usr/bin/env bash
# Cấu hình C trên WSO2, làm bằng REST đúng những việc người dùng làm trên giao diện (in ra từng bước
# để đối chiếu với https://localhost:9443/admin, /publisher, /devportal):
#   Admin Portal : khai báo Key Manager "NrappAuth" = Auth của nrapp (xác minh token bằng JWKS của Auth)
#   Publisher    : 3 API NrappAuthAPI, NrappUserAPI, NrappTodoAPI (nạp OpenAPI) -> revision -> deploy -> publish
#   DevPortal    : Application "NrappWebApp", gắn consumer key "nrapp-web" của NrappAuth, subscribe 3 API
# Chạy lại được nhiều lần: thứ gì đã có thì giữ, API đã có thì nạp lại route và deploy revision mới.
# Cần: docker compose up -d (apim healthy, auth đang chạy).
set -euo pipefail
cd "$(dirname "$0")/.."

HOST="${APIM_HOST:-https://localhost:9443}"
ADMIN_USER="${APIM_ADMIN_USER:-admin}"
ADMIN_PASS="${APIM_ADMIN_PASS:-admin}" # mặc định của image, chỉ dùng cho lab
KM_NAME="NrappAuth"
KM_ISSUER="nrapp-auth"                        # = AUTH_JWT_ISSUER của auth
KM_JWKS="http://auth:4000/api/auth/jwks"      # WSO2 gọi trong mạng Compose
CLIENT_ID="nrapp-web"                         # = AUTH_JWT_CLIENT_ID của auth (claim azp)
APP_NAME="NrappWebApp"
VERSION="1.0.0"
# tên API | context | URL backend | file OpenAPI
APIS=(
  "NrappAuthAPI|/api/auth|http://auth:4000/api/auth|apim/nrapp-auth-openapi.json"
  "NrappUserAPI|/api/user|http://user:5000/api/user|apim/nrapp-user-openapi.json"
  "NrappTodoAPI|/api/todo|http://todo:5003/api/todo|apim/nrapp-todo-openapi.json"
)

step() { printf '\n== %s\n' "$*"; }
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print($1)"; }
curlj() { curl -ksS -H 'Content-Type: application/json' "$@"; }

step "1. Đăng ký OAuth client (DCR) để script gọi được REST API của APIM"
DCR=$(curlj -u "$ADMIN_USER:$ADMIN_PASS" -X POST "$HOST/client-registration/v0.17/register" \
  -d '{"clientName":"nrapp-lab-setup","owner":"'"$ADMIN_USER"'","grantType":"password refresh_token","saasApp":true}')
basic=$(printf '%s:%s' "$(printf '%s' "$DCR" | json "d['clientId']")" "$(printf '%s' "$DCR" | json "d['clientSecret']")" | base64 -w0)
token() { # token <scopes>
  curl -ksS -X POST "$HOST/oauth2/token" -H "Authorization: Basic $basic" \
    -d "grant_type=password&username=$ADMIN_USER&password=$ADMIN_PASS&scope=$1" | json "d['access_token']"
}
ADM=(-H "Authorization: Bearer $(token 'apim:admin apim:keymanagers_manage')")
PUB=(-H "Authorization: Bearer $(token 'apim:api_view apim:api_create apim:api_publish apim:api_manage')")
DEV=(-H "Authorization: Bearer $(token 'apim:subscribe apim:app_manage apim:sub_manage')")

step "2. Admin Portal: Key Manager $KM_NAME (issuer $KM_ISSUER, JWKS $KM_JWKS)"
KM_ID=$(curlj "${ADM[@]}" "$HOST/api/am/admin/v4/key-managers" \
  | json "next((k['id'] for k in d.get('list',[]) if k['name']=='$KM_NAME'), '')")
if [ -z "$KM_ID" ]; then
  KM_BODY=$(python3 - "$KM_NAME" "$KM_ISSUER" "$KM_JWKS" <<'PY'
import json,sys
name,issuer,jwks=sys.argv[1:4]
print(json.dumps({
  "name": name,
  "displayName": "nrapp Auth (Key Manager ngoài)",
  "type": "CustomKeyManager",          # Out-of-Band Provisioning: WSO2 không tạo client, chỉ gắn key có sẵn
  "description": "Auth của nrapp cấp access token RS256 sau khi đăng nhập OTP; WSO2 chỉ xác minh chữ ký bằng JWKS.",
  "enabled": True,
  "tokenType": "DIRECT",
  "issuer": issuer,                    # WSO2 chọn Key Manager theo claim iss của token
  "certificates": {"type": "JWKS", "value": jwks},
  "tokenEndpoint": "http://localhost:8280/api/auth/verify",   # chỉ để hiển thị trên DevPortal
  "revokeEndpoint": "http://localhost:8280/api/auth/revoke",  # Auth không có route này (xem báo cáo)
  "consumerKeyClaim": "azp",           # claim chứa consumer key -> WSO2 tìm ra Application
  "scopesClaim": "scope",
  "enableSelfValidationJWT": True,
  "enableMapOAuthConsumerApps": True,
  "enableOAuthAppCreation": False,
  "enableTokenGeneration": False,
  "availableGrantTypes": [],
  "claimMapping": [],
  "additionalProperties": {"self_validate_jwt": True},
}))
PY
)
  KM_ID=$(curlj "${ADM[@]}" -X POST "$HOST/api/am/admin/v4/key-managers" -d "$KM_BODY" | json "d['id']")
  echo "   đã tạo Key Manager id=$KM_ID"
else
  echo "   Key Manager đã có (id=$KM_ID)"
fi

api_ids=()
for spec in "${APIS[@]}"; do
  IFS='|' read -r NAME CONTEXT BACKEND OPENAPI <<<"$spec"
  step "3. Publisher: API $NAME (context $CONTEXT, version $VERSION mặc định) -> $BACKEND"
  API_ID=$(curlj "${PUB[@]}" "$HOST/api/am/publisher/v4/apis?query=name:$NAME" \
    | json "next((a['id'] for a in d.get('list',[]) if a['name']=='$NAME'), '')")
  if [ -z "$API_ID" ]; then
    PROPS=$(python3 - "$NAME" "$CONTEXT" "$VERSION" "$BACKEND" <<'PY'
import json,sys
name,ctx,ver,backend=sys.argv[1:5]
print(json.dumps({
  "name": name, "context": ctx, "version": ver,
  "isDefaultVersion": True,            # gọi được /api/todo/... không cần /1.0.0, giống URL gateway cũ
  "policies": ["Unlimited"],
  "endpointConfig": {"endpoint_type": "http",
    "production_endpoints": {"url": backend}, "sandbox_endpoints": {"url": backend}},
  "securityScheme": ["oauth2"], "gatewayType": "wso2/synapse",
  "keyManagers": ["all"],
}))
PY
)
    API_ID=$(curl -ksS "${PUB[@]}" -X POST "$HOST/api/am/publisher/v4/apis/import-openapi" \
      -F "file=@$OPENAPI;type=application/json" -F "additionalProperties=$PROPS" | json "d['id']")
    echo "   đã tạo API id=$API_ID từ $OPENAPI"
  else
    curl -ksS "${PUB[@]}" -X PUT "$HOST/api/am/publisher/v4/apis/$API_ID/swagger" \
      -F "apiDefinition=@$OPENAPI;type=application/json" >/dev/null
    echo "   API đã có (id=$API_ID), đã nạp lại route từ $OPENAPI"
  fi

  # WSO2 giữ tối đa 5 revision mỗi API: xóa revision cũ nhất đang không deploy trước khi tạo mới.
  REVS=$(curlj "${PUB[@]}" "$HOST/api/am/publisher/v4/apis/$API_ID/revisions")
  if [ "$(printf '%s' "$REVS" | json "d.get('count',0)")" -ge 5 ]; then
    OLD=$(printf '%s' "$REVS" | json "next((r['id'] for r in d['list'] if not r.get('deploymentInfo')), '')")
    [ -n "$OLD" ] && curlj "${PUB[@]}" -X DELETE "$HOST/api/am/publisher/v4/apis/$API_ID/revisions/$OLD" >/dev/null
  fi
  REV=$(curlj "${PUB[@]}" -X POST "$HOST/api/am/publisher/v4/apis/$API_ID/revisions" \
    -d '{"description":"cau hinh C"}' | json "d['id']")
  curlj "${PUB[@]}" -X POST "$HOST/api/am/publisher/v4/apis/$API_ID/deploy-revision?revisionId=$REV" \
    -d '[{"name":"Default","vhost":"localhost","displayOnDevportal":true}]' >/dev/null
  STATE=$(curlj "${PUB[@]}" "$HOST/api/am/publisher/v4/apis/$API_ID" | json "d['lifeCycleStatus']")
  if [ "$STATE" != "PUBLISHED" ]; then
    curlj "${PUB[@]}" -X POST "$HOST/api/am/publisher/v4/apis/change-lifecycle?apiId=$API_ID&action=Publish" >/dev/null
    STATE=PUBLISHED
  fi
  echo "   revision=$REV đã deploy lên Gateway 'Default', trạng thái $STATE"
  api_ids+=("$NAME|$API_ID")
done

step "4. DevPortal: Application $APP_NAME"
APP_ID=$(curlj "${DEV[@]}" "$HOST/api/am/devportal/v3/applications?query=$APP_NAME" \
  | json "next((a['applicationId'] for a in d.get('list',[]) if a['name']=='$APP_NAME'), '')")
if [ -z "$APP_ID" ]; then
  APP_ID=$(curlj "${DEV[@]}" -X POST "$HOST/api/am/devportal/v3/applications" \
    -d '{"name":"'"$APP_NAME"'","throttlingPolicy":"Unlimited","tokenType":"JWT","description":"Web nrapp (user-web, admin-web) gọi API bằng token do Auth cấp"}' \
    | json "d['applicationId']")
  echo "   đã tạo applicationId=$APP_ID"
else
  echo "   Application đã có (applicationId=$APP_ID)"
fi

step "5. DevPortal: gắn consumer key '$CLIENT_ID' của Key Manager $KM_NAME vào $APP_NAME (Provide Existing OAuth Keys)"
MAPPED=$(curlj "${DEV[@]}" "$HOST/api/am/devportal/v3/applications/$APP_ID/oauth-keys" \
  | json "any(k.get('keyManager')=='$KM_NAME' and k.get('consumerKey')=='$CLIENT_ID' for k in d.get('list',[]))")
if [ "$MAPPED" = "True" ]; then
  echo "   đã gắn từ trước"
else
  # consumerSecret: WSO2 bắt buộc có trường này nhưng không dùng (WSO2 không tự xin token từ Auth).
  curlj "${DEV[@]}" -X POST "$HOST/api/am/devportal/v3/applications/$APP_ID/map-keys" \
    -d '{"consumerKey":"'"$CLIENT_ID"'","consumerSecret":"lab-not-used","keyType":"PRODUCTION","keyManager":"'"$KM_NAME"'"}' \
    | json "'   keyMappingId=' + str(d.get('keyMappingId')) + ' keyManager=' + str(d.get('keyManager'))"
fi

step "6. DevPortal: subscribe $APP_NAME vào 3 API (gói Unlimited)"
SUBS=$(curlj "${DEV[@]}" "$HOST/api/am/devportal/v3/subscriptions?applicationId=$APP_ID&limit=100")
for item in "${api_ids[@]}"; do
  IFS='|' read -r NAME API_ID <<<"$item"
  if [ "$(printf '%s' "$SUBS" | json "any(s['apiId']=='$API_ID' for s in d.get('list',[]))")" = "True" ]; then
    echo "   $NAME: đã subscribe"
  else
    curlj "${DEV[@]}" -X POST "$HOST/api/am/devportal/v3/subscriptions" \
      -d '{"applicationId":"'"$APP_ID"'","apiId":"'"$API_ID"'","throttlingPolicy":"Unlimited"}' \
      | json "'   $NAME: ' + d.get('status','?')"
  fi
done

step "7. Đợi Gateway nạp xong 3 API"
# Deploy revision là bất đồng bộ: Publisher báo xong nhưng Gateway còn phải kéo artifact về (vài giây
# tới vài chục giây). Gọi ngay thì Gateway trả 404 "requested resource is not available". Route cần
# đăng nhập mà trả 401 (thiếu token) nghĩa là Gateway đã có API đó.
GW_HTTP="${GW_HTTP:-http://localhost:8280}"
for path in /api/auth/me /api/user/me /api/todo/my-tasks; do
  code=000
  for i in $(seq 1 90); do
    code=$(curl -s -o /dev/null -w '%{http_code}' "$GW_HTTP$path" || true)
    [ "$code" = 401 ] && break
    sleep 2
  done
  echo "   GET $path không token -> $code"
  [ "$code" = 401 ] || { echo "   Gateway vẫn chưa nạp API sau 3 phút, xem: docker compose logs apim" >&2; exit 1; }
done

mkdir -p .state
{ printf 'KM_ID=%s\nAPP_C_ID=%s\n' "$KM_ID" "$APP_ID"; for item in "${api_ids[@]}"; do printf '%s\n' "${item/|/_ID=}"; done; } > .state/ids-c
echo
echo "Xong. Gateway nhận API ở http://localhost:8280/api/{auth,user,todo}/... (HTTPS: https://localhost:8243)."
echo "ID đã lưu ở .state/ids-c"
