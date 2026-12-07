# Bài 7: Multi-stage build và đọc Dockerfile của dự án

> **Dựa trên tài liệu chính thức:** [Shrink your image with multi-stage builds](https://docs.docker.com/learn/content/shrink-your-image-with-multi-stage-builds/), [Multi-stage builds](https://docs.docker.com/build/building/multi-stage/)
> **Thời gian:** 30 phút. **Cần biết trước:** [Bài 5](05-viet-dockerfile.md), [Bài 6](06-layer-va-build-cache.md).

## Mục tiêu

Sau bài này bạn:
- hiểu vì sao tách "build" và "chạy" thành hai giai đoạn;
- viết được Dockerfile nhiều giai đoạn với `AS` và `COPY --from`;
- **đọc hiểu từng dòng** [../../Dockerfile](../../Dockerfile) của lab.

## 1. Vấn đề

Todo viết bằng TypeScript. Để build cần TypeScript, Nest CLI và nhiều thư viện dev. Để **chạy** chỉ cần Node và thư mục `dist/` đã biên dịch.

Nếu build và chạy trong cùng một image, image cuối mang theo mọi công cụ build:
- **nặng hơn**: tải lâu, tốn đĩa;
- **kém an toàn hơn**: càng nhiều phần mềm càng nhiều lỗ hổng, và mã nguồn TypeScript nằm sẵn trong image.

## 2. Khái niệm

Một Dockerfile có thể có **nhiều `FROM`**. Mỗi `FROM` mở một **giai đoạn (stage)** mới, bắt đầu từ con số không. Giai đoạn sau lấy **đúng những file cần** từ giai đoạn trước bằng `COPY --from`. **Chỉ giai đoạn cuối cùng thành image.**

```text
┌─ Giai đoạn "build" ──────────────┐      ┌─ Giai đoạn "runtime" ─────────┐
│ FROM node:22-alpine AS build     │      │ FROM nginx:1.29-alpine        │
│ công cụ build, mã nguồn          │      │                               │
│ RUN node build.js  → dist/       │──────│▶ COPY --from=build /app/dist  │
│ (bị bỏ đi sau khi build xong)    │ chỉ  │ = IMAGE CUỐI                  │
└──────────────────────────────────┘ dist └───────────────────────────────┘
```

| Cú pháp | Nghĩa |
| --- | --- |
| `FROM node:22-alpine AS build` | Đặt tên giai đoạn là `build` |
| `COPY --from=build /app/dist ./dist` | Chép từ giai đoạn `build`, không phải từ build context |
| `docker build --target build` | Chỉ build tới giai đoạn `build` (để gỡ lỗi) |

## 3. Thực hành

### Bước 1: So sánh một giai đoạn và nhiều giai đoạn

Thư mục [../lab/multistage/](../lab/multistage/) có:
- [build.js](../lab/multistage/build.js): "công cụ build" giả lập, sinh ra `dist/index.html`. Ở dự án thật, chỗ này là `tsc` hay `nest build`;
- [Dockerfile.mot-giai-doan](../lab/multistage/Dockerfile.mot-giai-doan): build và giữ tất cả trong image `node:22-alpine`;
- [Dockerfile](../lab/multistage/Dockerfile): build bằng Node, rồi chỉ đưa `dist/` sang image nginx.

```dockerfile
# ---- Giai đoạn 1: build (có Node, công cụ build) ----
FROM node:22-alpine AS build
WORKDIR /app
COPY build.js .
RUN node build.js

# ---- Giai đoạn 2: runtime (chỉ có nginx và kết quả build) ----
FROM nginx:1.29-alpine AS runtime
# Lấy ĐÚNG thư mục dist từ giai đoạn build, bỏ lại mọi thứ khác
COPY --from=build /app/dist /usr/share/nginx/html
```

```bash
cd /mnt/data/webnrapp/wso2-lab/hoc/lab/multistage
docker build -f Dockerfile.mot-giai-doan -t site:mot-giai-doan .
docker build -t site:nhieu-giai-doan .
docker image ls site
```

```text
IMAGE                  ID             DISK USAGE   CONTENT SIZE
site:mot-giai-doan     76e3234a36d4        239MB         61.4MB
site:nhieu-giai-doan   42c1e88ba1f2       92.6MB           26MB
```

Cùng kết quả (một trang HTML), image nhỏ hơn hơn 2,5 lần.

### Bước 2: Image cuối không còn công cụ build

```bash
docker run -d --name site -p 127.0.0.1:8088:80 site:nhieu-giai-doan
curl http://localhost:8088
docker exec site sh -c 'which node || echo "khong co node trong image cuoi"'
docker rm -f site
```

```text
<h1>Trang build lúc 2026-12-02T08:39:40.703Z</h1>
khong co node trong image cuoi
```

Giờ build nằm trong trang (lúc `docker build` chạy), không phải lúc bạn mở trang. `build.js` chạy **một lần lúc build**.

### Bước 3: Chỉ build một giai đoạn để gỡ lỗi

```bash
docker build --target build -t site:chi-build .
docker run --rm site:chi-build ls dist
```

```text
index.html
```

Hữu ích khi build hỏng và bạn muốn vào xem bên trong giai đoạn build có gì.

### Bước 4: Đọc Dockerfile của lab

Giờ bạn đã đủ kiến thức để đọc [../../Dockerfile](../../Dockerfile). Mở file song song với bảng dưới.

**Phần đầu:**

| Dòng | Nghĩa |
| --- | --- |
| `ARG NODE_VERSION=22-alpine` | `ARG` đặt **trước** `FROM` để dùng được trong `FROM`. Đổi phiên bản Node cho cả hai giai đoạn ở một chỗ |

**Giai đoạn `build`:**

| Dòng | Nghĩa |
| --- | --- |
| `FROM node:${NODE_VERSION} AS build` | Giai đoạn build, có đủ công cụ |
| `ARG SERVICE_DIR` | Tham số lúc build: service nào (`todo`, `user`...). Một Dockerfile dùng chung cho nhiều service. `compose.yaml` truyền `SERVICE_DIR: todo` |
| `ARG NPM_CI_FLAGS` | Cờ thêm cho `npm ci` nếu cần |
| `WORKDIR /workspace/${SERVICE_DIR}` | Thành `/workspace/todo` |
| `COPY logger/packages/observability ...` rồi `RUN npm ci --prefix ...` | Todo dùng thư viện log nội bộ `@nrapp/observability` (khai báo `file:../logger/...` trong `package.json`), nên phải chép và cài nó trước |
| `COPY ${SERVICE_DIR}/package.json ${SERVICE_DIR}/package-lock.json ./` | Chép **riêng** hai file package trước mã nguồn (bài 6) |
| `RUN --mount=type=cache,id=nrapp-npm-cache,target=/root/.npm,... npm ci ...` | Cài thư viện. `--mount=type=cache` giữ thư mục cache tải về của npm **giữa các lần build** nhưng **không đưa vào image**. Lần build sau npm không phải tải lại. Các cờ `--fetch-retries...` cho mạng chập chờn |
| `COPY ${SERVICE_DIR}/ ./` | Giờ mới chép mã nguồn |
| `RUN npm run build` | `nest build`: TypeScript → `dist/` |

**Giai đoạn `runtime`:**

| Dòng | Nghĩa |
| --- | --- |
| `FROM node:${NODE_VERSION} AS runtime` | Bắt đầu lại từ image Node sạch. Mọi thứ của giai đoạn build bị bỏ lại |
| `ARG SERVICE_DIR`, `ARG NPM_CI_FLAGS` | **Mỗi giai đoạn phải khai báo lại `ARG`** nó dùng |
| `ENV NODE_ENV=production` | Biến môi trường lúc chạy |
| `COPY --chown=node:node logger/...` rồi `RUN npm ci ... --omit=dev` | Cài lại thư viện log, **chỉ** gói production. `--chown` cho user `node` làm chủ file |
| `COPY --chown=node:node ${SERVICE_DIR}/package.json ... ./` | Chép lại file package |
| `RUN ... npm ci ... --omit=dev` | Cài thư viện production, bỏ TypeScript, Nest CLI, Jest... |
| `COPY --from=build --chown=node:node /workspace/${SERVICE_DIR}/dist ./dist` | **Lấy đúng `dist/` từ giai đoạn build.** Không có mã TypeScript trong image cuối |
| `USER node` | Không chạy bằng root |
| `CMD ["npm", "run", "start:prod"]` | Chạy `node dist/main` thông qua npm |

Về dòng cuối: tiến trình số 1 là `npm`, nó chạy `node` như tiến trình con. Khi Kubernetes dừng Pod ở phần 2, log sẽ có dòng `npm error signal SIGTERM`. Đó là npm báo tiến trình con đã dừng vì `SIGTERM`, là dừng bình thường, không phải lỗi.

So với image Todo đang có:

```bash
docker image ls wso2-lab-todo
```

Khoảng 330 MB, trong đó 239 MB là `node:22-alpine`. Phần còn lại là thư viện production và `dist/`.

### Dọn dẹp

```bash
docker image rm site:mot-giai-doan site:nhieu-giai-doan site:chi-build
```

## 4. Hay nhầm

| Nhầm | Đúng |
| --- | --- |
| Biến `ARG` khai ở giai đoạn 1 dùng luôn ở giai đoạn 2 | Mỗi giai đoạn phải khai lại `ARG` |
| `COPY --from=build` chép từ thư mục trên máy | Chép từ **hệ thống file của giai đoạn** `build` |
| Image cuối vẫn chứa mã nguồn vì giai đoạn build có nó | Chỉ giai đoạn cuối thành image. Giai đoạn trước bị bỏ |
| Giai đoạn runtime cũng cài `devDependencies` | Dùng `npm ci --omit=dev` |

## 5. Tự kiểm tra

1. Vì sao giai đoạn runtime của Todo phải `npm ci` lại thay vì `COPY --from=build` cả `node_modules`?
2. `--mount=type=cache` khác gì việc để thư mục cache npm nằm luôn trong image?
3. Bạn muốn dùng Node 24 cho Todo. Sửa chỗ nào trong Dockerfile?
4. Build Todo bị lỗi ở `npm run build`. Lệnh nào giúp bạn vào xem giai đoạn build?

<details>
<summary>Đáp án</summary>

1. `node_modules` của giai đoạn build có cả gói dev (TypeScript, Jest...). Cài lại với `--omit=dev` thì chỉ còn gói production.
2. Cache mount chỉ tồn tại lúc build và được giữ giữa các lần build, nhưng không thành layer, nên image không to thêm. Để trong image thì image to thêm cả trăm MB vô ích.
3. Chỉ một chỗ: `ARG NODE_VERSION=24-alpine` (hoặc truyền `--build-arg NODE_VERSION=24-alpine`).
4. `docker build --target build --build-arg SERVICE_DIR=todo -t todo-debug .` rồi `docker run --rm -it todo-debug sh`. Lưu ý: nếu chính lệnh `RUN npm run build` lỗi thì build dừng ngay đó. Khi ấy đọc thông báo lỗi trong kết quả build, hoặc tạm bỏ dòng đó đi để build được rồi vào chạy tay.

</details>

## 6. Đọc tài liệu chính thức

- [Shrink your image with multi-stage builds](https://docs.docker.com/learn/content/shrink-your-image-with-multi-stage-builds/): bài hướng dẫn, đọc hết.
- [Multi-stage builds](https://docs.docker.com/build/building/multi-stage/): tài liệu đầy đủ. Đọc phần đặt tên giai đoạn, `--target`, và đoạn nói BuildKit chỉ build những giai đoạn cần thiết.

**Tiếp theo:** [Bài 8: Mạng giữa các container](08-mang-giua-cac-container.md)
