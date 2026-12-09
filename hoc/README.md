# Học Docker từ đầu

Khóa này đi theo đúng thứ tự của tài liệu chính thức [docs.docker.com](https://docs.docker.com/learn/). Mỗi bài dạy **một** ý, dựa trên bài trước, và chỉ rõ trang tài liệu chính thức nên đọc sau khi học xong.

Mọi lệnh trong khóa đã được chạy thật trên máy này (ngày 2/12/2026, Docker 29.8.1). Các đoạn "Kết quả mong đợi" là kết quả thật. Tên container, mã ID và giờ trên máy bạn sẽ khác.

## Cách học

1. **Học theo thứ tự, không nhảy bài.** Bài 9 cần bài 8, bài 7 cần bài 5...
2. **Gõ từng lệnh, đọc kết quả rồi mới gõ lệnh tiếp.** Đừng dán cả khối lệnh. So kết quả với phần "Kết quả mong đợi", khác thì dừng lại tìm hiểu.
3. **Tự trả lời phần "Tự kiểm tra" trước khi mở đáp án.** Không trả lời được thì đọc lại bài.
4. **Học xong mỗi bài mới mở tài liệu chính thức.** Lúc đó bạn đã có khung để hiểu, đọc sẽ nhanh hơn nhiều.

Mỗi bài có cùng bố cục: **Vấn đề** (vì sao cần) → **Khái niệm** → **Thực hành** → **Hay nhầm** → **Tự kiểm tra** → **Đọc tài liệu chính thức**.

## Tài liệu chính thức được sắp xếp thế nào

Biết tài liệu chia làm mấy phần thì tra cứu nhanh hơn nhiều.

**Docker** (docs.docker.com):

| Phần | Dùng để | Địa chỉ |
| --- | --- | --- |
| Learn (Guides) | Học theo bài, có thực hành. Phần Docker của khóa này đi theo các bài ở đây | https://docs.docker.com/learn/ |
| Docker Engine | Kiến trúc, mạng, lưu trữ. Đọc khi cần hiểu sâu | https://docs.docker.com/engine/ |
| Reference | Tra cứu: mọi lệnh `docker`, mọi lệnh trong Dockerfile, mọi khóa trong `compose.yaml` | https://docs.docker.com/reference/dockerfile/ |

Mẹo: **Learn để học, Reference để tra.** Đừng đọc Reference từ đầu đến cuối.

## Chuẩn bị

```bash
docker version            # cần thấy cả "Client" và "Server"
docker compose version
```

Máy này đã có đủ.

## Lộ trình

### Các bài

| Bài | Học gì | Dựa trên tài liệu chính thức | Thời gian |
| --- | --- | --- | --- |
| [01](docker/01-container-la-gi.md) | Container là gì, Docker gồm những phần nào | What is a container?, Docker Engine | 20 phút |
| [02](docker/02-chay-container.md) | Chạy, xem, vào trong, dừng, xóa container | Run your first container | 30 phút |
| [03](docker/03-image-va-registry.md) | Image, tag, registry | What is a container?, Share your image | 25 phút |
| [04](docker/04-du-lieu-volume-bind-mount.md) | Giữ dữ liệu: volume và bind mount | Keep data with volumes and bind mounts | 25 phút |
| [05](docker/05-viet-dockerfile.md) | Tự viết Dockerfile, build image | Write your first Dockerfile | 40 phút |
| [06](docker/06-layer-va-build-cache.md) | Layer và build cache | How image layers and the build cache work | 25 phút |
| [07](docker/07-multi-stage-va-dockerfile-du-an.md) | Multi-stage build, đọc Dockerfile của dự án | Shrink your image with multi-stage builds | 30 phút |
| [08](docker/08-mang-giua-cac-container.md) | Mạng: container gọi nhau bằng tên | Networking overview | 25 phút |
| [09](docker/09-docker-compose.md) | Docker Compose, đọc `compose.yaml` của lab | Run a multi-container app with Compose | 40 phút |

**Mốc kiểm tra:** tự giải thích được từng dòng của [../Dockerfile](../Dockerfile) và [../compose.yaml](../compose.yaml).

## Thư mục

```text
hoc/
├── README.md          bạn đang đọc
├── docker/            bài 01-09
└── lab/               file mẫu cho phần thực hành, đã chạy thử
    ├── hello/         ứng dụng Node nhỏ dùng xuyên suốt khóa
    ├── cache/         thí nghiệm build cache (bài 6)
    ├── multistage/    thí nghiệm multi-stage (bài 7)
    └── compose/       bài tập Compose (bài 9)
```
