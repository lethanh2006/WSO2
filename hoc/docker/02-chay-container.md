# Bài 2: Chạy và quản lý container

> **Dựa trên tài liệu chính thức:** [Run your first container](https://docs.docker.com/learn/content/run-your-first-container/)
> **Thời gian:** 30 phút. **Cần biết trước:** [Bài 1](01-container-la-gi.md).

## Mục tiêu

Sau bài này bạn:
- chạy một web server trong container và mở nó trên trình duyệt;
- hiểu cổng `-p máy:container` hoạt động thế nào;
- xem log, vào bên trong, dừng, bật lại và xóa container;
- biết thay đổi bên trong container mất đi lúc nào.

## 1. Vấn đề

Bài 1 chạy container in ra một dòng rồi thoát. Ứng dụng thật (web server, API, database) chạy liên tục, nhận request qua mạng, ghi log. Ta cần biết cách điều khiển chúng.

## 2. Khái niệm

### Vòng đời của container

```text
docker run ─▶ [running] ─docker stop─▶ [exited] ─docker rm─▶ (không còn)
                  ▲                         │
                  └──────docker start───────┘
```

- `docker run` = tạo container **mới** từ image + chạy nó. Gõ hai lần là có hai container.
- `docker stop` chỉ **dừng**. Container vẫn còn, bật lại được bằng `docker start`.
- `docker rm` mới **xóa hẳn**.

### Cổng (port publishing)

Mỗi container có mạng riêng (nhờ namespace). nginx trong container nghe cổng 80 **của container**. Máy bạn không thấy cổng đó, trừ khi bạn mở:

```text
trình duyệt ──▶ 127.0.0.1:8088 (máy bạn) ──Docker chuyển tiếp──▶ :80 (trong container)

docker run -p 127.0.0.1:8088:80 ...
              └── máy ──────┘ └ container
```

- Thứ tự luôn là **máy trước, container sau**.
- Ghi `127.0.0.1:` phía trước thì chỉ máy bạn vào được. Ghi `-p 8088:80` thì máy khác cùng mạng LAN cũng vào được.

### Các cờ hay dùng của `docker run`

| Cờ | Nghĩa |
| --- | --- |
| `-d` | Chạy nền (detached), trả terminal lại cho bạn |
| `--name web` | Đặt tên, để gọi bằng tên thay vì mã ID |
| `-p 127.0.0.1:8088:80` | Mở cổng |
| `-e TEN=giatri` | Đặt biến môi trường |
| `--rm` | Tự xóa container khi nó dừng |
| `-it` | Chạy tương tác (giữ bàn phím và terminal), dùng khi mở shell |

## 3. Thực hành

### Bước 1: Chạy nginx

```bash
docker run -d --name web -p 127.0.0.1:8088:80 nginx:1.29-alpine
```

Docker in ra mã ID dài của container mới. Kiểm tra:

```bash
docker ps
```

```text
CONTAINER ID   IMAGE               STATUS         PORTS                    NAMES
2e4a67775b57   nginx:1.29-alpine   Up 3 seconds   127.0.0.1:8088->80/tcp   web
```

Cột `PORTS` cho thấy cổng 8088 của máy đang trỏ vào cổng 80 của container.

### Bước 2: Gọi thử

```bash
curl -I http://localhost:8088
```

```text
HTTP/1.1 200 OK
Server: nginx/1.29.8
```

Mở http://localhost:8088 trên trình duyệt sẽ thấy trang "Welcome to nginx!".

### Bước 3: Xem log

```bash
docker logs web
```

Dòng cuối là request vừa gửi:

```text
172.17.0.1 - - [02/Dec/2026:08:37:52 +0000] "HEAD / HTTP/1.1" 200 0 "-" "curl/8.5.0" "-"
```

`172.17.0.1` là địa chỉ của máy bạn **nhìn từ mạng của container** (bài 8 giải thích). Docker thu mọi thứ ứng dụng in ra stdout/stderr thành log. Thêm `-f` để theo dõi liên tục (Ctrl+C để thoát).

### Bước 4: Vào bên trong container

```bash
docker exec -it web sh
```

Bạn đang ở trong container. Gõ thử:

```bash
hostname          # ra mã ID của container: mỗi container có tên máy riêng
ps                # PID 1 là "nginx: master process", vài nginx worker
uname -r          # vẫn là kernel của máy bạn (bài 1)
exit
```

`docker exec` chạy **thêm một lệnh** trong container đang chạy. Nó không tạo container mới.

### Bước 5: Sửa bên trong container

```bash
docker exec web sh -c 'echo "xin chao" > /usr/share/nginx/html/index.html'
curl http://localhost:8088
```

```text
xin chao
```

### Bước 6: Dừng rồi bật lại

```bash
docker stop web
docker ps                    # không thấy web
docker ps -a                 # thấy web, STATUS là "Exited (0) ..."
docker start web
curl http://localhost:8088   # vẫn là "xin chao"
```

Dừng rồi bật lại, **thay đổi vẫn còn**. Container đã dừng vẫn giữ nguyên hệ thống file của nó.

### Bước 7: Xóa rồi tạo lại

```bash
docker rm -f web             # -f: dừng và xóa luôn, không cần stop trước
docker run -d --name web -p 127.0.0.1:8088:80 nginx:1.29-alpine
curl -s http://localhost:8088 | grep title
```

```text
<title>Welcome to nginx!</title>
```

"xin chao" **đã mất**. Container mới tạo lại từ image, mà image thì không đổi. Đây là lý do cần volume (bài 4).

### Bước 8: Biến môi trường

```bash
docker run --rm -e TEN=ban alpine sh -c 'echo "Xin chao $TEN"'
```

```text
Xin chao ban
```

Ứng dụng thật đọc cấu hình từ biến môi trường như vậy, ví dụ Todo đọc `MONGO_URL`. Bài 5 sẽ dùng với ứng dụng của chính bạn.

### Dọn dẹp

```bash
docker rm -f web
```

## 4. Hay nhầm

| Nhầm | Đúng |
| --- | --- |
| Gõ lại `docker run` để bật container đã dừng | `docker run` luôn tạo container **mới**. Bật lại cái cũ dùng `docker start` |
| `-p 80:8088` | Máy trước, container sau: `-p 8088:80` |
| `docker stop` là xóa | Chỉ dừng. Xóa là `docker rm` |
| Lỗi `Conflict. The container name "/web" is already in use` | Đã có container tên đó (có thể đang dừng). Xem `docker ps -a`, xóa bằng `docker rm -f web` |
| Lỗi `port is already allocated` | Cổng trên máy đã có chương trình khác dùng. Đổi số bên trái của `-p` |
| `docker exec` vào container đã dừng | Chỉ exec được vào container đang chạy |

## 5. Tự kiểm tra

1. `docker run -d -p 9000:80 nginx:1.29-alpine` rồi mở `http://localhost:80`. Có thấy trang nginx không?
2. Bạn sửa một file trong container rồi `docker stop` và `docker start`. File còn không? Còn nếu `docker rm` rồi `docker run` lại?
3. Khác nhau giữa `docker run alpine ls` và `docker exec ten-container ls`?
4. Vì sao nên ghi `-p 127.0.0.1:8088:80` thay vì `-p 8088:80` khi chạy trên laptop?

<details>
<summary>Đáp án</summary>

1. Không. Cổng mở trên máy là 9000. Phải vào `http://localhost:9000`.
2. Stop/start: còn. Rm rồi run: mất, vì container mới được tạo lại từ image chỉ đọc.
3. `run` tạo một container mới từ image `alpine` rồi chạy `ls` trong đó. `exec` chạy `ls` trong một container **đang chạy sẵn**.
4. Để chỉ máy bạn truy cập được. Không có `127.0.0.1` thì máy khác cùng mạng (wifi quán cà phê chẳng hạn) cũng vào được.

</details>

## 6. Đọc tài liệu chính thức

- [Run your first container](https://docs.docker.com/learn/content/run-your-first-container/): làm lại theo bài trong tài liệu. Họ dùng một ứng dụng to-do khác, nhưng các lệnh giống hệt bài này.
- Tra cứu mọi cờ của `docker run`: chạy `docker run --help`.

**Tiếp theo:** [Bài 3: Image và registry](03-image-va-registry.md)
