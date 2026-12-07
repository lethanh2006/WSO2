# Bài 4: Giữ dữ liệu bằng volume và bind mount

> **Dựa trên tài liệu chính thức:** [Keep data with volumes and bind mounts](https://docs.docker.com/learn/content/keep-data-with-volumes-and-bind-mounts/), [Volumes](https://docs.docker.com/engine/storage/volumes/), [Bind mounts](https://docs.docker.com/engine/storage/bind-mounts/)
> **Thời gian:** 25 phút. **Cần biết trước:** [Bài 3](03-image-va-registry.md) (lớp ghi được của container).

## Mục tiêu

Sau bài này bạn:
- giữ được dữ liệu khi container bị xóa;
- phân biệt volume và bind mount, biết lúc nào dùng cái nào;
- đọc hiểu phần `volumes:` trong `compose.yaml` của lab.

## 1. Vấn đề

Bài 2 và 3 cho thấy: xóa container là mất lớp ghi được, mất luôn dữ liệu. Với nginx thì không sao. Với MongoDB thì xóa container là **mất cả database**.

Mà container lại hay bị xóa: nâng phiên bản image, đổi cấu hình, `docker compose down`... Dữ liệu phải nằm **ngoài** container.

## 2. Khái niệm

Có hai cách chính để gắn chỗ lưu bên ngoài vào container:

```text
             Volume                                  Bind mount
┌───────────────────────────┐           ┌───────────────────────────┐
│ container: /data/db       │           │ container: /usr/share/... │
└────────────┬──────────────┘           └────────────┬──────────────┘
             │                                       │
┌────────────▼──────────────┐           ┌────────────▼──────────────┐
│ Docker quản lý, nằm ở      │           │ thư mục BẠN chọn trên máy │
│ /var/lib/docker/volumes/.. │           │ vd ./site, ./apim/...     │
└───────────────────────────┘           └───────────────────────────┘
```

| | Volume | Bind mount |
| --- | --- | --- |
| Là gì | Chỗ lưu do Docker tạo và quản lý, có tên | Một file/thư mục **có sẵn trên máy** được gắn vào container |
| Bạn chỉ định | Tên volume: `-v mongo-data:/data/db` | Đường dẫn trên máy: `-v "$PWD/site":/usr/share/...` |
| Dùng cho | **Dữ liệu ứng dụng sở hữu**: database, file upload | **File bạn sửa**: cấu hình, mã nguồn khi dev |
| Sửa từ máy | Không nên đụng trực tiếp | Sửa trên máy là container thấy ngay |

Quy tắc trong tài liệu chính thức: **volume cho dữ liệu của ứng dụng, bind mount cho file bạn tự sửa.**

Lab WSO2 dùng cả hai, đúng theo quy tắc đó:

```yaml
# ../../compose.yaml
mongo:
  volumes:
    - mongo-data:/data/db                      # volume: database của Mongo
apim:
  volumes:
    - ./apim/deployment.toml:/home/.../deployment.toml:ro   # bind mount: file cấu hình bạn sửa
    - apim-db:/home/.../repository/database                 # volume: database của APIM
```

Đuôi `:ro` (read-only) nghĩa là container chỉ được đọc.

## 3. Thực hành

### Bước 1: Volume giữ dữ liệu qua nhiều container

```bash
docker volume create hoc-data

# Container thứ nhất ghi một dòng rồi tự xóa (--rm)
docker run --rm -v hoc-data:/data alpine sh -c 'echo "ghi luc $(date +%T)" >> /data/nhat-ky.txt'

# Container thứ hai, hoàn toàn mới, ghi thêm một dòng
docker run --rm -v hoc-data:/data alpine sh -c 'echo "ghi luc $(date +%T)" >> /data/nhat-ky.txt'

# Container thứ ba đọc
docker run --rm -v hoc-data:/data alpine cat /data/nhat-ky.txt
```

```text
ghi luc 08:38:02
ghi luc 08:38:03
```

Ba container khác nhau, đều đã bị xóa, nhưng dữ liệu vẫn còn vì nó nằm trong volume.

Volume nằm ở đâu trên máy:

```bash
docker volume inspect hoc-data --format '{{.Mountpoint}}'
```

```text
/var/lib/docker/volumes/hoc-data/_data
```

Thư mục này thuộc root và do Docker quản lý. Đừng sửa tay trong đó.

### Bước 2: Bind mount để sửa file từ máy

```bash
mkdir -p ~/hoc-lab/site
echo '<h1>Trang cua toi</h1>' > ~/hoc-lab/site/index.html

docker run -d --name web -p 127.0.0.1:8088:80 \
  -v ~/hoc-lab/site:/usr/share/nginx/html:ro \
  nginx:1.29-alpine

curl http://localhost:8088
```

```text
<h1>Trang cua toi</h1>
```

Sửa file **trên máy**, không cần đụng tới container:

```bash
echo '<h1>Da sua tren may</h1>' > ~/hoc-lab/site/index.html
curl http://localhost:8088
```

```text
<h1>Da sua tren may</h1>
```

Container thấy thay đổi ngay, vì thư mục trong container **chính là** thư mục trên máy.

### Bước 3: `:ro` chặn container ghi

```bash
docker exec web sh -c 'echo x > /usr/share/nginx/html/index.html'
```

```text
sh: can't create /usr/share/nginx/html/index.html: Read-only file system
```

Gắn cấu hình bằng `:ro` là thói quen tốt: ứng dụng có bị chiếm quyền cũng không sửa được cấu hình.

### Bước 4: Cú pháp `--mount`

`-v` ngắn gọn nhưng dễ nhầm. Cú pháp `--mount` dài hơn nhưng rõ ràng, tài liệu chính thức khuyên dùng:

```bash
# Hai lệnh này tương đương
docker run --rm -v hoc-data:/data alpine ls /data
docker run --rm --mount type=volume,source=hoc-data,target=/data alpine ls /data
```

### Dọn dẹp

```bash
docker rm -f web
docker volume rm hoc-data
```

## 4. Hay nhầm

| Nhầm | Đúng |
| --- | --- |
| `docker rm` xóa luôn volume | Không. Volume có tên còn nguyên, phải `docker volume rm` |
| `docker compose down` mất database | Không. `down` giữ volume. **`down -v` mới xóa volume, tức mất dữ liệu** |
| Bind mount một thư mục rỗng vào chỗ có sẵn file | Thư mục gắn vào **che** nội dung có sẵn trong image. Gắn thư mục rỗng vào `/usr/share/nginx/html` thì nginx không còn trang mặc định |
| Ghi đường dẫn tương đối `-v site:/...` cho bind mount | `docker run` hiểu `site` là **tên volume**. Bind mount phải là đường dẫn tuyệt đối (`$PWD/site`). Riêng `compose.yaml` chấp nhận `./site` |

## 5. Tự kiểm tra

1. Bạn nâng Mongo từ `8.2.11` lên `8.2.12` bằng cách xóa container cũ và chạy container mới. Làm sao để không mất dữ liệu?
2. Trong lab, vì sao `deployment.toml` dùng bind mount mà database của APIM lại dùng volume?
3. `docker compose down -v` khác `docker compose down` thế nào?
4. Vì sao nên thêm `:ro` khi gắn file cấu hình?

<details>
<summary>Đáp án</summary>

1. Gắn cùng một volume vào `/data/db` cho cả container cũ và mới. Dữ liệu nằm trong volume, không nằm trong container.
2. `deployment.toml` là file bạn tự sửa trên máy, nên gắn thẳng từ máy (bind mount). Database do APIM tự quản lý, bạn không sửa tay, nên để Docker quản lý (volume).
3. `down` xóa container và network nhưng giữ volume. `down -v` xóa cả volume, mất dữ liệu.
4. Container chỉ cần đọc cấu hình. `:ro` ngăn ứng dụng (hoặc kẻ tấn công chiếm được ứng dụng) sửa nó.

</details>

## 6. Đọc tài liệu chính thức

- [Keep data with volumes and bind mounts](https://docs.docker.com/learn/content/keep-data-with-volumes-and-bind-mounts/): đọc hết, có bài thực hành tương tự.
- [Volumes](https://docs.docker.com/engine/storage/volumes/) và [Bind mounts](https://docs.docker.com/engine/storage/bind-mounts/): đọc phần đầu (khi nào dùng). Phần sau là tra cứu, đọc khi cần.

**Tiếp theo:** [Bài 5: Viết Dockerfile đầu tiên](05-viet-dockerfile.md)
