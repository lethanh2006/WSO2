# Bài 6: Layer và build cache

> **Dựa trên tài liệu chính thức:** [How image layers and the build cache work](https://docs.docker.com/learn/content/how-image-layers-and-the-build-cache-work/)
> **Thời gian:** 25 phút. **Cần biết trước:** [Bài 5](05-viet-dockerfile.md).

## Mục tiêu

Sau bài này bạn:
- biết khi nào Docker dùng lại kết quả build cũ (cache), khi nào phải chạy lại;
- sắp xếp Dockerfile để build lại chỉ mất vài giây thay vì vài phút;
- hiểu vì sao Dockerfile của dự án chép `package.json` **trước** mã nguồn.

## 1. Vấn đề

Ứng dụng thật có bước cài thư viện (`npm ci`) mất 30 giây đến vài phút. Nếu mỗi lần sửa một dòng code lại phải cài lại toàn bộ thư viện thì làm việc rất chậm.

## 2. Khái niệm

### Nhắc lại về layer

Từ tài liệu chính thức:
- Mỗi lệnh trong Dockerfile thay đổi file thì tạo **một layer**.
- Layer **không bao giờ đổi** sau khi tạo. Image là chồng các layer theo thứ tự.
- Layer được lưu theo mã băm nội dung và **dùng chung giữa các image**. Mười image cùng xây trên `node:22-alpine` chỉ lưu các layer của `node:22-alpine` một lần.
- Container thêm một lớp ghi được mỏng lên trên. Đọc file thì lấy từ layer cao nhất có file đó. Ghi thì ghi vào lớp ghi được.

### Build cache

Khi build lại, Docker xét lần lượt từng lệnh. Nếu **lệnh và đầu vào của nó không đổi**, Docker dùng lại layer cũ (in ra `CACHED`), không chạy lại.

| Lệnh | "Đầu vào" là gì | Mất cache khi |
| --- | --- | --- |
| `COPY`, `ADD` | Nội dung (và quyền) của các file được chép | Có file được chép thay đổi |
| `RUN` | **Chuỗi lệnh** | Bạn sửa câu lệnh |
| `FROM` | Image nền | Đổi image nền: **mọi bước phía sau chạy lại** |

**Quy tắc quan trọng nhất: một bước mất cache thì mọi bước phía sau cũng chạy lại**, vì mỗi layer được xây trên layer ngay dưới nó.

Từ đó suy ra cách sắp xếp mà tài liệu chính thức khuyên:

```text
1. FROM image nền                  ← gần như không đổi
2. cài gói hệ thống                ← hiếm khi đổi
3. COPY package.json + lock file   ← đổi khi thêm/bớt thư viện
4. RUN npm ci                      ← chậm, nhưng chỉ chạy lại khi (3) đổi
5. COPY mã nguồn                   ← đổi liên tục
6. RUN npm run build
```

**Thứ ít đổi đặt trước, thứ hay đổi đặt sau.**

Một giới hạn: cache của `RUN` chỉ so **chuỗi lệnh**, không biết thế giới bên ngoài đã đổi. `RUN apk update` hôm nay và tháng sau cho cùng chuỗi lệnh, nên Docker dùng lại kết quả cũ. Muốn build lại từ đầu: `docker build --no-cache`.

## 3. Thực hành

Thư mục [../lab/cache/](../lab/cache/) có hai Dockerfile giống hệt nhau, chỉ khác **thứ tự** hai dòng. `RUN sleep 8` giả lập bước cài thư viện mất 8 giây.

```dockerfile
# Dockerfile.tot                              # Dockerfile.xau
FROM node:22-alpine                           FROM node:22-alpine
WORKDIR /app                                  WORKDIR /app
RUN sleep 8 && echo "..." > /deps.txt         COPY app.js .
COPY app.js .                                 RUN sleep 8 && echo "..." > /deps.txt
CMD ["node", "app.js"]                        CMD ["node", "app.js"]
```

### Bước 1: Build lần đầu (cả hai đều chậm)

```bash
cd /mnt/data/webnrapp/wso2-lab/hoc/lab/cache
docker build -f Dockerfile.tot -t cache-tot .
docker build -f Dockerfile.xau -t cache-xau .
```

`-f` chọn file Dockerfile khi nó không tên là `Dockerfile`. Lần đầu chưa có cache nên cả hai đều mất khoảng 8 giây.

### Bước 2: Sửa mã nguồn rồi build lại

```bash
echo 'console.log("phiên bản 2")' > app.js
time docker build -f Dockerfile.tot -t cache-tot .
time docker build -f Dockerfile.xau -t cache-xau .
```

Kết quả đo trên máy này:

| | Thời gian build lại |
| --- | --- |
| `Dockerfile.tot` | **0,46 giây** |
| `Dockerfile.xau` | **8,99 giây** |

### Bước 3: Đọc kết quả build để hiểu vì sao

Thứ tự tốt:

```text
#6 [2/4] WORKDIR /app
#6 CACHED
#7 [3/4] RUN sleep 8 && echo "giả lập cài thư viện" > /deps.txt
#7 CACHED                                    ← dùng lại, không chạy
#8 [4/4] COPY app.js .
#8 DONE 0.2s                                 ← chỉ bước này chạy lại
```

Thứ tự xấu:

```text
#6 [2/4] WORKDIR /app
#6 CACHED
#7 [3/4] COPY app.js .
#7 DONE 0.1s                                 ← app.js đổi nên chạy lại...
#8 [4/4] RUN sleep 8 && echo "giả lập cài thư viện" > /deps.txt
#8 DONE 8.4s                                 ← ...kéo theo bước chậm phía sau
```

Ở thứ tự xấu, `COPY app.js` mất cache, và **mọi bước phía sau** phải chạy lại, kể cả bước 8 giây không liên quan gì đến `app.js`.

### Bước 4: Áp vào dự án thật

Mở [../../Dockerfile](../../Dockerfile) của lab, phần giai đoạn build:

```dockerfile
COPY ${SERVICE_DIR}/package.json ${SERVICE_DIR}/package-lock.json ./   # (3)
RUN ... npm ci ...                                                     # (4) chậm
COPY ${SERVICE_DIR}/ ./                                                # (5) mã nguồn
RUN npm run build                                                      # (6)
```

Đúng sơ đồ ở phần khái niệm. Sửa code trong `todo/src` chỉ làm mất cache từ bước (5). `npm ci` chỉ chạy lại khi `package.json` hoặc `package-lock.json` đổi.

### Bước 5: Xem layer của image vừa build

```bash
docker image history hello:1.0 --format 'table {{.CreatedBy}}\t{{.Size}}' | head -8
```

Các dòng trên cùng là của bạn (`CMD`, `USER`, `EXPOSE`, `ENV`, `COPY server.js`, `WORKDIR`). Bên dưới là layer của `node:22-alpine`, dùng chung với mọi image khác xây trên nó.

### Dọn dẹp

```bash
docker image rm cache-tot cache-xau
echo 'console.log("phiên bản 1")' > app.js
```

## 4. Hay nhầm

| Nhầm | Đúng |
| --- | --- |
| `COPY . .` rồi mới `RUN npm ci` | Sửa bất kỳ file nào cũng cài lại thư viện. Chép `package*.json` trước |
| Không có `.dockerignore` | `node_modules` hay file log trong context thay đổi cũng làm `COPY . .` mất cache, lại còn làm build context nặng |
| `RUN apk update` một dòng, `RUN apk add ...` dòng khác | Dòng `update` bị cache, dòng `add` sau này có thể dùng danh sách gói cũ. Gộp vào một `RUN` |
| Nghĩ cache "thông minh", biết thư viện trên mạng đã có bản mới | Cache chỉ so chuỗi lệnh và file. Cần mới hẳn thì `--no-cache` |

## 5. Tự kiểm tra

1. Bạn sửa một dòng trong `todo/src/main.ts` rồi build lại image Todo. Những bước nào chạy lại?
2. Bạn thêm thư viện mới vào `package.json`. Những bước nào chạy lại?
3. Bạn đổi `FROM node:22-alpine` thành `FROM node:24-alpine`. Những bước nào chạy lại?
4. Vì sao 10 image xây trên `node:22-alpine` không chiếm 10 x 239 MB?

<details>
<summary>Đáp án</summary>

1. Từ `COPY ${SERVICE_DIR}/ ./` trở xuống: chép mã nguồn và `npm run build`. Bước `npm ci` dùng cache.
2. Từ `COPY ...package.json...` trở xuống: chép package, `npm ci`, chép mã nguồn, build.
3. Tất cả, vì mọi layer đều xây trên image nền.
4. Layer được lưu theo mã băm nội dung và dùng chung. Các layer của `node:22-alpine` chỉ lưu một lần.

</details>

## 6. Đọc tài liệu chính thức

- [How image layers and the build cache work](https://docs.docker.com/learn/content/how-image-layers-and-the-build-cache-work/): đọc hết. Phần cuối có thứ tự sắp xếp Dockerfile được khuyên dùng, đúng như bài này.

**Tiếp theo:** [Bài 7: Multi-stage build và đọc Dockerfile của dự án](07-multi-stage-va-dockerfile-du-an.md)
