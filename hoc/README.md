# Học Docker và Kubernetes từ đầu

Khóa này đi theo đúng thứ tự của hai bộ tài liệu chính thức: [docs.docker.com](https://docs.docker.com/learn/) và [kubernetes.io/docs](https://kubernetes.io/docs/home/). Mỗi bài dạy **một** ý, dựa trên bài trước, và chỉ rõ trang tài liệu chính thức nên đọc sau khi học xong.

Mọi lệnh trong khóa đã được chạy thật trên máy này (ngày 2/12/2026, Docker 29.8.1, kind 0.33.0, Kubernetes 1.37.0). Các đoạn "Kết quả mong đợi" là kết quả thật. Tên container, mã ID và giờ trên máy bạn sẽ khác.

## Cách học

1. **Học theo thứ tự, không nhảy bài.** Bài 14 cần bài 13, bài 13 cần bài 5...
2. **Gõ từng lệnh, đọc kết quả rồi mới gõ lệnh tiếp.** Đừng dán cả khối lệnh. So kết quả với phần "Kết quả mong đợi", khác thì dừng lại tìm hiểu.
3. **Tự trả lời phần "Tự kiểm tra" trước khi mở đáp án.** Không trả lời được thì đọc lại bài.
4. **Học xong mỗi bài mới mở tài liệu chính thức.** Lúc đó bạn đã có khung để hiểu, đọc sẽ nhanh hơn nhiều.

Mỗi bài có cùng bố cục: **Vấn đề** (vì sao cần) → **Khái niệm** → **Thực hành** → **Hay nhầm** → **Tự kiểm tra** → **Đọc tài liệu chính thức**.

## Hai bộ tài liệu chính thức được sắp xếp thế nào

Biết tài liệu chia làm mấy phần thì tra cứu nhanh hơn nhiều.

**Docker** (docs.docker.com):

| Phần | Dùng để | Địa chỉ |
| --- | --- | --- |
| Learn (Guides) | Học theo bài, có thực hành. Phần Docker của khóa này đi theo các bài ở đây | https://docs.docker.com/learn/ |
| Docker Engine | Kiến trúc, mạng, lưu trữ. Đọc khi cần hiểu sâu | https://docs.docker.com/engine/ |
| Reference | Tra cứu: mọi lệnh `docker`, mọi lệnh trong Dockerfile, mọi khóa trong `compose.yaml` | https://docs.docker.com/reference/dockerfile/ |

**Kubernetes** (kubernetes.io/docs):

| Phần | Dùng để | Địa chỉ |
| --- | --- | --- |
| Concepts | Giải thích **là gì, vì sao**. Nguồn chính của phần Kubernetes trong khóa này | https://kubernetes.io/docs/concepts/ |
| Tutorials | Bài làm theo từng bước. "Learn Kubernetes Basics" (6 bài) tương ứng bài 11 đến 15 ở đây | https://kubernetes.io/docs/tutorials/kubernetes-basics/ |
| Tasks | **Làm việc X thế nào**, ví dụ cách gỡ lỗi Pod | https://kubernetes.io/docs/tasks/ |
| Reference | Tra cứu API, lệnh `kubectl` | https://kubernetes.io/docs/reference/ |
| Getting started | Cài đặt, chọn môi trường học (minikube, kind...) | https://kubernetes.io/docs/setup/ |

Mẹo: **Concepts để hiểu, Tasks để làm, Reference để tra.** Đừng đọc Reference từ đầu đến cuối.

## Chuẩn bị

```bash
docker version            # cần thấy cả "Client" và "Server"
docker compose version
kind version
kubectl version --client
```

Máy này đã có đủ. Phần Kubernetes dùng một cụm kind 3 node tên `hoc`, chiếm khoảng **1,4 GB RAM** khi chạy bài tổng hợp. Nếu máy chật, tắt lab WSO2 trước (`docker compose -f /mnt/data/webnrapp/wso2-lab/compose.yaml stop`, APIM tốn khoảng 1,5 GB). Cụm `hoc` tách biệt hoàn toàn với cụm `nrapp`.

## Lộ trình

### Phần 1: Docker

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

**Mốc kiểm tra phần 1:** tự giải thích được từng dòng của [../Dockerfile](../Dockerfile) và [../compose.yaml](../compose.yaml).

### Phần 2: Kubernetes

| Bài | Học gì | Dựa trên tài liệu chính thức | Thời gian |
| --- | --- | --- | --- |
| [10](k8s/10-vi-sao-can-kubernetes.md) | Vì sao cần Kubernetes, trạng thái mong muốn | Overview, Controllers | 20 phút |
| [11](k8s/11-kien-truc-cum-va-kind.md) | Kiến trúc cụm, dựng cụm bằng kind | Kubernetes Components, Basics module 1 | 30 phút |
| [12](k8s/12-doi-tuong-va-kubectl.md) | Đối tượng, YAML, nhãn, kubectl | Objects In Kubernetes, Labels and Selectors | 30 phút |
| [13](k8s/13-pod.md) | Pod | Pods, Basics module 3 | 30 phút |
| [14](k8s/14-deployment.md) | Deployment: tự phục hồi, co giãn, cập nhật, rollback | Deployments, Basics module 2, 5, 6 | 40 phút |
| [15](k8s/15-service.md) | Service và DNS | Service, DNS, Basics module 4 | 40 phút |
| [16](k8s/16-configmap-secret.md) | ConfigMap và Secret | ConfigMaps, Secrets | 25 phút |
| [17](k8s/17-luu-tru.md) | PersistentVolume, PVC, StatefulSet | Persistent Volumes, StatefulSets | 30 phút |
| [18](k8s/18-probe-va-tai-nguyen.md) | Probe (kiểm tra sức khỏe), requests và limits | Probes, Resource Management | 35 phút |
| [19](k8s/19-bai-tong-hop-todo.md) | Namespace, đưa Todo + Mongo của lab lên Kubernetes | Namespaces, tổng hợp | 60 phút |
| [20](k8s/20-go-loi.md) | Gỡ lỗi có phương pháp, dọn dẹp | Debug Pods | 30 phút |

**Mốc kiểm tra phần 2:** tự viết được manifest cho một service có database từ một file `compose.yaml`, và tự tìm ra vì sao một Pod không chạy.

## Thư mục

```text
hoc/
├── README.md          bạn đang đọc
├── docker/            bài 01-09
├── k8s/               bài 10-20
└── lab/               file mẫu cho phần thực hành, đã chạy thử
    ├── hello/         ứng dụng Node nhỏ dùng xuyên suốt khóa
    ├── cache/         thí nghiệm build cache (bài 6)
    ├── multistage/    thí nghiệm multi-stage (bài 7)
    ├── compose/       bài tập Compose (bài 9)
    └── k8s/           manifest Kubernetes (bài 11-19), todo/ là bài tổng hợp
```

## Sau khóa này

- [../HOC-DOCKER-K8S.md](../HOC-DOCKER-K8S.md): bảng tra cứu nhanh, dùng **sau** khi đã học xong.
- `../../backend/docs/KUBERNETES.md` và `../../backend/k8s/`: manifest thật của NRApp. Học xong bài 19 bạn sẽ đọc hiểu được chúng.
