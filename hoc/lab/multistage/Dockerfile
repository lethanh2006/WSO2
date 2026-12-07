# ---- Giai đoạn 1: build (có Node, công cụ build) ----
FROM node:22-alpine AS build
WORKDIR /app
COPY build.js .
RUN node build.js

# ---- Giai đoạn 2: runtime (chỉ có nginx và kết quả build) ----
FROM nginx:1.29-alpine AS runtime
# Lấy ĐÚNG thư mục dist từ giai đoạn build, bỏ lại mọi thứ khác
COPY --from=build /app/dist /usr/share/nginx/html
