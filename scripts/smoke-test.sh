#!/usr/bin/env bash
# Chạy lại các phép thử chính: gọi thẳng Todo (kiểu cũ và giả mạo) và gọi qua WSO2 Gateway.
# Cần: docker compose up -d, rồi đã chạy scripts/publish-todo-api.sh (tạo .state/access_token).
set -uo pipefail
cd "$(dirname "$0")/.."
T=$(cat .state/access_token)
GW=https://localhost:8243/todo/1.0.0

show() { printf '%-52s -> ' "$1"; shift; curl -ksS -m 20 -w ' [HTTP %{http_code}]' "$@" | cut -c1-200; echo; }

echo "### Gọi THẲNG Todo (bỏ qua WSO2): phải bị từ chối"
show "1. không header" http://localhost:5003/api/todo/my-tasks
show "2. giả x-user-payload (cách của Gateway cũ)" http://localhost:5003/api/todo/my-tasks \
  -H "x-user-payload: $(printf '{"_id":"1","role":"admin"}' | base64 -w0)"
show "3. giả x-jwt-assertion rác" http://localhost:5003/api/todo/my-tasks -H "x-jwt-assertion: aaa.bbb.ccc"

echo; echo "### Qua WSO2 Gateway"
show "4. không token" "$GW/my-tasks"
show "5. token sai" "$GW/my-tasks" -H "Authorization: Bearer abc.def.ghi"
show "6. token đúng: GET my-tasks" "$GW/my-tasks" -H "Authorization: Bearer $T"
show "7. token đúng: POST tạo task (cần admin)" -X POST "$GW/" -H "Authorization: Bearer $T" \
  -H 'Content-Type: application/json' -d '{"title":"Học WSO2","priority":"high"}'
show "8. token đúng: GET tất cả task (cần admin)" "$GW/?limit=5" -H "Authorization: Bearer $T"
