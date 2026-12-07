# Bài 5: Viết Dockerfile đầu tiên

> **Dựa trên tài liệu chính thức:** [Write your first Dockerfile](https://docs.docker.com/learn/content/write-your-first-dockerfile/), [Dockerfile reference](https://docs.docker.com/reference/dockerfile/)
> **Thời gian:** 40 phút. **Cần biết trước:** [Bài 3](03-image-va-registry.md), [Bài 4](04-du-lieu-volume-bind-mount.md).

## Mục tiêu

Sau bài này bạn:
- đọc và viết được một Dockerfile đơn giản;
- build image của riêng mình, chạy nó, đổi cấu hình lúc chạy;
- phân biệt **lúc build** và **lúc chạy** (`RUN` / `CMD`, `ARG` / `ENV`);
- biết vì sao ứng dụng phải tự xử lý tín hiệu dừng `SIGTERM`.

Image `hello:1.0` và `hello:2.0` build ở bài này sẽ được dùng lại suốt phần Kubernetes.

## 1. Vấn đề

Đến giờ bạn chỉ dùng image người khác làm sẵn. Ứng dụng của bạn (Todo chẳng hạn) không có trên Docker Hub. Bạn phải tự đóng gói nó.

## 2. Khái niệm

### Dockerfile

**Dockerfile là công thức để build image**: một file văn bản, mỗi dòng là một lệnh, chạy lần lượt từ trên xuống. Mỗi lệnh thay đổi file tạo ra một layer (bài 3).

### Build context

```bash
docker build -t hello:1.0 .
#                         └── build context: thư mục gửi cho Docker daemon
```

Dấu `.` cuối lệnh là **build context**: toàn bộ thư mục được gửi cho daemon. `COPY` chỉ chép được file **nằm trong context**. File `.dockerignore` loại bớt file khỏi context (như `.gitignore`), để build nhanh hơn và không lỡ đưa `.env` hay `node_modules` vào image.

### Các lệnh cơ bản

| Lệnh | Chạy lúc | Làm gì |
| --- | --- | --- |
| `FROM node:22-alpine` | build | Chọn image nền để xây lên trên |
| `WORKDIR /app` | build | Thư mục làm việc cho các lệnh sau (tự tạo nếu chưa có) |
| `COPY server.js .` | build | Chép file từ build context vào image |
| `RUN npm ci` | **build** | Chạy lệnh khi build, kết quả được lưu vào image |
| `ARG APP_VERSION=1.0` | **build** | Tham số chỉ tồn tại lúc build, đổi bằng `--build-arg` |
| `ENV APP_VERSION=1.0` | build và **chạy** | Biến môi trường, có trong container lúc chạy, đổi bằng `-e` |
| `EXPOSE 3000` | (ghi chú) | Ghi lại ứng dụng nghe cổng nào. **Không tự mở cổng**, vẫn phải `-p` |
| `USER node` | build và chạy | Các lệnh sau và ứng dụng chạy bằng user này, không phải root |
| `CMD ["node", "server.js"]` | **chạy** | Lệnh mặc định khi container khởi động |

Hai cặp quan trọng nhất:
- **`RUN` chạy lúc build, `CMD` chạy lúc container khởi động.**
- **`ARG` chỉ có lúc build, `ENV` có cả lúc chạy.**

### `CMD` và `ENTRYPOINT`

Cả hai cùng quyết định container chạy gì khi khởi động:
- `CMD` là lệnh **mặc định**, bị thay thế hoàn toàn nếu bạn gõ lệnh khác sau tên image: `docker run hello:1.0 node --version`.
- `ENTRYPOINT` là phần **cố định**. Khi có `ENTRYPOINT`, `CMD` trở thành **tham số mặc định** nối vào sau nó.

Bài 3 đã gặp ví dụ thật: nginx có `Entrypoint=[/docker-entrypoint.sh]` và `Cmd=[nginx -g daemon off;]`, nên lệnh thực sự chạy là `/docker-entrypoint.sh nginx -g "daemon off;"`. Script đó chuẩn bị cấu hình rồi chạy nginx.

Người mới chỉ cần `CMD` là đủ.

### Ghi lệnh dạng mảng

```dockerfile
CMD ["node", "server.js"]    # dạng exec: chạy thẳng node. NÊN dùng
CMD node server.js           # dạng shell: chạy qua /bin/sh -c "node server.js"
```

Dạng shell làm `sh` thành tiến trình chính thay vì `node`, ảnh hưởng tới việc nhận tín hiệu dừng (xem bước 7).

## 3. Thực hành

Ứng dụng mẫu nằm ở [../lab/hello/](../lab/hello/). Nên tự gõ lại vào một thư mục riêng (ví dụ `~/hoc-lab/hello`) để nhớ lâu; nếu kẹt thì so với bản mẫu.

### Bước 1: Đọc ứng dụng

[../lab/hello/server.js](../lab/hello/server.js) là web server Node không cần thư viện nào. Nó:
- nghe cổng `PORT` (mặc định 3000);
- trả về `GREETING từ <tên máy> (phiên bản APP_VERSION)`. In tên máy để sau này biết request rơi vào container nào;
- có `/healthz` để kiểm tra sức khỏe, và `/hong` để giả vờ hỏng (dùng ở bài 18, giờ bỏ qua);
- tự xử lý tín hiệu `SIGTERM` (bước 7 giải thích vì sao).

### Bước 2: Đọc Dockerfile

[../lab/hello/Dockerfile](../lab/hello/Dockerfile):

```dockerfile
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
```

Và [../lab/hello/.dockerignore](../lab/hello/.dockerignore) loại `node_modules`, `.env`, log khỏi build context.

### Bước 3: Build

```bash
cd /mnt/data/webnrapp/wso2-lab/hoc/lab/hello
docker build -t hello:1.0 .
```

Phần cuối của kết quả:

```text
#5 [1/3] FROM docker.io/library/node:22-alpine@sha256:1314fb...
#6 [2/3] WORKDIR /app
#7 [3/3] COPY server.js .
#8 naming to docker.io/library/hello:1.0 done
```

- `[1/3]`, `[2/3]`, `[3/3]` là ba lệnh tạo layer (`FROM`, `WORKDIR`, `COPY`). `ARG`, `ENV`, `EXPOSE`, `USER`, `CMD` chỉ ghi cấu hình.
- `naming to docker.io/library/hello:1.0`: tên đầy đủ đúng như bài 3. `-t` là "tag": đặt tên cho image.

```bash
docker image ls hello
```

```text
IMAGE       ID             DISK USAGE   CONTENT SIZE
hello:1.0   d62d4c28b197        239MB         61.4MB
```

Gần như toàn bộ 239 MB là của `node:22-alpine`. Mã của bạn chỉ vài KB.

### Bước 4: Chạy

```bash
docker run -d --name hello -p 127.0.0.1:3000:3000 hello:1.0
curl http://localhost:3000
docker logs hello
```

```text
Xin chào từ 45a59553756d (phiên bản 1.0)
```

```text
Đang nghe cổng 3000
2026-12-02T08:38:11.520Z GET /
```

`45a59553756d` là tên máy của container, chính là mã ID ngắn của nó.

```bash
docker exec hello whoami
```

```text
node
```

Ứng dụng chạy bằng user `node` nhờ dòng `USER node`, không phải root.

### Bước 5: Đổi cấu hình lúc chạy bằng `-e`

```bash
docker rm -f hello
docker run --rm -d --name hello -p 127.0.0.1:3000:3000 \
  -e GREETING="Chào buổi sáng" -e APP_VERSION=thu-nghiem hello:1.0
curl http://localhost:3000
docker stop hello
```

```text
Chào buổi sáng từ 286961187a86 (phiên bản thu-nghiem)
```

**Cùng một image, cấu hình khác nhau.** Đây là nguyên tắc quan trọng: build image một lần, đổi cấu hình bằng biến môi trường cho từng môi trường (dev, test, production). Kubernetes làm việc này bằng ConfigMap (bài 16).

### Bước 6: Thay lệnh mặc định (`CMD`)

```bash
docker run --rm hello:1.0 node --version
```

```text
v22.23.5
```

Gõ lệnh sau tên image thì `CMD` bị thay. Container chạy `node --version` rồi thoát, không chạy server nữa.

### Bước 7: Build phiên bản 2.0 bằng `--build-arg`

```bash
docker build --build-arg APP_VERSION=2.0 -t hello:2.0 .
docker run --rm -d --name hello -p 127.0.0.1:3000:3000 hello:2.0
curl http://localhost:3000
docker stop hello
```

```text
Xin chào từ dd243db913fc (phiên bản 2.0)
```

Giờ bạn có `hello:1.0` và `hello:2.0`. Bài 14 dùng chúng để thử cập nhật phiên bản trên Kubernetes.

### Bước 8: Vì sao phải xử lý `SIGTERM`

`docker stop` gửi tín hiệu `SIGTERM` để "xin" ứng dụng tự dừng. Chờ 10 giây mà ứng dụng chưa dừng thì Docker gửi `SIGKILL`, giết ngay.

Có một điều đặc biệt: **tiến trình số 1 (PID 1) trong container bỏ qua `SIGTERM` nếu không tự đăng ký xử lý nó.** Node không tự đăng ký. Thử so sánh:

```bash
# Node KHÔNG xử lý SIGTERM
docker run -d --name pid1 node:22-alpine node -e 'setInterval(() => {}, 1000)'
time docker stop pid1
docker inspect pid1 --format 'ExitCode={{.State.ExitCode}}'
docker rm pid1
```

```text
real    0m10,37s
ExitCode=137
```

Mất 10 giây, và mã thoát 137 nghĩa là bị `SIGKILL` (128 + 9). Ứng dụng bị giết giữa chừng, request đang xử lý dở bị cắt.

```bash
# hello CÓ xử lý SIGTERM (đoạn cuối server.js)
docker run -d --name hello hello:1.0
time docker stop hello
docker rm hello
```

```text
real    0m0,30s
```

0,3 giây, dừng gọn gàng. Kubernetes cũng dừng Pod bằng `SIGTERM` (chờ mặc định 30 giây), nên điều này càng quan trọng ở phần 2. NestJS (Todo) xử lý việc này bằng `app.enableShutdownHooks()`.

### Dọn dẹp

Giữ lại image `hello:1.0` và `hello:2.0` cho các bài sau. Không có container nào cần xóa (đã dùng `--rm` hoặc `docker rm`).

## 4. Hay nhầm

| Nhầm | Đúng |
| --- | --- |
| `EXPOSE 3000` là mở cổng | Chỉ là ghi chú. Vẫn phải `-p` khi chạy |
| `RUN node server.js` để chạy ứng dụng | `RUN` chạy lúc **build**, build sẽ treo ở đó. Dùng `CMD` |
| Sửa `server.js` rồi `docker run` lại, không thấy thay đổi | Image là bản chụp lúc build. Phải `docker build` lại |
| `COPY ../file .` | Không chép được file nằm ngoài build context |
| Dùng `ARG` cho cấu hình lúc chạy | `ARG` biến mất sau khi build. Lúc chạy cần `ENV` hoặc `-e` |

## 5. Tự kiểm tra

1. Khác nhau giữa `RUN npm ci` và `CMD ["npm", "start"]`?
2. Bạn muốn image chạy ở cổng 8080 thay vì 3000 mà không build lại. Làm thế nào?
3. Vì sao không nên chạy ứng dụng bằng root trong container?
4. `docker stop` một container mất đúng 10 giây và mã thoát 137. Nghi ngờ điều gì?
5. Trong Dockerfile của dự án ([../../Dockerfile](../../Dockerfile)) có `ARG SERVICE_DIR`. Đoán xem nó dùng để làm gì?

<details>
<summary>Đáp án</summary>

1. `RUN npm ci` chạy lúc build, cài thư viện vào image. `CMD ["npm", "start"]` chạy mỗi lần container khởi động.
2. `docker run -e PORT=8080 -p 127.0.0.1:8080:8080 hello:1.0`. `server.js` đọc cổng từ biến `PORT`.
3. Nếu ứng dụng bị chiếm quyền, kẻ tấn công có quyền root trong container, dễ phá hơn và dễ thoát ra máy hơn.
4. Ứng dụng không xử lý `SIGTERM` (thường vì nó là PID 1), nên bị `SIGKILL` sau 10 giây.
5. Một Dockerfile dùng chung cho nhiều service. `SERVICE_DIR` chọn thư mục service cần build (`todo`, `user`...). `compose.yaml` truyền `SERVICE_DIR: todo`. Bài 7 đọc kỹ file này.

</details>

## 6. Đọc tài liệu chính thức

- [Write your first Dockerfile](https://docs.docker.com/learn/content/write-your-first-dockerfile/): đọc hết, có cả phần build context, `.dockerignore`, `CMD` và `ENTRYPOINT`.
- [Dockerfile reference](https://docs.docker.com/reference/dockerfile/): trang tra cứu rất dài. **Đừng đọc hết.** Mỗi khi gặp một lệnh lạ trong Dockerfile, tra đúng mục của lệnh đó.

**Tiếp theo:** [Bài 6: Layer và build cache](06-layer-va-build-cache.md)
