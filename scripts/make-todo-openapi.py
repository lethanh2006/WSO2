#!/usr/bin/env python3
"""Lấy các route /api/todo từ OpenAPI của Gateway cũ (http://localhost:3000/api-docs-json),
cắt tiền tố /api/todo (vì endpoint backend trong WSO2 đã là .../api/todo) rồi ghi ra
apim/todo-openapi.json để import vào Publisher. Dùng: make-todo-openapi.py <gateway.json> <out.json>"""
import json, re, sys

src, out = sys.argv[1:3]
PFX = "/api/todo"
d = json.load(open(src))
paths = {}
for p, ops in d["paths"].items():
    if p != PFX and not p.startswith(PFX + "/"):
        continue
    for op in ops.values():
        op.pop("security", None)  # WSO2 tự thêm security theo x-auth-type
        op["x-auth-type"] = "Application & Application User"
        op["x-throttling-tier"] = "Unlimited"
    paths[p[len(PFX):] or "/"] = ops

# Chỉ giữ schema được các route trên tham chiếu (kể cả tham chiếu lồng nhau).
schemas = d.get("components", {}).get("schemas", {})
keep, todo = set(), re.findall(r"#/components/schemas/([\w.\-]+)", json.dumps(paths))
while todo:
    n = todo.pop()
    if n in keep or n not in schemas:
        continue
    keep.add(n)
    todo += re.findall(r"#/components/schemas/([\w.\-]+)", json.dumps(schemas[n]))

doc = {
    "openapi": d["openapi"],
    "info": {"title": "TodoAPI", "version": "1.0.0"},
    "paths": paths,
    "components": {"schemas": {n: schemas[n] for n in sorted(keep)}},
}
json.dump(doc, open(out, "w"), ensure_ascii=False, indent=2)
print(f"{sum(len(v) for v in paths.values())} operation, {len(keep)} schema -> {out}")
