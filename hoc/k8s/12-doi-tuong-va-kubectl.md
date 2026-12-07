# Bài 12: Đối tượng Kubernetes, YAML và kubectl

> **Dựa trên tài liệu chính thức:** [Objects In Kubernetes](https://kubernetes.io/docs/concepts/overview/working-with-objects/), [Labels and Selectors](https://kubernetes.io/docs/concepts/overview/working-with-objects/labels/), [The kubectl command-line tool](https://kubernetes.io/docs/concepts/overview/kubectl/), [kubectl reference](https://kubernetes.io/docs/reference/kubectl/)
> **Thời gian:** 30 phút. **Cần biết trước:** [Bài 11](11-kien-truc-cum-va-kind.md), cụm `hoc` đang chạy.

## Mục tiêu

Sau bài này bạn:
- biết "đối tượng" Kubernetes là gì, `spec` khác `status` thế nào;
- đọc được cấu trúc bốn phần của mọi file YAML Kubernetes;
- hiểu nhãn (label) và bộ chọn (selector), thứ "keo dán" của Kubernetes;
- tự tra cứu được bằng `kubectl explain` và tự sinh YAML khung.

## 1. Vấn đề

Bài 10 nói "bạn khai báo trạng thái mong muốn". Khai báo bằng cách nào, viết vào đâu, theo định dạng gì?

## 2. Khái niệm

### Đối tượng (object)

Mọi thứ trong Kubernetes là **đối tượng**: Pod, Deployment, Service, ConfigMap, Node, Namespace... Mỗi đối tượng là **một bản ghi ý định** được lưu trong etcd (qua apiserver). Tạo đối tượng là nói với cụm "tôi muốn cái này tồn tại".

Mỗi đối tượng có hai nửa:

| | `spec` | `status` |
| --- | --- | --- |
| Là | Trạng thái **mong muốn** | Trạng thái **hiện tại** |
| Ai viết | **Bạn** | **Kubernetes** (controller, kubelet) |
| Ví dụ | `replicas: 3` | `readyReplicas: 2` |

Control plane liên tục làm việc để `status` khớp với `spec`. Đây chính là vòng lặp điều khiển ở bài 10, giờ có hình dạng cụ thể.

### Bốn trường bắt buộc

Mọi file YAML Kubernetes đều có:

```yaml
apiVersion: apps/v1      # 1. nhóm API và phiên bản của loại đối tượng này
kind: Deployment         # 2. loại đối tượng
metadata:                # 3. thông tin nhận dạng
  name: hello            #    tên, duy nhất trong namespace (cùng loại)
  namespace: default     #    namespace (không ghi thì là default)
  labels:                #    nhãn
    app: hello
spec:                    # 4. trạng thái mong muốn; nội dung khác nhau theo từng kind
  replicas: 3
```

`apiVersion` theo từng loại:

| kind | apiVersion |
| --- | --- |
| Pod, Service, ConfigMap, Secret, Namespace, PersistentVolumeClaim | `v1` (nhóm "core", không ghi tên nhóm) |
| Deployment, ReplicaSet, StatefulSet | `apps/v1` |

Không cần thuộc: `kubectl api-resources` liệt kê hết (bước 1).

### YAML tối thiểu cần biết

```yaml
khoa: gia-tri               # cặp khóa: giá trị
cha:                        # thụt lề bằng DẤU CÁCH (thường 2), KHÔNG dùng tab
  con: 1
danh-sach:                  # danh sách: mỗi phần tử bắt đầu bằng "- "
  - name: a
    image: x                # cùng phần tử với "name: a" vì cùng mức thụt lề
  - name: b
chuoi: "5003"               # số muốn là chuỗi thì đặt trong ngoặc kép
---                         # ngăn cách nhiều đối tượng trong một file
```

Sai thụt lề là lỗi số một của người mới.

### Nhãn (label) và bộ chọn (selector)

**Nhãn** là cặp `khóa: giá trị` gắn vào đối tượng, ví dụ `app: hello`, `tier: backend`. Bản thân nhãn không làm gì cả.

**Bộ chọn** là câu hỏi "những đối tượng nào có nhãn này?". Đây là cách các đối tượng **tìm thấy nhau** trong Kubernetes:

```text
Deployment "hello"                              Service "hello"
  selector: app=hello ──┐                ┌── selector: app=hello
                        ▼                ▼
             ┌─────────────────────────────────────┐
             │ Pod (app=hello)  Pod (app=hello)    │
             │ Pod (app=hello)  Pod (app=khac) ✗   │
             └─────────────────────────────────────┘
```

Deployment không giữ danh sách tên Pod. Service cũng không. Cả hai **hỏi theo nhãn** mỗi lần. Vì vậy **sai một chữ trong nhãn là đứt liên kết** (bài 14, 15 sẽ thử).

### Ra lệnh hay khai báo

| | Ra lệnh (imperative) | Khai báo (declarative) |
| --- | --- | --- |
| Ví dụ | `kubectl create deployment hello --image=hello:1.0` | `kubectl apply -f deployment.yaml` |
| Ưu | Nhanh, tiện để thử | File lưu trong git, review được, chạy lại y hệt |
| Dùng khi | Thử nghiệm, gỡ lỗi | **Mọi thứ thật** |

Khóa này dùng `kubectl apply -f` là chính. `apply` có thể chạy nhiều lần: lần đầu tạo, lần sau chỉ cập nhật phần khác.

### Cấu trúc lệnh `kubectl`

```text
kubectl  <động từ>  <loại>[/<tên>]  [-n namespace]  [cờ khác]
kubectl  get        pods                               -o wide
kubectl  describe   pod/hello
kubectl  logs       hello           -n default
kubectl  delete     -f              14-deployment.yaml
```

| Động từ | Làm gì |
| --- | --- |
| `get` | Liệt kê ngắn gọn |
| `describe` | Chi tiết, **có Events ở cuối**, công cụ gỡ lỗi số một |
| `apply -f` | Tạo hoặc cập nhật từ file |
| `delete` | Xóa |
| `logs` | Log của container |
| `exec` | Chạy lệnh trong container |
| `explain` | Tài liệu của từng trường YAML, ngay trong terminal |

| Cờ | Nghĩa |
| --- | --- |
| `-n ten` | Namespace. `-A` là mọi namespace |
| `-o wide` | Thêm cột (IP, node) |
| `-o yaml` | Toàn bộ đối tượng dạng YAML, **có cả `status`** |
| `-l app=hello` | Lọc theo nhãn (bộ chọn) |
| `-w` | Theo dõi liên tục (Ctrl+C để thoát) |

Tên ngắn: `po` = pods, `svc` = services, `deploy` = deployments, `ns` = namespaces, `cm` = configmaps.

## 3. Thực hành

### Bước 1: Có những loại đối tượng nào

```bash
kubectl api-resources | head -1
kubectl api-resources | grep -E '^(pods|services|deployments|configmaps|secrets|namespaces|nodes) '
```

```text
NAME                 SHORTNAMES   APIVERSION   NAMESPACED   KIND
configmaps           cm           v1           true         ConfigMap
namespaces           ns           v1           false        Namespace
nodes                no           v1           false        Node
pods                 po           v1           true         Pod
secrets                           v1           true         Secret
services             svc          v1           true         Service
deployments          deploy       apps/v1      true         Deployment
```

Cột `APIVERSION` cho bạn giá trị `apiVersion`. Cột `NAMESPACED` cho biết loại đó có thuộc về namespace không (Node và Namespace thì không).

### Bước 2: Tra cứu trường YAML bằng `kubectl explain`

```bash
kubectl explain deployment.spec.replicas
```

```text
GROUP:      apps
KIND:       Deployment
VERSION:    v1

FIELD: replicas <integer>

DESCRIPTION:
    Number of desired pods. This is a pointer to distinguish between explicit
    zero and not specified. Defaults to 1.
```

Thử thêm:

```bash
kubectl explain pod.spec.containers          # các trường của một container
kubectl explain service.spec.type
```

Đây là tài liệu tra cứu nhanh nhất, không cần mở trình duyệt, và đúng với phiên bản cụm bạn đang dùng.

### Bước 3: Để kubectl viết YAML khung cho bạn

```bash
kubectl create deployment thu-nhap --image=hello:1.0 --replicas=2 --dry-run=client -o yaml
```

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  labels:
    app: thu-nhap
  name: thu-nhap
spec:
  replicas: 2
  selector:
    matchLabels:
      app: thu-nhap
  strategy: {}
  template:
    metadata:
      labels:
        app: thu-nhap
    spec:
      containers:
      - image: hello:1.0
        name: hello
        resources: {}
status: {}
```

`--dry-run=client` nghĩa là **không gửi lên cụm**, chỉ in ra. Cách này giúp bạn có khung đúng cú pháp rồi sửa tiếp. Các dòng `{}` là trường để trống, xóa đi được. `status: {}` có mặt vì đối tượng chưa tồn tại, Kubernetes chưa điền gì.

Thấy cấu trúc nhãn chưa: `metadata.labels`, `spec.selector.matchLabels`, `spec.template.metadata.labels`. Bài 14 giải thích ba chỗ này.

### Bước 4: Xem `spec` và `status` của một đối tượng thật

```bash
kubectl get node hoc-worker -o yaml | grep -A6 '^status:'
kubectl get pod -n kube-system -l component=etcd -o wide
```

Lệnh thứ hai dùng **bộ chọn** `-l component=etcd` để tìm Pod etcd theo nhãn, không cần biết tên.

## 4. Hay nhầm

| Nhầm | Đúng |
| --- | --- |
| Dùng phím Tab để thụt lề YAML | YAML chỉ chấp nhận dấu cách |
| Ghi `apiVersion: v1` cho Deployment | Deployment là `apps/v1`. Tra bằng `kubectl api-resources` |
| Tự viết phần `status:` | `status` do Kubernetes viết. Bạn chỉ viết `spec` |
| `kubectl get pod hello` không thấy, kết luận Pod không tồn tại | Có thể nó ở namespace khác. Thử `-A` |
| Học thuộc mọi trường YAML | Dùng `kubectl explain` và `--dry-run=client -o yaml` |

## 5. Tự kiểm tra

1. Trong một Deployment đang chạy, `spec.replicas` là 3, `status.readyReplicas` là 2. Ai đang làm gì?
2. `apiVersion` của Service và của StatefulSet là gì? Tra thế nào nếu quên?
3. Service tìm các Pod của nó bằng cách nào?
4. Khác nhau giữa `kubectl create deployment ...` và `kubectl apply -f deployment.yaml`? Nên dùng cách nào cho dự án?
5. Lệnh nào cho bạn biết trường `spec.template.spec.containers.imagePullPolicy` nhận những giá trị nào?

<details>
<summary>Đáp án</summary>

1. Bạn muốn 3, mới có 2 sẵn sàng. Controller đang tạo thêm Pod, hoặc có một Pod chưa sẵn sàng (đang khởi động, hoặc lỗi).
2. Service là `v1`, StatefulSet là `apps/v1`. Tra bằng `kubectl api-resources`.
3. Bằng bộ chọn nhãn (`spec.selector`), mỗi lần đều hỏi lại "Pod nào có nhãn này?".
4. `create` là ra lệnh, chạy lần hai sẽ báo đã tồn tại. `apply -f` là khai báo, chạy bao nhiêu lần cũng được, file lưu được trong git. Dự án nên dùng `apply -f`.
5. `kubectl explain deployment.spec.template.spec.containers.imagePullPolicy`.

</details>

## 6. Đọc tài liệu chính thức

- [Objects In Kubernetes](https://kubernetes.io/docs/concepts/overview/working-with-objects/): đọc hết. Phần spec/status và các trường bắt buộc giờ sẽ rất quen.
- [Labels and Selectors](https://kubernetes.io/docs/concepts/overview/working-with-objects/labels/): đọc phần đầu và phần cú pháp bộ chọn.
- [The kubectl command-line tool](https://kubernetes.io/docs/concepts/overview/kubectl/): trang tổng quan về `kubectl`.
- [kubectl reference](https://kubernetes.io/docs/reference/kubectl/): tra cứu, không đọc từ đầu đến cuối.

**Tiếp theo:** [Bài 13: Pod](13-pod.md)
