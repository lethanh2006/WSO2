# Bài 20: Gỡ lỗi có phương pháp

> **Dựa trên tài liệu chính thức:** [Debug Pods](https://kubernetes.io/docs/tasks/debug/debug-application/debug-pods/) (phần Tasks)
> **Thời gian:** 30 phút. **Cần biết trước:** cả khóa.

## Mục tiêu

Sau bài này bạn:
- có một trình tự cố định để tìm lỗi, thay vì đoán;
- nhận ra ngay các trạng thái lỗi hay gặp và biết xem ở đâu;
- tự tạo ra và tự chẩn đoán ba lỗi thật;
- dọn sạch mọi thứ của khóa học.

## 1. Trình tự gỡ lỗi

Luôn đi theo thứ tự này. Đa số lỗi lộ ra ở bước 2 hoặc 3.

```text
0. Đúng cụm, đúng namespace chưa?    kubectl config current-context ; -n <ns>
1. Trạng thái tổng quát              kubectl get pods -o wide
   → xem STATUS, READY, RESTARTS
2. Vì sao                             kubectl describe pod <pod>
   → kéo xuống EVENTS ở cuối
3. Ứng dụng nói gì                    kubectl logs <pod>
                                      kubectl logs <pod> --previous   (lần chạy trước khi chết)
4. Vào bên trong                      kubectl exec -it <pod> -- sh
5. Service không trả lời?             kubectl get endpointslices -l kubernetes.io/service-name=<svc>
   → rỗng: sai nhãn hoặc Pod chưa Ready
6. Toàn cụm                           kubectl get events -n <ns> --sort-by=.lastTimestamp
```

Với Docker/Compose cũng tương tự: `docker ps -a` → `docker logs` → `docker inspect` → `docker exec`.

## 2. Bảng tra triệu chứng

Thông báo trong bảng là thông báo thật đã gặp trong khóa này.

### Kubernetes

| Triệu chứng | Xem | Thông báo điển hình | Nguyên nhân hay gặp |
| --- | --- | --- | --- |
| `Pending` mãi | `describe` → Events | `0/3 nodes are available: 1 node(s) had untolerated taint(s), 2 Insufficient cpu` | `requests` quá lớn; thiếu PVC; không node nào hợp |
| `ErrImagePull`, `ImagePullBackOff` | `describe` → Events | `pull access denied, repository does not exist or may require authorization` | Sai tên/tag; với kind: chưa `kind load`; không ghi tag nên thành `latest` + `Always` |
| `CrashLoopBackOff`, `Error` | `logs --previous`; `describe` → Last State | `Last State: Terminated, Reason: Error, Exit Code: 1` | Ứng dụng khởi động rồi chết: thiếu biến môi trường, sai cấu hình, không nối được phụ thuộc |
| `OOMKilled`, mã 137 | `describe` → Last State | `Reason: OOMKilled, Exit Code: 137` | Vượt `limits.memory` |
| `Running` nhưng `0/1` READY | `describe` → Events | `Readiness probe failed: HTTP probe failed with statuscode: 503` | Readiness thất bại: phụ thuộc chưa sẵn sàng, sai đường/cổng probe |
| `RESTARTS` tăng dần | `describe` → Events, `logs --previous` | `Container ... failed liveness probe, will be restarted` | Liveness quá gắt hoặc ứng dụng treo |
| `RESTARTS` lúc mới triển khai | Events | `Startup probe failed: ... connection refused` | Ứng dụng chờ phụ thuộc lâu hơn thời gian startup probe cho phép |
| Gọi Service: `Connection refused` | EndpointSlice | `ENDPOINTS <unset>` | Bộ chọn nhãn không khớp Pod, hoặc không Pod nào Ready |
| Gọi Service: `bad address` | `kubectl get svc -A` | `wget: bad address 'todo:5003'` | Sai tên, hoặc khác namespace mà dùng tên ngắn |
| `kubectl`: `connection refused` | `docker ps`, `kubectl config current-context` | | Cụm đang tắt, hoặc sai context |
| `apply` báo lỗi nhãn | | `` `selector` does not match template `labels` `` | Nhãn trong `selector` và `template` không khớp |
| `apply` báo lỗi kiểu | | `cannot unmarshal number into Go struct field ConfigMap.data of type string` | Giá trị trong ConfigMap phải là chuỗi: `"5003"` |

`untolerated taint(s)` trong dòng `Pending`: node control plane có **taint** (dấu "không nhận Pod thường"), nên với cụm `hoc` chỉ có 2 node worker là chỗ đặt Pod.

### Docker và Compose

| Triệu chứng | Xem | Nguyên nhân hay gặp |
| --- | --- | --- |
| Container `Exited` ngay | `docker logs <tên>` | Thiếu biến môi trường, lỗi khởi động |
| `Exited (137)` | `docker inspect -f '{{.State.OOMKilled}}' <tên>` | Hết RAM (`mem_limit`), hoặc không xử lý `SIGTERM` nên bị giết khi dừng (bài 5) |
| `port is already allocated` | `ss -ltnp \| grep :<cổng>` | Cổng trên máy đã bị chiếm |
| Container không gọi được nhau | `docker network inspect <mạng>` | Dùng `localhost` thay vì tên service; khác mạng (bài 8) |
| Sửa code không có tác dụng | | Chưa build lại: `docker compose up -d --build` |
| Sửa `compose.yaml` không có tác dụng | | Dùng `restart` thay vì `up -d` |

## 3. Thực hành: ba Pod hỏng

Tạo ba Pod, mỗi cái hỏng một kiểu. **Đừng đọc đáp án trước.** Dùng trình tự ở mục 1 để tự tìm nguyên nhân.

```bash
kubectl config current-context        # phải là kind-hoc

# Pod 1
kubectl run qua-tham --image=hello:2.0 \
  --overrides='{"spec":{"containers":[{"name":"qua-tham","image":"hello:2.0","imagePullPolicy":"IfNotPresent","resources":{"requests":{"cpu":"50"}}}]}}'

# Pod 2
kubectl run chet-ngay --image=alpine -- sh -c 'echo "thieu bien MONGO_URL"; exit 1'

# Pod 3
kubectl run quen-tag --image=hello
```

Chờ 30 giây:

```bash
kubectl get pods qua-tham chet-ngay quen-tag
```

```text
NAME        READY   STATUS             RESTARTS      AGE
qua-tham    0/1     Pending            0             30s
chet-ngay   0/1     Error              2 (26s ago)   30s
quen-tag    0/1     ImagePullBackOff   0             30s
```

(`chet-ngay` sẽ chuyển qua lại giữa `Error` và `CrashLoopBackOff`.)

Với mỗi Pod, trả lời: **lệnh nào cho bạn biết nguyên nhân, và nguyên nhân là gì?**

<details>
<summary>Đáp án Pod 1: qua-tham</summary>

```bash
kubectl describe pod qua-tham | tail -3
```

```text
Warning  FailedScheduling  default-scheduler  0/3 nodes are available: 1 node(s) had untolerated taint(s), 2 Insufficient cpu. ...
```

Xin `requests.cpu: 50` (50 nhân). Không node nào có. Scheduler không đặt được, Pod `Pending` mãi. Không có log vì container chưa từng chạy.

</details>

<details>
<summary>Đáp án Pod 2: chet-ngay</summary>

```bash
kubectl logs chet-ngay
kubectl describe pod chet-ngay | grep -A3 'Last State'
```

```text
thieu bien MONGO_URL

    Last State:     Terminated
      Reason:       Error
      Exit Code:    1
```

Ứng dụng in lỗi rồi thoát mã 1. Kubelet khởi động lại liên tục, chờ lâu dần giữa các lần: đó là `CrashLoopBackOff`. Log cho biết nguyên nhân. Khi Pod đang ở giữa hai lần chạy, dùng `kubectl logs --previous` để xem log của lần chết gần nhất.

</details>

<details>
<summary>Đáp án Pod 3: quen-tag</summary>

```bash
kubectl describe pod quen-tag | tail -3
kubectl get pod quen-tag -o jsonpath='{.spec.containers[0].image} pullPolicy={.spec.containers[0].imagePullPolicy}{"\n"}'
```

```text
hello pullPolicy=Always
```

Không ghi tag nên thành `hello:latest`, và `imagePullPolicy` mặc định thành `Always`. Node đi tìm `docker.io/library/hello:latest` trên Docker Hub, không có, lỗi `pull access denied`. Sửa: ghi tag (`hello:2.0`) và `imagePullPolicy: IfNotPresent`, như mọi file trong khóa.

</details>

```bash
kubectl delete pod qua-tham chet-ngay quen-tag
```

## 4. Lệnh nguy hiểm

Đọc kỹ trước khi gõ. Luôn kiểm tra context trước lệnh `delete` hay `apply`: máy này còn cụm `nrapp`.

| Lệnh | Mất gì |
| --- | --- |
| `docker compose down -v` | Volume, tức là database |
| `docker volume rm`, `docker volume prune` | Dữ liệu |
| `docker system prune -a --volumes` | Image, container đã dừng, mạng, volume không dùng, **của mọi dự án trên máy** |
| `kubectl delete namespace <ns>` | Mọi thứ trong namespace, kể cả PVC và dữ liệu |
| `kubectl delete pvc <tên>` | Dữ liệu (với `reclaimPolicy: Delete`) |
| `kind delete cluster --name <tên>` | Toàn bộ cụm và dữ liệu trong đó |

## 5. Dọn dẹp toàn khóa

```bash
# Kiểm tra trước khi xóa
kubectl config current-context        # kind-hoc
kind get clusters                     # hoc, nrapp, ... chỉ xóa "hoc"

# Xóa cụm học tập (mọi Pod, Service, PVC trong đó)
kind delete cluster --name hoc

# Xóa image tạo ra trong khóa
docker image rm hello:1.0 hello:2.0 todo:lab hello-world

# kind xóa context kind-hoc. Chọn lại context khi cần dùng cụm khác:
kubectl config get-contexts
kubectl config use-context kind-nrapp
```

`todo:lab` chỉ là một tag thêm cho `wso2-lab-todo:latest`, xóa nó không ảnh hưởng image của lab.

## 6. Tự kiểm tra cuối khóa

Trả lời được hết là bạn đã nắm vững nền tảng.

1. Container khác máy ảo ở điểm cốt lõi nào?
2. Vì sao Dockerfile của Todo chép `package.json` trước mã nguồn?
3. Vì sao Todo trong Compose gọi `mongo:27017` mà không phải `localhost:27017`?
4. Giải thích bằng một câu: trạng thái mong muốn và vòng lặp điều khiển.
5. Deployment, ReplicaSet, Pod: ai tạo ai, ai lo việc gì?
6. Service tìm Pod bằng cách nào? Lỗi hay gặp nhất là gì?
7. Readiness và liveness thất bại thì khác nhau thế nào?
8. Vì sao database dùng StatefulSet?
9. Pod `CrashLoopBackOff`: ba lệnh đầu tiên bạn gõ?

<details>
<summary>Đáp án</summary>

1. Container dùng chung kernel của máy, chỉ là tiến trình được cách ly. Máy ảo chạy kernel riêng.
2. Để lớp `npm ci` dùng được cache khi chỉ sửa mã nguồn.
3. `localhost` là chính container Todo. `mongo` là tên service, được DNS của Docker đổi thành IP container Mongo.
4. Bạn khai báo điều muốn có; các controller liên tục so sánh với thực tế và hành động để kéo thực tế về đó.
5. Deployment tạo ReplicaSet (lo cập nhật phiên bản), ReplicaSet tạo Pod (lo giữ đủ số).
6. Bằng bộ chọn nhãn. Lỗi hay gặp: nhãn không khớp, Service không có Pod nào (EndpointSlice rỗng).
7. Readiness: rút khỏi Service, không khởi động lại. Liveness: khởi động lại container.
8. Cần tên Pod ổn định và PVC riêng gắn lại đúng khi Pod bị thay.
9. `kubectl describe pod <pod>` (Events, Last State), `kubectl logs <pod> --previous`, `kubectl logs <pod>`.

</details>

## 7. Đọc tài liệu chính thức

- [Debug Pods](https://kubernetes.io/docs/tasks/debug/debug-application/debug-pods/): đọc hết. Đây là trang thuộc phần **Tasks** (làm việc X thế nào), khác với phần Concepts bạn đọc suốt khóa.

## Học tiếp

Khóa này phủ nền tảng. Các chủ đề tiếp theo, đều nằm trong phần Concepts của https://kubernetes.io/docs/concepts/:
- **Ingress / Gateway API**: mở nhiều service HTTP ra ngoài qua một cổng, theo tên miền và đường dẫn (phần Services, Load Balancing, and Networking).
- **HorizontalPodAutoscaler**: tự tăng giảm số Pod theo tải (phần Workloads). NRApp dùng cho `gateway`.
- **Job, CronJob**: việc chạy một lần, việc chạy định kỳ (phần Workloads).
- **Kustomize, Helm**: quản lý nhiều file YAML, nhiều môi trường. NRApp dùng Kustomize (`kubectl apply -k`).
- **RBAC, NetworkPolicy**: phân quyền và giới hạn ai được gọi ai (phần Security, Services).

Sau đó đọc manifest thật của NRApp ở `../../../backend/k8s/` và `../../../backend/docs/KUBERNETES.md`. Bảng tra cứu nhanh các lệnh: [../../HOC-DOCKER-K8S.md](../../HOC-DOCKER-K8S.md).
