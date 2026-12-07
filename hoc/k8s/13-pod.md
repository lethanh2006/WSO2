# Bài 13: Pod

> **Dựa trên tài liệu chính thức:** [Pods](https://kubernetes.io/docs/concepts/workloads/pods/), [Learn Kubernetes Basics, module 3: Explore your app](https://kubernetes.io/docs/tutorials/kubernetes-basics/explore/)
> **Thời gian:** 30 phút. **Cần biết trước:** [Bài 12](12-doi-tuong-va-kubectl.md), image `hello:1.0` và `hello:2.0` từ [Bài 5](../docker/05-viet-dockerfile.md).

## Mục tiêu

Sau bài này bạn:
- hiểu Pod là gì và vì sao nó là đơn vị nhỏ nhất, không phải container;
- đưa image tự build vào cụm kind;
- tạo Pod, xem nó qua các trạng thái, đọc Events, log, vào bên trong;
- thấy vì sao **gần như không bao giờ tạo Pod trực tiếp**.

## 1. Vấn đề

Kubernetes chạy container. Nhưng nó không quản lý từng container đơn lẻ, mà quản lý **Pod**. Vì sao lại thêm một lớp?

## 2. Khái niệm

### Pod

**Pod là đơn vị nhỏ nhất Kubernetes triển khai.** Một Pod gồm **một hoặc vài container** luôn đi cùng nhau:
- chạy trên **cùng một node**;
- dùng **chung mạng**: chung một IP, gọi nhau qua `localhost`;
- có thể dùng chung volume.

```text
┌──────────── Pod (IP 10.244.2.2) ─────────────┐
│  ┌───────────────┐      ┌─────────────────┐  │
│  │ container app │ ◀──▶ │ container phụ   │  │   cùng localhost
│  │ :3000         │      │ (tùy chọn)      │  │   cùng IP
│  └───────────────┘      └─────────────────┘  │
└──────────────────────────────────────────────┘
```

Phần lớn Pod chỉ có **một container**. Pod nhiều container dùng khi có container "phụ" sát cánh với ứng dụng chính (ví dụ đẩy log đi). Ngoài ra Pod có thể có **initContainer**: chạy xong rồi container chính mới chạy (NRApp dùng để chờ database).

So với Docker: một Pod một container gần giống một container Docker, nhưng có thêm "vỏ" để Kubernetes quản lý.

### Pod là thứ dùng xong bỏ

Tài liệu chính thức nhấn mạnh: Pod **tương đối ngắn ngủi** và dùng xong bỏ. Pod tồn tại trên node cho đến khi chạy xong, bị xóa, bị đuổi khỏi node (thiếu tài nguyên), hoặc node hỏng. **Pod chết thì không tự sống lại.** Thứ xuất hiện sau đó là một Pod **mới**, tên mới, IP mới.

Vì vậy tài liệu khuyên: **hiếm khi tạo Pod trực tiếp**, kể cả khi chỉ cần một bản. Hãy dùng **Deployment** (bài 14) hoặc Job: chúng tạo và thay Pod cho bạn. Bài này tạo Pod trực tiếp chỉ để hiểu nó.

### Các pha (phase) của Pod

| Pha | Nghĩa |
| --- | --- |
| `Pending` | Đã được chấp nhận nhưng chưa chạy: chờ chọn node, chờ tải image... |
| `Running` | Đã lên node, ít nhất một container đang chạy |
| `Succeeded` | Mọi container đã chạy xong thành công (cho việc chạy một lần) |
| `Failed` | Mọi container đã dừng, ít nhất một cái lỗi |
| `Unknown` | Không liên lạc được với node |

Cột `STATUS` của `kubectl get pods` chi tiết hơn pha, ví dụ `ContainerCreating`, `CrashLoopBackOff`, `ImagePullBackOff` (bài 20).

### Image lấy từ đâu

Kubelet bảo containerd lấy image theo `imagePullPolicy`:

| Giá trị | Nghĩa |
| --- | --- |
| `IfNotPresent` | Node có sẵn thì dùng, chưa có thì tải từ registry |
| `Always` | Luôn hỏi registry. **Mặc định khi tag là `latest` hoặc không ghi tag** |
| `Never` | Không bao giờ tải, chỉ dùng image có sẵn trên node |

`hello:1.0` không có trên Docker Hub. Phải **nạp thẳng vào các node** bằng `kind load docker-image`, và dùng `IfNotPresent` để node không đi tải.

## 3. Thực hành

### Bước 1: Nạp image vào cụm

```bash
kubectl config current-context        # phải là kind-hoc
kind load docker-image hello:1.0 hello:2.0 --name hoc
```

```text
Image: "hello:1.0" with ID "sha256:..." not yet present on node "hoc-worker", loading...
Image: "hello:1.0" with ID "sha256:..." not yet present on node "hoc-control-plane", loading...
Image: "hello:1.0" with ID "sha256:..." not yet present on node "hoc-worker2", loading...
...
```

Kiểm tra image đã vào containerd của node:

```bash
docker exec hoc-worker crictl images | grep hello
```

```text
docker.io/library/hello     1.0     78f046a93c35e     61.4MB
docker.io/library/hello     2.0     ...
```

`crictl` là công cụ dòng lệnh cho containerd, giống `docker` nhưng cho node Kubernetes.

> Nếu chưa có hai image này (bỏ qua bài 5), build lại:
> `cd /mnt/data/webnrapp/wso2-lab/hoc/lab/hello && docker build -t hello:1.0 . && docker build --build-arg APP_VERSION=2.0 -t hello:2.0 .`

### Bước 2: Đọc file Pod

[../lab/k8s/13-pod.yaml](../lab/k8s/13-pod.yaml):

```yaml
apiVersion: v1          # nhóm API và phiên bản; Pod thuộc nhóm "core" nên chỉ ghi v1
kind: Pod               # loại đối tượng
metadata:
  name: hello           # tên, duy nhất trong namespace
  labels:               # nhãn: cặp khóa=giá trị để chọn/nhóm đối tượng
    app: hello
spec:                   # TRẠNG THÁI MONG MUỐN: bạn muốn Pod này trông như thế nào
  containers:
    - name: hello
      image: hello:1.0
      imagePullPolicy: IfNotPresent   # image đã nạp sẵn vào node, đừng tải từ Docker Hub
      ports:
        - containerPort: 3000
      env:
        - name: GREETING
          value: "Chào Kubernetes"
```

So với Docker: `image` giống tên image của `docker run`, `env` giống `-e`. `containerPort` chỉ là thông tin (như `EXPOSE`), **không mở cổng ra máy**.

### Bước 3: Tạo Pod

```bash
cd /mnt/data/webnrapp/wso2-lab/hoc/lab/k8s
kubectl apply -f 13-pod.yaml
kubectl get pods -o wide
```

```text
NAME    READY   STATUS    RESTARTS   AGE   IP           NODE
hello   1/1     Running   0          5s    10.244.2.2   hoc-worker2
```

| Cột | Nghĩa |
| --- | --- |
| `READY 1/1` | 1 trên 1 container sẵn sàng |
| `STATUS` | Trạng thái |
| `RESTARTS` | Số lần container bị khởi động lại. Tăng dần là có chuyện |
| `IP` | IP của Pod, trong mạng Pod của cụm (`10.244.x.x`) |
| `NODE` | Scheduler đã đặt Pod lên node nào |

Gõ nhanh có thể thấy `ContainerCreating` trước khi thành `Running`.

### Bước 4: Đọc Events, xem từng thành phần làm việc

```bash
kubectl describe pod hello
```

Phần cuối:

```text
Events:
  Type    Reason     From               Message
  ----    ------     ----               -------
  Normal  Scheduled  default-scheduler  Successfully assigned default/hello to hoc-worker2
  Normal  Pulled     kubelet            Container image "hello:1.0" already present on machine ...
  Normal  Created    kubelet            Container created
  Normal  Started    kubelet            Container started
```

Đúng chuỗi ở bài 11: **scheduler** chọn node `hoc-worker2`, rồi **kubelet** trên node đó thấy image có sẵn, tạo và chạy container.

**Events là chỗ đầu tiên phải xem khi Pod có vấn đề.**

### Bước 5: Log và vào bên trong

```bash
kubectl logs hello
kubectl exec hello -- sh -c 'hostname; wget -qO- localhost:3000'
```

```text
Đang nghe cổng 3000
hello
Chào Kubernetes từ hello (phiên bản 1.0)
```

- Dấu `--` ngăn cách phần của `kubectl` và lệnh chạy trong container.
- `hostname` của Pod là **tên Pod**.
- Muốn mở shell: `kubectl exec -it hello -- sh`.

### Bước 6: Xem `status` do Kubernetes viết

```bash
kubectl get pod hello -o yaml
```

Kéo xuống phần `status:` sẽ thấy `phase: Running`, `podIP`, `hostIP`, `conditions`, `containerStatuses`... Bạn không viết dòng nào trong đó. Lấy nhanh một trường:

```bash
kubectl get pod hello -o jsonpath='{.status.phase} {.status.podIP}{"\n"}'
```

```text
Running 10.244.2.2
```

### Bước 7: Xóa Pod. Không ai tạo lại

```bash
kubectl delete pod hello
kubectl get pods
```

```text
pod "hello" deleted from default namespace
No resources found in default namespace.
```

Mất hẳn. Không controller nào quản lý Pod này nên không ai tạo lại. Nếu đây là Todo thật thì nó đã chết cho đến khi có người tạo lại bằng tay. **Đó là lý do cần Deployment.**

## 4. Hay nhầm

| Nhầm | Đúng |
| --- | --- |
| Pod = container | Pod là vỏ bọc một hoặc vài container chung mạng |
| Pod chết thì được "khởi động lại" | Container trong Pod có thể được kubelet khởi động lại (`RESTARTS` tăng). Nhưng Pod bị xóa thì **không** có lại. Deployment tạo Pod **mới** |
| Ghi IP Pod vào cấu hình để gọi | IP đổi khi có Pod mới. Dùng Service (bài 15) |
| `image: hello` (không tag) với image tự build | Không tag nghĩa là `latest`, `imagePullPolicy` thành `Always`, node đi tải từ Docker Hub và lỗi `ErrImagePull` |
| `containerPort` mở cổng ra máy | Chỉ là thông tin. Ra ngoài cần Service hoặc `port-forward` |

## 5. Tự kiểm tra

1. Hai container trong cùng một Pod gọi nhau bằng địa chỉ nào?
2. Pod `hello` đang `Pending` rất lâu. Bạn xem ở đâu đầu tiên?
3. Vì sao phải `kind load docker-image` cho `hello:1.0` mà không phải cho `alpine`?
4. Bạn xóa một Pod tạo trực tiếp bằng `kubectl apply -f 13-pod.yaml`. Nó có tự xuất hiện lại không?

<details>
<summary>Đáp án</summary>

1. `localhost`, vì chung mạng (chung IP).
2. `kubectl describe pod hello`, phần Events. Thường thấy lý do: không đủ tài nguyên, đang tải image...
3. `hello:1.0` chỉ có trong Docker trên máy bạn, không có trên registry nào. `alpine` có trên Docker Hub nên node tự tải được.
4. Không. Không có controller nào quản lý nó. Chạy lại `kubectl apply -f 13-pod.yaml` thì mới có Pod mới.

</details>

## 6. Đọc tài liệu chính thức

- [Pods](https://kubernetes.io/docs/concepts/workloads/pods/): đọc phần đầu, phần "Using Pods" và đoạn nói Pod là dùng xong bỏ. Phần Pod nhiều container đọc lướt.
- [Learn Kubernetes Basics, module 3](https://kubernetes.io/docs/tutorials/kubernetes-basics/explore/): bài "Viewing Pods and Nodes", luyện lại `get`, `describe`, `logs`, `exec`.

**Tiếp theo:** [Bài 14: Deployment](14-deployment.md)
