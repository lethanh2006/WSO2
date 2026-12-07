# Bài 8: Mạng giữa các container

> **Dựa trên tài liệu chính thức:** [Networking overview](https://docs.docker.com/engine/network/)
> **Thời gian:** 25 phút. **Cần biết trước:** [Bài 2](02-chay-container.md) (cổng).

## Mục tiêu

Sau bài này bạn:
- cho hai container gọi nhau **bằng tên**;
- hiểu vì sao `localhost` trong container không phải máy bạn;
- phân biệt mạng mặc định và mạng tự tạo;
- hiểu vì sao Todo kết nối `mongodb://mongo:27017`.

## 1. Vấn đề

Lab có 3 container: Todo cần gọi Mongo, WSO2 cần gọi Todo. Chúng gọi nhau bằng địa chỉ nào?
- Dùng `localhost`? Không được (xem bước 3).
- Dùng IP của container? Được, nhưng IP đổi mỗi lần tạo lại container.

Cần một cách gọi **bằng tên** cố định.

## 2. Khái niệm

### Mỗi container có mạng riêng

Nhờ namespace (bài 1), mỗi container có card mạng, IP và **`localhost` của riêng nó**. `localhost` bên trong container là **chính container đó**.

### Hai loại mạng bridge

| | Mạng `bridge` mặc định | Mạng bridge **tự tạo** |
| --- | --- | --- |
| Có khi nào | Container chạy không ghi `--network` | `docker network create ten-mang` |
| Gọi nhau bằng IP | Được | Được |
| Gọi nhau **bằng tên** | **Không** | **Được**, nhờ DNS nội bộ của Docker |

Trên mạng tự tạo, Docker có một **DNS server nội bộ ở `127.0.0.11`**. Container hỏi "`web` là IP nào?", DNS trả về IP hiện tại của container tên `web`.

```text
┌──────────── mạng hoc-net ─────────────────────────┐
│                                                   │
│  ┌──────────┐  "web" là IP nào?   ┌────────────┐  │
│  │ client   │ ──────────────────▶ │ DNS Docker │  │
│  │          │ ◀── 192.168.16.2 ── │ 127.0.0.11 │  │
│  │          │                     └────────────┘  │
│  │          │ ──── GET / ────────▶ ┌──────────┐   │
│  └──────────┘                      │ web      │   │
│                                    │ :80      │   │
│                                    └──────────┘   │
└───────────────────────────────────────────────────┘
```

### Cổng mở (`-p`) chỉ dành cho máy bạn

`-p` để **máy bạn** gọi vào container. Container gọi nhau trong cùng mạng thì gọi **thẳng cổng của container**, không cần `-p`.

Trong lab, Todo gọi `mongo:27017` dù service `mongo` không có `ports:` nào.

## 3. Thực hành

### Bước 1: Tạo mạng và một web server

```bash
docker network create hoc-net
docker run -d --name web --network hoc-net nginx:1.29-alpine
```

Không có `-p`: máy bạn không gọi được `web`, chỉ container trong `hoc-net` gọi được.

### Bước 2: Gọi bằng tên từ container khác cùng mạng

```bash
docker run --rm --network hoc-net alpine wget -qO- http://web | grep title
```

```text
<title>Welcome to nginx!</title>
```

`web` được đổi thành IP nhờ DNS của Docker. Xem DNS trả gì:

```bash
docker run --rm --network hoc-net alpine sh -c 'grep nameserver /etc/resolv.conf; nslookup web'
```

```text
nameserver 127.0.0.11
Name:	web
Address: 192.168.16.2
```

### Bước 3: Khác mạng thì không thấy tên

```bash
docker run --rm alpine wget -qO- -T 3 http://web
```

```text
wget: bad address 'web'
```

Container này nằm ở mạng mặc định, không biết `web` là ai. `bad address` nghĩa là **không phân giải được tên**.

### Bước 4: `localhost` là chính container

```bash
docker run --rm --network hoc-net alpine wget -qO- -T 3 http://localhost
```

```text
wget: can't connect to remote host: Connection refused
```

`localhost` ở đây là container `alpine`, mà trong nó không có gì nghe cổng 80. `Connection refused` nghĩa là **tìm thấy máy nhưng không có ai nghe cổng đó**. Đây là lỗi kinh điển khi ghi `MONGO_URL=mongodb://localhost:27017` trong container.

### Bước 5: Mạng mặc định không phân giải tên

```bash
docker run -d --name web-mac-dinh nginx:1.29-alpine
docker run --rm alpine wget -qO- -T 3 http://web-mac-dinh
```

```text
wget: bad address 'web-mac-dinh'
```

Cả hai container cùng ở mạng `bridge` mặc định mà vẫn không gọi nhau bằng tên được. Luôn tạo mạng riêng (Compose tự làm việc này, bài 9).

### Bước 6: Xem mạng của lab WSO2

```bash
docker network ls
docker network inspect wso2-lab_default \
  --format '{{range .Containers}}{{.Name}} {{.IPv4Address}}{{"\n"}}{{end}}'
```

Compose đã tự tạo mạng `wso2-lab_default` và đưa cả ba container `mongo`, `apim`, `todo` vào đó. Vì vậy Todo gọi được `mongo:27017` và `apim:9443` bằng tên. (Cần lab đang chạy: `docker compose ps` trong thư mục `wso2-lab`.)

### Dọn dẹp

```bash
docker rm -f web web-mac-dinh
docker network rm hoc-net
```

## 4. Hay nhầm

| Triệu chứng | Nguyên nhân |
| --- | --- |
| `Connection refused` khi gọi `localhost:27017` từ container | `localhost` là chính container. Dùng tên container/service |
| `bad address` / `getaddrinfo ENOTFOUND mongo` | Hai container không cùng một mạng tự tạo, hoặc gõ sai tên |
| Thêm `-p 27017:27017` cho Mongo để Todo gọi được | Không cần. Cùng mạng thì gọi thẳng. `-p` chỉ để máy bạn gọi, và mở Mongo ra máy là thêm rủi ro |
| Ghi IP container vào cấu hình | IP đổi khi tạo lại container. Dùng tên |

## 5. Tự kiểm tra

1. Trong `compose.yaml` của lab, vì sao `todo` dùng `MONGO_URL: mongodb://mongo:27017/nrapp` mà không dùng `localhost`?
2. Service `mongo` trong lab không có `ports:`. Todo có gọi được Mongo không? Máy bạn có gọi được Mongo ở `localhost:27017` không?
3. `bad address` và `Connection refused` khác nhau thế nào?
4. Từ máy bạn gọi `curl http://web` (container `web` ở bước 1) có được không?

<details>
<summary>Đáp án</summary>

1. `localhost` trong container Todo là chính Todo. `mongo` là tên service, được DNS của Docker đổi thành IP container Mongo.
2. Todo gọi được, vì cùng mạng `wso2-lab_default`. Máy bạn không gọi được, vì không mở cổng ra máy.
3. `bad address`: không đổi được tên thành IP (sai tên, khác mạng). `Connection refused`: có địa chỉ, nhưng không có chương trình nào nghe cổng đó.
4. Không. Máy bạn không dùng DNS nội bộ của Docker, và `web` không mở cổng nào ra máy.

</details>

## 6. Đọc tài liệu chính thức

- [Networking overview](https://docs.docker.com/engine/network/): đọc phần giới thiệu, phần mạng bridge tự tạo và phần DNS. Bỏ qua các driver khác (`host`, `overlay`, `macvlan`...) lúc này.

**Tiếp theo:** [Bài 9: Docker Compose](09-docker-compose.md)
