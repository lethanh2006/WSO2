# Bài 1: Container là gì

> **Dựa trên tài liệu chính thức:** [What is a container?](https://docs.docker.com/get-started/docker-concepts/the-basics/what-is-a-container/), [Docker Engine](https://docs.docker.com/engine/)
> **Thời gian:** 20 phút. **Cần biết trước:** dùng được terminal Linux.

## Mục tiêu

Sau bài này bạn:
- giải thích được container bằng lời của mình, và nó khác máy ảo ở đâu;
- biết khi gõ `docker ...` thì những thành phần nào làm việc;
- tự chứng minh được "container chỉ là một tiến trình được cách ly".

## 1. Vấn đề

Muốn chạy service Todo của lab, máy cần:
- Node.js 22, không phải 18 hay 24;
- đúng các thư viện trong `package-lock.json`;
- một MongoDB 8.2 đang chạy;
- đúng các biến môi trường.

Máy bạn có thể có đủ. Máy đồng nghiệp lệch một phiên bản Node, máy chủ thiếu MongoDB... Mỗi máy lỗi một kiểu. Đó là câu "máy tôi chạy được mà".

Hai cách cũ:
- **Viết tài liệu cài đặt thật dài.** Dễ sai, dễ lỗi thời.
- **Dùng máy ảo (VM).** Đóng gói được cả hệ điều hành, nhưng mỗi VM chạy một nhân (kernel) riêng, tốn hàng GB và khởi động mất cả chục giây.

Container là cách thứ ba.

## 2. Khái niệm

### Container

**Container là một tiến trình (process) bình thường trên máy, nhưng bị cách ly:** nó chỉ thấy file, tiến trình và mạng của riêng nó, và bị giới hạn CPU, RAM. Mọi thứ ứng dụng cần (Node, thư viện, mã nguồn) được đóng gói đi kèm.

Linux làm được việc cách ly này nhờ hai tính năng có sẵn trong kernel:
- **namespaces**: mỗi container có "góc nhìn" riêng về tiến trình, mạng, hệ thống file, tên máy;
- **cgroups**: giới hạn tài nguyên (CPU, RAM) cho từng container.

Docker không phát minh ra hai tính năng này. Docker làm cho việc dùng chúng trở nên dễ.

### Container khác máy ảo

| | Máy ảo (VM) | Container |
| --- | --- | --- |
| Có kernel riêng | Có. Mỗi VM chạy cả một hệ điều hành | Không. **Dùng chung kernel của máy** |
| Khởi động | Hàng chục giây (phải boot hệ điều hành) | Thường dưới 1 giây (chỉ là chạy một tiến trình) |
| Dung lượng | Hàng GB | Từ vài MB (`alpine` khoảng 13 MB) |
| Cách ly | Rất mạnh | Mạnh, nhưng chung kernel nên kém VM |

Hệ quả của việc dùng chung kernel: image Linux chỉ chạy trên kernel Linux. Docker Desktop trên Windows/macOS thật ra tự chạy một máy ảo Linux nhỏ phía sau.

### Image và container

- **Image**: bản đóng gói **chỉ đọc**, chứa hệ thống file và cấu hình để chạy ứng dụng.
- **Container**: một bản **đang chạy** tạo ra từ image.

Với lập trình viên: image giống **class**, container giống **object**. Một image tạo được nhiều container, mỗi container độc lập với nhau. Bài 3 nói kỹ về image.

### Docker gồm những phần nào

```text
  Bạn gõ lệnh                 Chạy nền, làm việc thật               Kho image
┌──────────────┐  Docker API ┌───────────────────────────┐  tải về ┌──────────────┐
│ docker (CLI) │ ──────────▶ │ dockerd (Docker daemon)    │ ◀────── │ Registry     │
│  = client    │             │ quản lý image, container,  │         │ (Docker Hub) │
└──────────────┘             │ network, volume            │         └──────────────┘
                             └───────────────────────────┘
```

- **Client** (`docker`): chương trình bạn gõ. Nó **không tự chạy container**, chỉ gửi yêu cầu.
- **Daemon** (`dockerd`): tiến trình chạy nền. Nó build image, tạo và quản lý container, network, volume.
- **Registry**: nơi lưu image. Mặc định là Docker Hub.

Client và daemon nói chuyện qua Docker API. Vì vậy client có thể điều khiển daemon ở máy khác.

## 3. Thực hành

### Bước 1: Thấy client và daemon là hai phần riêng

```bash
docker version
```

Kết quả có hai khối, `Client` và `Server`. Server chính là `dockerd`. Dừng daemon thì lệnh này chỉ in được phần Client và báo lỗi không kết nối được.

### Bước 2: Container đầu tiên

```bash
docker run --rm hello-world
```

Kết quả mong đợi (lần đầu có thêm vài dòng tải image):

```text
Hello from Docker!
This message shows that your installation appears to be working correctly.

To generate this message, Docker took the following steps:
 1. The Docker client contacted the Docker daemon.
 2. The Docker daemon pulled the "hello-world" image from the Docker Hub.
    (amd64)
 3. The Docker daemon created a new container from that image which runs the
    executable that produces the output you are currently reading.
 4. The Docker daemon streamed that output to the Docker client, which sent it
    to your terminal.
```

Bốn bước được in ra đúng là sơ đồ ở trên: client gọi daemon → daemon tải image từ registry → daemon tạo container → output đi ngược về terminal. `--rm` nghĩa là xóa container khi nó chạy xong.

### Bước 3: Chứng minh container chỉ là một tiến trình

Chạy một container làm đúng một việc là ngủ 1000 giây:

```bash
docker run -d --name ngu alpine sleep 1000
```

Nhìn từ **bên trong** container:

```bash
docker exec ngu ps
```

```text
PID   USER     TIME  COMMAND
    1 root      0:00 sleep 1000
    7 root      0:00 ps
```

Bên trong chỉ có 2 tiến trình, và `sleep` là tiến trình số 1, như thể nó là thứ đầu tiên của cả một máy.

Nhìn từ **máy bạn**:

```bash
ps -eo pid,user,cmd | grep "[s]leep 1000"
```

```text
 598977 root     sleep 1000
```

**Cùng một tiến trình**, nhưng ở máy bạn nó mang số 598977 và nằm giữa hàng trăm tiến trình khác. Container không phải máy ảo. Nó là tiến trình bình thường được namespace "che mắt".

### Bước 4: Chung kernel, khác hệ điều hành

```bash
uname -r                                   # kernel của máy
docker run --rm alpine uname -r            # kernel nhìn từ container
grep PRETTY /etc/os-release                # hệ điều hành của máy
docker run --rm alpine cat /etc/os-release | head -1
```

```text
7.0.0-34-generic
7.0.0-34-generic
PRETTY_NAME="Linux Mint 22.3"
NAME="Alpine Linux"
```

Container thấy mình là Alpine Linux (vì hệ thống file trong image là của Alpine), nhưng **kernel là của máy bạn**.

### Dọn dẹp

```bash
docker rm -f ngu
```

## 4. Hay nhầm

- **"Container là máy ảo nhẹ."** Không hẳn. Container không có kernel riêng, nó là tiến trình trên kernel của máy.
- **"Docker là container."** Docker là một công cụ để chạy container. Kubernetes không cần Docker: các node của nó dùng `containerd` (bài 11 sẽ thấy).
- **"Gõ `docker` là Docker chạy."** Client chỉ gửi yêu cầu. Daemon không chạy thì mọi lệnh đều báo `Cannot connect to the Docker daemon`.

## 5. Tự kiểm tra

1. Vì sao container khởi động nhanh hơn máy ảo?
2. Bạn gõ `docker run nginx`. Thành phần nào thực sự tạo ra container?
3. Trong bước 3, `sleep` là PID 1 bên trong nhưng là PID 598977 bên ngoài. Đó có phải hai tiến trình khác nhau không?
4. Một image Linux có chạy trực tiếp trên kernel Windows được không? Vì sao?

<details>
<summary>Đáp án</summary>

1. Container không phải boot hệ điều hành hay kernel. Khởi động container chỉ là chạy một tiến trình với vài thiết lập cách ly.
2. Daemon `dockerd`. Client `docker` chỉ gửi yêu cầu qua Docker API.
3. Không. Là cùng một tiến trình. PID namespace cho container một bảng số tiến trình riêng.
4. Không. Container dùng chung kernel của máy, mà chương trình trong image Linux cần kernel Linux. Docker Desktop giải quyết bằng một máy ảo Linux chạy ngầm.

</details>

## 6. Đọc tài liệu chính thức

- [What is a container?](https://docs.docker.com/get-started/docker-concepts/the-basics/what-is-a-container/): đọc hết. Trang này cũng giới thiệu sơ lược image và registry, bài 3 sẽ nói kỹ.
- [Docker Engine](https://docs.docker.com/engine/): chỉ đọc phần giới thiệu về mô hình client và daemon `dockerd`.

**Tiếp theo:** [Bài 2: Chạy và quản lý container](02-chay-container.md)
