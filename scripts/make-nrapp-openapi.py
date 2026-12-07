#!/usr/bin/env python3
"""Sinh OpenAPI cho 3 API của cấu hình C (Auth, User, Todo) từ OpenAPI của Gateway cũ.

Nguồn: apim/gateway-openapi.snapshot.json (tải từ http://localhost:3000/api-docs-json của
Gateway cũ ngày 2026-12-07, image nrapp/gateway:local). Mỗi API:
  - chỉ lấy route dưới tiền tố của nó (/api/auth, /api/user, /api/todo), cắt tiền tố đi
    vì URL backend trong WSO2 đã chứa tiền tố đó (ví dụ http://auth:4000/api/auth);
  - route công khai của Gateway cũ (@Public) thành x-auth-type "None": WSO2 cho qua không
    cần token, giống Gateway cũ;
  - bỏ route mà Gateway cũ ĐỔI ĐƯỜNG DẪN khi chuyển tiếp, vì WSO2 chỉ nối nguyên phần còn lại
    của URL vào backend (muốn giữ phải viết mediation policy).

Dùng: scripts/make-nrapp-openapi.py  (ghi ra apim/nrapp-*-openapi.json)
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "apim" / "gateway-openapi.snapshot.json"

APIS = [
    {
        "title": "NrappAuthAPI",
        "prefix": "/api/auth",
        "out": "nrapp-auth-openapi.json",
        # 5 route @Public() của gateway/src/modules/auth/auth.controller.ts
        "public": {"/register", "/login", "/verify", "/refresh", "/login-google"},
        "exclude": set(),
    },
    {
        "title": "NrappUserAPI",
        "prefix": "/api/user",
        "out": "nrapp-user-openapi.json",
        "public": set(),
        # Gateway cũ: /api/user/{userId} -> user /api/user/user/{userId},
        #             /api/user/admin/{userId} -> user /api/user/internal/admin/{userId}
        "exclude": {"/{userId}", "/admin/{userId}"},
    },
    {
        "title": "NrappTodoAPI",
        "prefix": "/api/todo",
        "out": "nrapp-todo-openapi.json",
        "public": set(),
        "exclude": set(),
    },
]


def build(spec, api):
    pfx = api["prefix"]
    paths = {}
    for path, ops in spec["paths"].items():
        if path != pfx and not path.startswith(pfx + "/"):
            continue
        sub = path[len(pfx):] or "/"
        if sub in api["exclude"]:
            continue
        ops = json.loads(json.dumps(ops))
        for op in ops.values():
            op.pop("security", None)  # WSO2 tự gắn security theo x-auth-type
            op["x-auth-type"] = "None" if sub in api["public"] else "Application & Application User"
            op["x-throttling-tier"] = "Unlimited"
        paths[sub] = ops

    # Chỉ giữ schema được các route trên tham chiếu (kể cả tham chiếu lồng nhau).
    schemas = spec.get("components", {}).get("schemas", {})
    keep, todo = set(), re.findall(r"#/components/schemas/([\w.\-]+)", json.dumps(paths))
    while todo:
        name = todo.pop()
        if name in keep or name not in schemas:
            continue
        keep.add(name)
        todo += re.findall(r"#/components/schemas/([\w.\-]+)", json.dumps(schemas[name]))

    return {
        "openapi": spec["openapi"],
        "info": {"title": api["title"], "version": "1.0.0"},
        "paths": paths,
        "components": {"schemas": {n: schemas[n] for n in sorted(keep)}},
    }


def main():
    spec = json.loads(SRC.read_text())
    for api in APIS:
        doc = build(spec, api)
        out = ROOT / "apim" / api["out"]
        out.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n")
        ops = [(m.upper(), p, o["x-auth-type"]) for p, v in doc["paths"].items() for m, o in v.items()]
        public = sum(1 for _, _, a in ops if a == "None")
        print(f"{api['title']:13} {len(ops):2} route ({public} công khai) -> apim/{api['out']}")


if __name__ == "__main__":
    main()
