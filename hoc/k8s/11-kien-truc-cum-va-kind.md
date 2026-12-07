# Bài 11: Kiến trúc cụm và dựng cụm bằng kind

> **Dựa trên tài liệu chính thức:** [Kubernetes Components](https://kubernetes.io/docs/concepts/overview/components/), [Learn Kubernetes Basics, module 1: Create a cluster](https://kubernetes.io/docs/tutorials/kubernetes-basics/create-cluster/), [Getting started](https://kubernetes.io/docs/setup/)
> **Thời gian:** 30 phút. **Cần biết trước:** [Bài 10](10-vi-sao-can-kubernetes.md).

## Mục tiêu

Sau bài này bạn:
- vẽ lại được kiến trúc một cụm Kubernetes và nói được mỗi thành phần làm gì;
- dựng được cụm học tập 3 node bằng kind;
- **tận mắt thấy** các thành phần đó đang chạy trong cụm;
- biết `kubectl` đang nói chuyện với cụm nào.

## 1. Vấn đề

Bài 10 nói "controller liên tục kéo thực tế về mong muốn". Vậy controller chạy ở đâu? Mong muốn được lưu ở đâu? Ai quyết định container chạy trên máy nào? Ai thực sự chạy container?

## 2. Khái niệm

### Cụm (cluster) gồm hai phần

```text
┌──────────────────────── CONTROL PLANE (bộ não) ────────────────────────┐
│                                                                        │
│   kubectl ──▶ ┌────────────────┐ ◀──▶ ┌──────┐                         │
│   (bạn)       │ kube-apiserver │      │ etcd │ lưu mọi trạng thái      │
│               └───────┬────────┘      └──────┘                         │
│                 ▲     │     ▲                                          │
│   ┌─────────────┴──┐  │  ┌──┴──────────────────────┐                   │
│   │ kube-scheduler │  │  │ kube-controller-manager │                   │
│   │ chọn node      │  │  │ chạy các controller     │                   │
│   └────────────────┘  │  └─────────────────────────┘                   │
└───────────────────────┼────────────────────────────────────────────────┘
                        │ (mọi thành phần đều nói chuyện qua apiserver)
        ┌───────────────┴───────────────┐
┌───────▼────── NODE (máy chạy) ─┐ ┌────▼───────── NODE ────────────┐
│ kubelet     nhận việc, chạy Pod│ │ kubelet                        │
│ kube-proxy  luật mạng Service  │ │ kube-proxy                     │
│ containerd  chạy container     │ │ containerd                     │
│   [Pod] [Pod] [Pod]            │ │   [Pod] [Pod]                  │
└────────────────────────────────┘ └────────────────────────────────┘
```

**Control plane** (theo trang Kubernetes Components):

| Thành phần | Việc |
| --- | --- |
| `kube-apiserver` | Cửa duy nhất vào cụm. Mở Kubernetes API qua HTTP. `kubectl` và **mọi thành phần khác** đều nói chuyện qua nó |
| `etcd` | Kho key-value lưu **toàn bộ dữ liệu** của cụm: mọi trạng thái mong muốn và hiện tại |
| `kube-scheduler` | Thấy Pod mới chưa có node thì **chọn node** phù hợp cho nó |
| `kube-controller-manager` | Chạy các **controller** (bài 10): Deployment controller, ReplicaSet controller, Node controller... |
| `cloud-controller-manager` | Tùy chọn, chỉ có khi chạy trên cloud (AWS, GCP...). kind không có |

**Mỗi node:**

| Thành phần | Việc |
| --- | --- |
| `kubelet` | "Người quản lý" trên mỗi node. Nhận danh sách Pod được giao, bảo container runtime chạy, kiểm tra sức khỏe, báo cáo lại |
| `kube-proxy` | Cài luật mạng trên node để Service hoạt động (bài 15) |
| Container runtime | Thực sự chạy container. Thường là `containerd`, **không phải Docker** |

### Một lệnh đi qua cụm thế nào

Khi bạn `kubectl apply` một Deployment muốn 3 Pod (bài 14):

1. `kubectl` gửi YAML tới **apiserver**. Apiserver kiểm tra rồi lưu vào **etcd**. Xong, `kubectl` trả về ngay.
2. **Deployment controller** thấy Deployment mới, tạo một ReplicaSet.
3. **ReplicaSet controller** thấy "muốn 3, có 0", tạo 3 Pod (lúc này chưa có node).
4. **Scheduler** thấy 3 Pod chưa có node, chọn node cho từng Pod.
5. **kubelet** trên mỗi node được chọn thấy Pod được giao cho mình, bảo **containerd** tải image và chạy container.
6. kubelet báo trạng thái về apiserver. `kubectl get pods` thấy `Running`.

Không thành phần nào ra lệnh trực tiếp cho thành phần khác. Tất cả **đọc và ghi trạng thái qua apiserver**, mỗi bên lo phần việc của mình.

### kind: Kubernetes trong Docker

Bài hướng dẫn chính thức (module 1) dùng **minikube**. Khóa này dùng **kind** (Kubernetes IN Docker), cũng là một công cụ được tài liệu chính thức nhắc tới cho môi trường học, vì máy đã cài sẵn và NRApp cũng dùng kind.

Với kind, **mỗi node là một container Docker**. Bên trong container node có đủ kubelet, containerd, và (với node control plane) apiserver, etcd...

```text
Máy bạn
└── Docker
    ├── container hoc-control-plane  ← node control plane
    │     └── containerd → [apiserver] [etcd] [scheduler] [controller-manager] ...
    ├── container hoc-worker         ← node worker
    │     └── containerd → [Pod của bạn] ...
    └── container hoc-worker2        ← node worker
          └── containerd → [Pod của bạn] ...
```

Hệ quả quan trọng: node dùng **containerd riêng của nó**, nên **image build bằng Docker trên máy bạn không tự có trong cụm**. Bài 13 sẽ nạp image vào cụm.

### kubeconfig và context

`kubectl` đọc file `~/.kube/config` để biết cụm ở đâu và đăng nhập thế nào. File có thể chứa nhiều cụm; mỗi cụm là một **context**. Máy này đã có các context `kind-nrapp`, `kind-nginx-local`... **Trước khi gõ lệnh thay đổi gì, luôn biết mình đang ở context nào.**

## 3. Thực hành

### Bước 1: Đọc file cấu hình cụm

[../lab/k8s/kind-hoc.yaml](../lab/k8s/kind-hoc.yaml):

```yaml
kind: Cluster
apiVersion: kind.x-k8s.io/v1alpha4
name: hoc
nodes:
  - role: control-plane
    # Mở cổng 30080 của node ra máy bạn, để thử Service kiểu NodePort ở bài 15
    extraPortMappings:
      - containerPort: 30080
        hostPort: 30080
        listenAddress: "127.0.0.1"
  - role: worker
  - role: worker
```

Một node control plane, hai node worker. Hai worker để thấy Pod được rải trên nhiều "máy".

### Bước 2: Tạo cụm

```bash
cd /mnt/data/webnrapp/wso2-lab/hoc/lab/k8s
kind create cluster --config kind-hoc.yaml
```

```text
 ✓ Installing CNI 🔌
 ✓ Installing StorageClass 💾
 ✓ Joining worker nodes 🚜
Set kubectl context to "kind-hoc"
```

Mất khoảng 25 giây. Dòng cuối quan trọng: **kind tự chuyển `kubectl` sang context `kind-hoc`**.

### Bước 3: Kiểm tra context

```bash
kubectl config get-contexts
```

```text
CURRENT   NAME               CLUSTER            AUTHINFO
*         kind-hoc           kind-hoc           kind-hoc
          kind-nginx-local   kind-nginx-local   kind-nginx-local
          kind-nrapp         kind-nrapp         kind-nrapp
```

Dấu `*` là context đang dùng. Mọi lệnh `kubectl` từ giờ đi vào cụm `hoc`.

### Bước 4: Node là container Docker

```bash
docker ps --filter label=io.x-k8s.kind.cluster=hoc --format '{{.Names}}\t{{.Image}}\t{{.Ports}}'
```

```text
hoc-worker          kindest/node:v1.37.0
hoc-control-plane   kindest/node:v1.37.0   127.0.0.1:30080->30080/tcp, 127.0.0.1:32977->6443/tcp
hoc-worker2         kindest/node:v1.37.0
```

`127.0.0.1:32977->6443` chính là **apiserver** (cổng 6443) được mở ra máy để `kubectl` gọi vào.

```bash
kubectl cluster-info
```

```text
Kubernetes control plane is running at https://127.0.0.1:32977
CoreDNS is running at https://127.0.0.1:32977/api/v1/namespaces/kube-system/services/kube-dns:dns/proxy
```

### Bước 5: Các node trong cụm

```bash
kubectl get nodes -o wide
```

```text
NAME                STATUS   ROLES           VERSION   INTERNAL-IP   OS-IMAGE
hoc-control-plane   Ready    control-plane   v1.37.0   172.26.0.3    Debian GNU/Linux 13 (trixie)
hoc-worker          Ready    <none>          v1.37.0   172.26.0.4    Debian GNU/Linux 13 (trixie)
hoc-worker2         Ready    <none>          v1.37.0   172.26.0.2    Debian GNU/Linux 13 (trixie)
```

Ngay sau khi tạo, node có thể là `NotReady` vài giây, vì mạng giữa các Pod (CNI) chưa xong. Chờ chút rồi gõ lại.

### Bước 6: Tận mắt thấy các thành phần của control plane

Các thành phần ở phần 2 không phải khái niệm trừu tượng. Chúng chạy như những Pod trong namespace `kube-system`:

```bash
kubectl get pods -n kube-system -o wide
```

Rút gọn:

| Pod | Thành phần | Chạy trên |
| --- | --- | --- |
| `kube-apiserver-hoc-control-plane` | apiserver | control plane |
| `etcd-hoc-control-plane` | etcd | control plane |
| `kube-scheduler-hoc-control-plane` | scheduler | control plane |
| `kube-controller-manager-hoc-control-plane` | controller-manager | control plane |
| `kube-proxy-xxxxx` (3 cái) | kube-proxy | **mỗi node một cái** |
| `kindnet-xxxxx` (3 cái) | CNI: mạng giữa các Pod (của kind) | mỗi node một cái |
| `coredns-xxxxx` (2 cái) | DNS trong cụm (bài 15) | |

kubelet và containerd **không** có trong danh sách: chúng là chương trình chạy thẳng trên node, không phải Pod. Kiểm tra:

```bash
docker exec hoc-worker ps -e | grep -E 'kubelet|containerd$'
```

### Bước 7: Namespace có sẵn

```bash
kubectl get namespaces
```

```text
NAME                 STATUS   AGE
default              Active   17s
kube-node-lease      Active   17s
kube-public          Active   17s
kube-system          Active   17s
local-path-storage   Active   13s
```

`default` là nơi đối tượng của bạn vào nếu không ghi namespace. `kube-system` là của các thành phần hệ thống. Bài 19 nói kỹ về namespace.

### Tạm dừng cụm cho đỡ tốn RAM

kind không có lệnh "stop" chính thức. Cách hay dùng là dừng các container node:

```bash
docker stop hoc-control-plane hoc-worker hoc-worker2     # tạm dừng
docker start hoc-control-plane hoc-worker hoc-worker2    # bật lại, chờ 30-60 giây
```

Nếu sau khi bật lại cụm có lỗi lạ, xóa và tạo lại: `kind delete cluster --name hoc` rồi làm lại bước 2. Cụm học tập nên coi là dùng xong bỏ.

## 4. Hay nhầm

| Nhầm | Đúng |
| --- | --- |
| Node chạy Docker bên trong | Node chạy `containerd`. Image trong Docker của máy bạn không tự có trong cụm |
| `kubectl` nói chuyện trực tiếp với node | `kubectl` chỉ nói chuyện với **apiserver** |
| Controller ra lệnh cho kubelet | Không ai ra lệnh trực tiếp. Mọi bên đọc/ghi trạng thái qua apiserver |
| Gõ lệnh mà không xem context | Có thể đang ở cụm `nrapp`. Luôn `kubectl config current-context` trước lệnh thay đổi |

## 5. Tự kiểm tra

1. Thành phần nào lưu "tôi muốn 3 bản Todo"?
2. Pod mới tạo, đang `Pending` vì chưa có node. Thành phần nào sẽ chọn node cho nó?
3. Thành phần nào thực sự khởi động container trên node?
4. Vì sao `kube-proxy` có 3 Pod mà `kube-scheduler` chỉ có 1?
5. Bạn build image `hello:1.0` bằng Docker. Cụm kind có thấy nó không? Vì sao?

<details>
<summary>Đáp án</summary>

1. `etcd`, thông qua `kube-apiserver`.
2. `kube-scheduler`.
3. `kubelet` trên node đó, nhờ container runtime (`containerd`).
4. `kube-proxy` phải cài luật mạng trên **từng** node, nên mỗi node một cái. `kube-scheduler` là bộ não chung, chỉ cần chạy ở control plane.
5. Không. Node của kind dùng containerd riêng, có kho image riêng. Phải nạp vào (bài 13).

</details>

## 6. Đọc tài liệu chính thức

- [Kubernetes Components](https://kubernetes.io/docs/concepts/overview/components/): đọc hết. Giờ bạn đã thấy tận mắt từng thành phần.
- [Learn Kubernetes Basics, module 1](https://kubernetes.io/docs/tutorials/kubernetes-basics/create-cluster/): đọc phần giải thích cụm. Phần cài minikube có thể bỏ qua vì đã dùng kind.
- [Getting started](https://kubernetes.io/docs/setup/): xem phần môi trường học (learning environment) để biết các lựa chọn khác ngoài kind.

**Tiếp theo:** [Bài 12: Đối tượng Kubernetes và kubectl](12-doi-tuong-va-kubectl.md)
