# Bài 3: Image và registry

> **Dựa trên tài liệu chính thức:** [What is a container?](https://docs.docker.com/get-started/docker-concepts/the-basics/what-is-a-container/) (phần image và registry), [Share your image on Docker Hub](https://docs.docker.com/learn/content/share-your-image-on-docker-hub/)
> **Thời gian:** 25 phút. **Cần biết trước:** [Bài 2](02-chay-container.md).

## Mục tiêu

Sau bài này bạn:
- đọc hiểu một tên image đầy đủ (registry, tên, tag);
- biết image chứa gì ngoài file (lệnh mặc định, cổng, biến môi trường);
- thấy image được xếp từ nhiều lớp (layer);
- hiểu vì sao nhiều container từ cùng một image không ảnh hưởng nhau.

## 1. Vấn đề

Bài 2 bạn gõ `nginx:1.29-alpine` mà không biết image đó ở đâu ra, bên trong có gì, và vì sao xóa container thì thay đổi mất mà image vẫn nguyên.

## 2. Khái niệm

### Image chứa gì

Một image gồm hai phần:
1. **Hệ thống file**: mọi file ứng dụng cần (thư viện hệ thống, Node, mã nguồn...).
2. **Cấu hình**: lệnh chạy mặc định, cổng ứng dụng nghe, biến môi trường, user chạy...

Image **chỉ đọc**. Không ai sửa được image đã build. Muốn khác thì build image mới.

### Image gồm nhiều lớp (layer)

Image được xếp chồng từ nhiều **layer**, mỗi layer là một bộ thay đổi file so với layer bên dưới. Ví dụ image nginx được xây **trên** image alpine:

```text
┌───────────────────────────────┐
│ các script khởi động nginx    │  ← nginx thêm vào
├───────────────────────────────┤
│ cài nginx (51,8 MB)           │  ← nginx thêm vào
├───────────────────────────────┤
│ Alpine Linux (9,1 MB)         │  ← lấy từ image alpine
└───────────────────────────────┘
```

Khi chạy container, Docker đặt thêm **một lớp ghi được (writable layer)** mỏng lên trên cùng, riêng cho container đó. Mọi thay đổi trong container nằm ở lớp này. **Xóa container là xóa lớp này**, image bên dưới không đổi. Đó là lý do ở bài 2 "xin chao" mất sau khi `docker rm`.

Bài 6 sẽ đi sâu vào layer.

### Tên image đầy đủ

```text
docker.io / library / nginx : 1.29-alpine
└registry┘  └─ namespace ─┘└repository┘ └─ tag ─┘
```

| Bạn gõ | Tên đầy đủ |
| --- | --- |
| `nginx:1.29-alpine` | `docker.io/library/nginx:1.29-alpine` |
| `wso2/wso2am:4.7.0` | `docker.io/wso2/wso2am:4.7.0` |
| `alpine` | `docker.io/library/alpine:latest` |

- **Registry** mặc định là Docker Hub (`docker.io`). Image chính thức nằm trong namespace `library`.
- **Tag** là nhãn phiên bản. **Không ghi tag thì Docker hiểu là `latest`.**
- `latest` không có nghĩa là "mới nhất". Nó chỉ là một tag tên `latest`, người đăng image gán cho bản nào cũng được.
- Tag có thể bị gán lại sang image khác. Muốn chắc chắn đúng một image thì dùng **digest** (`nginx@sha256:...`), là mã băm nội dung, không đổi được.

Kết luận thực tế: **luôn ghi tag cụ thể** (`mongo:8.2.12`, không phải `mongo` hay `mongo:latest`). Lab WSO2 làm đúng như vậy trong [../../compose.yaml](../../compose.yaml).

### Registry

Registry là kho chứa image, giống npm registry nhưng cho image. Docker Hub là registry công khai mặc định. Công ty thường có registry riêng. `docker pull` tải image về, `docker push` đẩy image lên.

## 3. Thực hành

### Bước 1: Image đang có trên máy

```bash
docker image ls nginx
```

```text
IMAGE               ID             DISK USAGE   CONTENT SIZE
nginx:1.29-alpine   5616878291a2       93.5MB         26.9MB
```

`CONTENT SIZE` là dung lượng các layer ở dạng nén, xấp xỉ lượng phải tải về. `DISK USAGE` là dung lượng chiếm trên đĩa sau khi giải nén.

### Bước 2: Xem các layer

```bash
docker image history nginx:1.29-alpine
```

Rút gọn (đọc **từ dưới lên**, dòng dưới cùng là layer đầu tiên):

```text
CREATED BY                                      SIZE
RUN /bin/sh -c set -x && apkArch="$(cat …      51.8MB   ← cài nginx
CMD ["nginx" "-g" "daemon off;"]                0B       ← chỉ là cấu hình
EXPOSE map[80/tcp:{}]                           0B
ENTRYPOINT ["/docker-entrypoint.sh"]            0B
COPY 30-tune-worker-processes.sh /docker-ent…   16.4kB
COPY docker-entrypoint.sh / # buildkit          8.19kB
RUN /bin/sh -c set -x && addgroup -g 101…       5.59MB
ENV NGINX_VERSION=1.29.8                        0B
CMD ["/bin/sh"]                                 0B       ← CMD của image alpine
ADD alpine-minirootfs-3.23.4-x86_64.tar.gz /…   9.11MB   ← chính là Alpine Linux
```

Hai điều đáng chú ý:
- Dòng dưới cùng là Alpine: image nginx **xây trên** image alpine.
- Các dòng `0B` (`CMD`, `EXPOSE`, `ENV`) không thêm file. Chúng chỉ ghi cấu hình.

Mỗi dòng ứng với một lệnh trong Dockerfile của nginx. Bài 5 bạn sẽ tự viết Dockerfile.

### Bước 3: Xem cấu hình của image

```bash
docker image inspect nginx:1.29-alpine \
  --format 'Cmd={{.Config.Cmd}} Entrypoint={{.Config.Entrypoint}} Ports={{.Config.ExposedPorts}}'
```

```text
Cmd=[nginx -g daemon off;] Entrypoint=[/docker-entrypoint.sh] Ports=map[80/tcp:{}]
```

Đây là lý do `docker run nginx:1.29-alpine` tự chạy nginx mà bạn không phải gõ lệnh nào: lệnh mặc định đã ghi trong image. Bài 5 giải thích `Cmd` và `Entrypoint`.

### Bước 4: Hai container từ một image thì độc lập

```bash
docker run -d --name web-a nginx:1.29-alpine
docker run -d --name web-b nginx:1.29-alpine

docker exec web-a sh -c 'echo chi-co-o-a > /tmp/x.txt'
docker exec web-b cat /tmp/x.txt
```

```text
cat: can't open '/tmp/x.txt': No such file or directory
```

Mỗi container có lớp ghi được riêng. Xem những gì `web-a` đã thay đổi so với image:

```bash
docker diff web-a
```

```text
C /run
A /run/nginx.pid
C /tmp
A /tmp/x.txt
...
```

`A` là thêm mới (added), `C` là thay đổi (changed). Đó chính là nội dung lớp ghi được của `web-a`.

### Bước 5: Tải image về

```bash
docker pull nginx:1.29-alpine
```

Image đã có nên Docker báo đã là bản mới nhất của tag đó. Với image chưa có, `docker run` tự `pull` trước, như `hello-world` ở bài 1.

### Dọn dẹp

```bash
docker rm -f web-a web-b
```

## 4. Hay nhầm

- **"`latest` là bản mới nhất."** Không. Chỉ là một tag tên như mọi tag khác.
- **"Sửa trong container là sửa image."** Không. Sửa vào lớp ghi được của container. Image không đổi.
- **"Mỗi container tốn thêm cả dung lượng image."** Không. Mọi container dùng chung các layer chỉ đọc của image, mỗi cái chỉ thêm lớp ghi được mỏng của nó.
- **Tên container phải dài ít nhất 2 ký tự.** `docker run --name a` báo `Invalid container name`.

## 5. Tự kiểm tra

1. `postgres:15-alpine` có tên đầy đủ là gì?
2. Bạn chạy 10 container từ image `node:22-alpine` (239 MB). Chúng chiếm khoảng bao nhiêu đĩa: 10 x 239 MB hay ít hơn nhiều? Vì sao?
3. Vì sao lab WSO2 ghi `mongo:8.2.12` mà không ghi `mongo`?
4. Trong `docker image history`, vì sao dòng `CMD` có kích thước 0B?

<details>
<summary>Đáp án</summary>

1. `docker.io/library/postgres:15-alpine`.
2. Ít hơn nhiều. Các layer của image được dùng chung. Mỗi container chỉ thêm lớp ghi được của riêng nó.
3. `mongo` là `mongo:latest`, có thể trỏ sang phiên bản khác vào lúc khác. Ghi rõ `8.2.12` thì chạy lại lúc nào cũng đúng phiên bản đó.
4. `CMD` chỉ ghi cấu hình (lệnh mặc định), không thêm hay sửa file nào.

</details>

## 6. Đọc tài liệu chính thức

- [What is a container?](https://docs.docker.com/get-started/docker-concepts/the-basics/what-is-a-container/): đọc lại phần về image và registry, giờ sẽ dễ hiểu hơn.
- [Share your image on Docker Hub](https://docs.docker.com/learn/content/share-your-image-on-docker-hub/): đọc để biết `docker tag` và `docker push`. Khóa này không bắt buộc đẩy image lên Docker Hub; phần Kubernetes sẽ nạp image thẳng vào cụm.

**Tiếp theo:** [Bài 4: Giữ dữ liệu bằng volume và bind mount](04-du-lieu-volume-bind-mount.md)
