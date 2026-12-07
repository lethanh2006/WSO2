# Bài 9: Docker Compose

> **Dựa trên tài liệu chính thức:** [Run a multi-container app with Compose](https://docs.docker.com/learn/content/run-a-multi-container-app-with-compose/), [Docker Compose](https://docs.docker.com/compose/), [Compose file: services](https://docs.docker.com/reference/compose-file/services/)
> **Thời gian:** 40 phút. **Cần biết trước:** bài 2 đến bài 8.

## Mục tiêu

Sau bài này bạn:
- mô tả nhiều container trong một file YAML và bật tắt bằng một lệnh;
- biết mỗi khóa trong `compose.yaml` tương ứng với cờ nào của `docker run`;
- **đọc hiểu từng dòng** `compose.yaml` của lab (bản cấu hình A, xem ghi chú ở Phần B);
- dùng các lệnh `docker compose` hằng ngày mà không làm mất dữ liệu.

## 1. Vấn đề

Muốn dựng lab WSO2 bằng tay, bạn phải: tạo mạng, tạo 2 volume, chạy Mongo, chờ Mongo sẵn sàng, chạy APIM với 3 cổng và 2 volume, build Todo, chạy Todo với 10 biến môi trường... Hàng chục lệnh dài, dễ gõ sai, khó chia sẻ cho người khác.

**Compose cho phép viết tất cả vào một file**, rồi:

```bash
docker compose up -d     # dựng cả hệ thống
docker compose down      # gỡ cả hệ thống
```

## 2. Khái niệm

### Từ `docker run` sang `compose.yaml`

| `docker run` | `compose.yaml` |
| --- | --- |
| `--name web` | tên khóa dưới `services:` (`web:`) |
| `nginx:1.29-alpine` | `image: nginx:1.29-alpine` |
| `docker build ...` rồi chạy | `build: ./thu-muc` |
| `-p 127.0.0.1:8088:80` | `ports: ["127.0.0.1:8088:80"]` |
| `-e KEY=value` | `environment: { KEY: value }` |
| `-v data:/data` | `volumes: ["data:/data"]` + khai báo `data:` ở mục `volumes:` cấp cao nhất |
| `--network ...` | Không cần: Compose tự tạo mạng `<tên-project>_default` |
| (tự chờ bằng tay) | `depends_on` + `condition: service_healthy` |
| `--health-cmd ...` | `healthcheck:` |
| `--memory 3g` | `mem_limit: 3g` |

### Các ý quan trọng

- **Project**: tên ở khóa `name:` (hoặc tên thư mục). Là tiền tố của container, mạng, volume: `hoc-compose-app-1`, `hoc-compose_default`.
- **Service**: một mục dưới `services:`. Mỗi service chạy một (hoặc nhiều) container.
- **Tên service là tên DNS** trong mạng của project (bài 8). Service `app` gọi được bằng `http://app:3000`.
- **Healthcheck**: lệnh Compose chạy định kỳ trong container để hỏi "còn khỏe không". Trạng thái hiện ở `docker compose ps` là `(healthy)` hoặc `(unhealthy)`.
- **`depends_on` có hai mức**:
  - chỉ ghi tên: chờ container kia **được khởi động**, chưa chắc nó đã sẵn sàng;
  - `condition: service_healthy`: chờ container kia **khỏe** theo healthcheck.

### Compose là "khai báo"

Bạn mô tả hệ thống **nên trông như thế nào**, không viết từng bước. `docker compose up -d` so sánh file với những gì đang chạy và chỉ thay đổi phần khác biệt. Ý tưởng này chính là nền tảng của Kubernetes (bài 10).

## 3. Thực hành

### Phần A: Bài tập nhỏ

[../lab/compose/compose.yaml](../lab/compose/compose.yaml) có hình dạng giống lab WSO2: một cổng vào phía trước (nginx, giống WSO2 Gateway), một ứng dụng phía sau (hello của bài 5, giống Todo).

```text
máy bạn ──:8088──▶ web (nginx) ──/api/ ──▶ app:3000 (hello)
                     │
                     └── /  ──▶ trang tĩnh trong ./site (bind mount)
```

```yaml
name: hoc-compose

services:
  app:
    build: ../hello                 # build image từ Dockerfile của bài 5
    image: hello:1.0                # đặt tên cho image vừa build
    environment:
      GREETING: "Xin chào qua Compose"
    healthcheck:                    # Compose hỏi định kỳ "còn khỏe không?"
      test: ["CMD", "wget", "-qO-", "http://localhost:3000/healthz"]
      interval: 5s
      timeout: 3s
      retries: 5
    # Không có "ports": app KHÔNG mở ra máy, chỉ nginx gọi được nó qua mạng nội bộ

  web:
    image: nginx:1.29-alpine
    ports:
      - "127.0.0.1:8088:80"         # máy:container, chỉ máy bạn truy cập được
    volumes:
      - ./site:/usr/share/nginx/html:ro
      - ./nginx.conf:/etc/nginx/conf.d/default.conf:ro
    depends_on:
      app:
        condition: service_healthy  # chỉ bật web khi app đã khỏe
```

[../lab/compose/nginx.conf](../lab/compose/nginx.conf) chuyển `/api/` sang `http://app:3000/`. Chữ `app` ở đó chính là tên service.

**Bước 1: Bật**

```bash
cd /mnt/data/webnrapp/wso2-lab/hoc/lab/compose
docker compose up -d
```

```text
 Container hoc-compose-app-1 Started
 Container hoc-compose-app-1 Waiting
 Container hoc-compose-app-1 Healthy
 Container hoc-compose-web-1 Starting
 Container hoc-compose-web-1 Started
```

Thấy rõ thứ tự: `app` chạy, Compose **chờ** đến khi `app` khỏe, rồi mới bật `web`. Đó là tác dụng của `condition: service_healthy`.

**Bước 2: Trạng thái**

```bash
docker compose ps
```

```text
SERVICE   STATUS                   PORTS
app       Up 5 seconds (healthy)   3000/tcp
web       Up Less than a second    127.0.0.1:8088->80/tcp
```

`app` có `3000/tcp` nhưng **không** có `->`: cổng không mở ra máy.

**Bước 3: Gọi thử**

```bash
curl http://localhost:8088           # trang tĩnh
curl http://localhost:8088/api/      # qua nginx vào app
curl -m 2 http://localhost:3000      # gọi thẳng app: thất bại
```

```text
<h1>Trang tĩnh do nginx phục vụ</h1>
Xin chào qua Compose từ 3cb2143817df (phiên bản 1.0)
curl: (7) Failed to connect to localhost port 3000 after 0 ms: Couldn't connect to server
```

Đúng như lab WSO2 nên làm: ứng dụng chỉ nhận request đi qua cổng vào.

**Bước 4: Log, vào container, DNS**

```bash
docker compose logs app              # log của một service
docker compose exec web getent hosts app
```

```text
192.168.16.2      app  app
```

`docker compose exec` giống `docker exec` nhưng gọi bằng **tên service**.

**Bước 5: Gỡ**

```bash
docker compose down
```

```text
 Container hoc-compose-app-1 Removed
 Network hoc-compose_default Removed
```

Container và mạng bị xóa. Image `hello:1.0` vẫn còn.

### Phần B: Đọc `compose.yaml` của lab WSO2

> **Ghi chú (7/12/2026):** bảng dưới đây giải thích bản `compose.yaml` của **cấu hình A** (3 container: `mongo`, `apim`, `todo`). File hiện tại trong thư mục lab đã được mở rộng cho cấu hình C (thêm Auth, User, Mail, Postgres, Redis, RabbitMQ, Mailpit và hai web), dùng thêm vài kỹ thuật chưa học ở bài này. Để đọc đúng bản mà bảng mô tả, in nó ra từ lịch sử git:
>
> ```bash
> cd /mnt/data/webnrapp/wso2-lab
> git show 99c2b64:compose.yaml | less     # 99c2b64 là commit đầu tiên của lab
> ```
>
> Học xong bài này, đọc tiếp phần giải thích bản mới ở [BAO-CAO-CAU-HINH-C.md](../../BAO-CAO-CAU-HINH-C.md#3-đã-thay-đổi-gì-và-vì-sao).

Mở bản `compose.yaml` ở trên song song với bảng.

| Dòng | Nghĩa | Học ở |
| --- | --- | --- |
| `name: wso2-lab` | Tên project. Container sẽ là `wso2-lab-todo-1`... | bài này |
| **`mongo:`** | | |
| `image: mongo:8.2.12` | Image có tag cụ thể, không dùng `latest` | bài 3 |
| `volumes: - mongo-data:/data/db` | Volume giữ database | bài 4 |
| `healthcheck: test: ["CMD", "mongosh", ..., "ping"]` | Hỏi Mongo 5 giây một lần, thất bại 12 lần thì `unhealthy` | bài này |
| **`apim:`** | | |
| `image: wso2/wso2am:4.7.0` | Image của WSO2 trên Docker Hub | bài 3 |
| `./apim/deployment.toml:...:ro` | Bind mount file cấu hình bạn sửa, chỉ đọc | bài 4 |
| `apim-db:.../repository/database` | Volume cho database H2 của APIM | bài 4 |
| `JAVA_OPTS: "-Xms512m -Xmx1536m"` | Biến môi trường: giới hạn bộ nhớ Java | bài 5 |
| `mem_limit: 3g` | Trần RAM của container | bài này |
| `ports: "127.0.0.1:9443:9443"` ... | Mở 3 cổng, chỉ cho máy bạn | bài 2 |
| `healthcheck: ... start_period: 60s` | APIM khởi động chậm; 60 giây đầu kiểm tra hỏng không bị tính | bài này |
| **`todo:`** | | |
| `build: context: .` | Build context là thư mục `wso2-lab` | bài 5 |
| `args: SERVICE_DIR: todo` | Truyền `ARG SERVICE_DIR` cho Dockerfile | bài 7 |
| `MONGO_URL: mongodb://mongo:27017/nrapp` | Gọi Mongo bằng tên service | bài 8 |
| `WSO2_JWKS_URL: https://apim:9443/...` | Gọi APIM bằng tên service | bài 8 |
| `depends_on: mongo: condition: service_healthy` | Chờ Mongo khỏe mới chạy Todo | bài này |
| `ports: "127.0.0.1:5003:5003"` | Mở Todo ra máy để so sánh gọi thẳng và gọi qua WSO2 (README ghi rõ là chỉ cho lab) | bài 2 |
| **`volumes:`** (cấp cao nhất) | Khai báo 2 volume `mongo-data`, `apim-db` | bài 4 |

Chú ý: `todo` chỉ chờ `mongo`, **không** chờ `apim`. Todo vẫn khởi động được khi APIM chưa lên, vì nó chỉ cần APIM lúc kiểm tra token của request.

Xem trên lab thật (các lệnh này chỉ đọc, không thay đổi gì):

```bash
cd /mnt/data/webnrapp/wso2-lab
docker compose ps
docker compose exec todo sh -c 'getent hosts mongo apim'
docker compose config | head -40        # file sau khi Compose ghép mọi giá trị
```

### Lệnh hằng ngày

```bash
docker compose up -d               # bật / áp thay đổi trong compose.yaml
docker compose up -d --build todo  # build lại image rồi chạy (sau khi sửa code)
docker compose ps                  # trạng thái
docker compose logs -f todo        # theo dõi log một service
docker compose exec todo sh        # vào container của service
docker compose restart todo        # khởi động lại, KHÔNG đọc lại compose.yaml
docker compose stop                # dừng, giữ container
docker compose down                # xóa container và mạng, GIỮ volume
docker compose down -v             # xóa cả volume: MẤT DỮ LIỆU
```

## 4. Hay nhầm

| Nhầm | Đúng |
| --- | --- |
| Sửa `compose.yaml` rồi `docker compose restart` | `restart` không đọc lại file. Dùng `docker compose up -d` |
| Sửa code rồi `docker compose up -d` | Image không tự build lại. Dùng `up -d --build` |
| `depends_on: [mongo]` là chờ Mongo sẵn sàng | Chỉ chờ Mongo **được khởi động**. Cần `condition: service_healthy` |
| `docker compose down -v` để "dọn sạch" | Mất mọi dữ liệu trong volume |
| Chạy `docker compose` sai thư mục | Compose tìm `compose.yaml` ở thư mục hiện tại. Ở chỗ khác thì thêm `-f <đường dẫn>` |

## 5. Tự kiểm tra

1. Bạn sửa `JAVA_OPTS` của `apim` trong `compose.yaml`. Lệnh nào áp thay đổi?
2. Bạn sửa `todo/src/main.ts`. Lệnh nào để chạy code mới?
3. Trong bài tập A, vì sao `curl localhost:3000` thất bại mà `curl localhost:8088/api/` lại được?
4. Nếu bỏ `condition: service_healthy` ở `todo`, điều gì có thể xảy ra khi chạy `docker compose up -d` lần đầu?
5. Viết `compose.yaml` cho bài 8 (một `web` nginx, và một `client` alpine chạy `sleep 3600`), rồi `docker compose exec client wget -qO- http://web`.

<details>
<summary>Đáp án</summary>

1. `docker compose up -d`. Compose thấy cấu hình `apim` đổi nên tạo lại container đó.
2. `docker compose up -d --build todo`.
3. `app` không có `ports:` nên máy bạn không gọi thẳng được. nginx (`web`) cùng mạng với `app` nên gọi được `http://app:3000`, và `web` có mở cổng 8088 ra máy.
4. Todo khởi động khi Mongo chưa nhận kết nối, có thể lỗi kết nối database lúc khởi động.
5. Ví dụ:

   ```yaml
   name: bai8
   services:
     web:
       image: nginx:1.29-alpine
     client:
       image: alpine
       command: ["sleep", "3600"]
   ```

   `command:` trong Compose thay cho `CMD` của image, giống gõ lệnh sau tên image ở `docker run`. Nhớ `docker compose down` sau khi xong.

</details>

## 6. Đọc tài liệu chính thức

- [Run a multi-container app with Compose](https://docs.docker.com/learn/content/run-a-multi-container-app-with-compose/): bài hướng dẫn, đọc hết.
- [Docker Compose](https://docs.docker.com/compose/): trang tổng quan.
- [Compose file: services](https://docs.docker.com/reference/compose-file/services/): trang tra cứu mọi khóa của một service. Mỗi khi gặp khóa lạ trong `compose.yaml`, tra ở đây.

---

**Hết phần 1.** Kiểm tra: bạn có giải thích được từng dòng của [../../Dockerfile](../../Dockerfile) và bản `compose.yaml` cấu hình A (`git show 99c2b64:compose.yaml`) không? Nếu được, sang phần 2.

**Tiếp theo:** [Bài 10: Vì sao cần Kubernetes](../k8s/10-vi-sao-can-kubernetes.md)
