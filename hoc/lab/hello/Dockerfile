# 1. Bắt đầu từ một image có sẵn Node 22 (bản alpine cho nhỏ)
FROM node:22-alpine

# 2. Thư mục làm việc bên trong image; các lệnh sau chạy ở đây
WORKDIR /app

# 3. Chép mã nguồn từ build context (thư mục trên máy) vào image
COPY server.js .

# 4. ARG: tham số LÚC BUILD (docker build --build-arg APP_VERSION=2.0)
#    ENV: biến môi trường LÚC CHẠY, có sẵn trong container; ghi đè được bằng -e
ARG APP_VERSION=1.0
ENV APP_VERSION=${APP_VERSION}

# 5. Ghi chú rằng ứng dụng nghe cổng 3000 (chỉ là tài liệu, KHÔNG tự mở cổng)
EXPOSE 3000

# 6. Không chạy bằng root
USER node

# 7. Lệnh chạy khi container khởi động
CMD ["node", "server.js"]
