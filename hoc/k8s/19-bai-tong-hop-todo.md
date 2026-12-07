# Bài 19: Bài tổng hợp: đưa Todo + Mongo của lab lên Kubernetes

> **Dựa trên tài liệu chính thức:** [Namespaces](https://kubernetes.io/docs/concepts/overview/working-with-objects/namespaces/), [StatefulSets](https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/), và mọi trang của bài 13 đến 18
> **Thời gian:** 60 phút. **Cần biết trước:** bài 10 đến bài 18.

## Mục tiêu

Sau bài này bạn:
- chuyển được một `compose.yaml` thật thành manifest Kubernetes;
- dùng namespace để gom và dọn một ứng dụng;
- chạy Mongo bằng StatefulSet, chứng minh dữ liệu còn sau khi Pod bị thay;
- quan sát Kubernetes tự xoay xở khi phụ thuộc chưa sẵn sàng.

## 1. Vấn đề

Bạn đã có từng mảnh: Pod, Deployment, Service, ConfigMap, Secret, PVC, probe. Giờ ghép chúng lại cho một ứng dụng thật: service `todo` và `mongo` trong [../../compose.yaml](../../compose.yaml) (bỏ WSO2 APIM, vì nó nặng và không phải trọng tâm).

## 2. Khái niệm

### Namespace

**Namespace chia một cụm thành nhiều không gian tên riêng.** Trong một namespace, tên đối tượng cùng loại phải duy nhất. Hai namespace khác nhau có thể cùng có Service tên `mongo`.

Dùng để:
- gom một ứng dụng hay một nhóm lại (`todo-lab`, `nrapp`);
- phân quyền, đặt hạn mức tài nguyên theo nhóm;
- **dọn sạch bằng một lệnh**: xóa namespace là xóa mọi thứ trong đó.

Không phải đối tượng nào cũng thuộc namespace: Node, PersistentVolume, StorageClass và chính Namespace thì thuộc cả cụm (cột `NAMESPACED` của `kubectl api-resources`, bài 12).

Gọi Service khác namespace phải có tên namespace: `todo.todo-lab` (bài 15).

### Bảng chuyển từ Compose sang Kubernetes

| `compose.yaml` | Kubernetes | File |
| --- | --- | --- |
| `name: wso2-lab` | Namespace `todo-lab` | `00-namespace.yaml` |
| service `mongo`, `image: mongo:8.2.12` | StatefulSet `mongo` | `10-mongo.yaml` |
| tên DNS `mongo` | Service `mongo` (headless) | `10-mongo.yaml` |
| `volumes: mongo-data:/data/db` | `volumeClaimTemplates` → PVC `data-mongo-0` | `10-mongo.yaml` |
| `healthcheck` của mongo | `readinessProbe` kiểu `exec` | `10-mongo.yaml` |
| service `todo`, `build:` | Image `todo:lab` build sẵn, nạp vào kind | (lệnh) |
| `environment:` (thường) | ConfigMap `todo-config` | `20-todo.yaml` |
| `environment:` (bí mật) | Secret `todo-secret` | `20-todo.yaml` |
| 1 container `todo` | Deployment `todo`, `replicas: 2` | `20-todo.yaml` |
| tên DNS `todo` | Service `todo` (ClusterIP) | `20-todo.yaml` |
| `depends_on: condition: service_healthy` | **Không có tương đương trực tiếp.** Dùng probe, và để Kubernetes khởi động lại cho đến khi ổn | `20-todo.yaml` |
| `ports: 127.0.0.1:5003:5003` | `kubectl port-forward` khi cần | (lệnh) |

### Headless Service

Service của Mongo có `clusterIP: None`, gọi là **headless**: không có ClusterIP, DNS trả **thẳng IP của Pod**. StatefulSet cần nó để mỗi Pod có tên DNS riêng ổn định: `mongo-0.mongo.todo-lab.svc.cluster.local`. Tên `mongo` vẫn dùng được như thường.

### Không có `depends_on`

Kubernetes cố ý **không** có thứ tự khởi động giữa các ứng dụng. Mỗi thành phần phải tự chịu được việc phụ thuộc chưa sẵn sàng. Cách làm:
- ứng dụng tự thử kết nối lại;
- probe để không nhận request khi chưa sẵn sàng;
- nếu khởi động hỏng hẳn thì Kubernetes khởi động lại, đến khi ổn.

NRApp thêm một **initContainer** chờ Mongo trước khi chạy Todo cho gọn gàng hơn. Bài này không dùng, để bạn thấy Kubernetes tự xoay xở thế nào.

## 3. Thực hành

### Bước 1: Đọc ba file

Đọc kỹ từng file trong [../lab/k8s/todo/](../lab/k8s/todo/). Chú thích trong file giải thích từng phần, đối chiếu với bảng ở trên.

- [00-namespace.yaml](../lab/k8s/todo/00-namespace.yaml)
- [10-mongo.yaml](../lab/k8s/todo/10-mongo.yaml): headless Service + StatefulSet
- [20-todo.yaml](../lab/k8s/todo/20-todo.yaml): ConfigMap + Secret + Deployment + Service

Trong `20-todo.yaml` có đủ ba probe:

| Probe | Đường | Vì sao |
| --- | --- | --- |
| startup | `/health/live`, tối đa 30 x 2 = 60 giây | Cho Nest thời gian khởi động |
| readiness | `/health/ready` | Chỉ nhận request khi đã nối được Mongo |
| liveness | `/health/live` | Chỉ kiểm tra tiến trình, không kiểm tra Mongo (bài 18) |

Không có `NODE_TLS_REJECT_UNAUTHORIZED` như trong `compose.yaml`, vì cụm này không có APIM.

### Bước 2: Chuẩn bị image

Image Todo do Compose build tên là `wso2-lab-todo:latest`. Đặt thêm một tag rõ ràng:

```bash
docker tag wso2-lab-todo:latest todo:lab
kind load docker-image todo:lab --name hoc
```

Vì sao không dùng thẳng `wso2-lab-todo:latest`? Tag `latest` làm `imagePullPolicy` mặc định thành `Always` (bài 13), node sẽ đi tìm trên Docker Hub và lỗi.

Còn Mongo thì không cần nạp: `mongo:8.2.12` có trên Docker Hub, node tự tải (khoảng 340 MB, lần đầu mất khoảng 1 phút).

> Nếu chưa có image `wso2-lab-todo`: `cd /mnt/data/webnrapp/wso2-lab && docker compose build todo`.

### Bước 3: Áp dụng cả thư mục

```bash
cd /mnt/data/webnrapp/wso2-lab/hoc/lab/k8s
kubectl apply -f todo/
```

```text
namespace/todo-lab created
service/mongo created
statefulset.apps/mongo created
configmap/todo-config created
secret/todo-secret created
deployment.apps/todo created
service/todo created
```

`apply -f thu-muc/` áp mọi file theo thứ tự tên. Vì thế file namespace đặt tên `00-...` để được tạo trước.

### Bước 4: Theo dõi cụm tự xoay xở

```bash
kubectl -n todo-lab get pods -w
```

Lần chạy đầu tiên trên máy này, sau khoảng 80 giây:

```text
NAME                    READY   STATUS    RESTARTS      AGE
mongo-0                 1/1     Running   0             81s
todo-74558dc745-55v55   1/1     Running   1 (20s ago)   81s
todo-74558dc745-vrmb8   1/1     Running   1 (20s ago)   81s
```

Cả hai Pod Todo **khởi động lại 1 lần**. Tìm hiểu vì sao, theo đúng cách gỡ lỗi:

```bash
kubectl -n todo-lab get events --sort-by=.lastTimestamp | grep -E 'Pulled|Unhealthy|Killing'
```

```text
Warning   Unhealthy   pod/todo-...-55v55   Startup probe failed: Get "http://10.244.1.12:5003/health/live": dial tcp ...: connect: connection refused
Normal    Killing     pod/todo-...-55v55   Container todo failed startup probe, will be restarted
Normal    Pulled      pod/mongo-0          Successfully pulled image "mongo:8.2.12" in 1m9.267s
```

```bash
kubectl -n todo-lab logs <tên-pod-todo> --previous | grep -i "database"
```

```text
Unable to connect to the database. Retrying (1)...
```

Ghép lại câu chuyện:
1. Mongo mất **69 giây** để tải image.
2. Nest chỉ mở cổng 5003 **sau khi** nối được Mongo. Mongo chưa có nên cổng chưa mở.
3. Startup probe hỏi 60 giây không được, kubelet khởi động lại container Todo.
4. Lần chạy thứ hai, Mongo đã sẵn sàng, Todo lên bình thường.

Không ai can thiệp. Đây là cách Kubernetes thay cho `depends_on`. Lần sau tạo lại (image Mongo đã có trên node), thường không còn lần khởi động lại nào.

### Bước 5: Kiểm tra từ bên trong

```bash
kubectl -n todo-lab get all,pvc
kubectl -n todo-lab exec deploy/todo -- wget -qO- http://localhost:5003/health/ready; echo
```

```text
{"status":"ok","service":"todo","dependencies":{"mongodb":"up"}}
```

### Bước 6: Gọi từ namespace khác

Pod `thu` (bài 15) ở namespace `default`:

```bash
kubectl exec thu -- wget -qO- http://todo.todo-lab:5003/health/ready; echo
kubectl exec thu -- wget -qO- -T 3 http://todo:5003/health/ready
```

```text
{"status":"ok","service":"todo","dependencies":{"mongodb":"up"}}
wget: bad address 'todo:5003'
```

Khác namespace thì tên ngắn không phân giải được, phải có `.todo-lab`.

Gọi thử một API thật:

```bash
kubectl exec thu -- wget -S -qO- http://todo.todo-lab:5003/api/todo/my-tasks 2>&1 | head -1
```

```text
  HTTP/1.1 401 Unauthorized
```

**401 là đúng.** Todo đang ở chế độ `AUTH_MODE=wso2`, chỉ tin JWT do WSO2 ký, mà cụm này không có WSO2. Ứng dụng chạy, kết nối Mongo tốt, và từ chối request không có danh tính đúng như thiết kế.

### Bước 7: Dữ liệu Mongo sống lâu hơn Pod

Ghi một bản ghi:

```bash
kubectl -n todo-lab exec mongo-0 -- mongosh --quiet nrapp --eval 'db.ghichu.insertOne({noi_dung: "còn đây không?"}).acknowledged'
```

```text
true
```

Xóa Pod Mongo:

```bash
kubectl -n todo-lab delete pod mongo-0
kubectl -n todo-lab wait --for=condition=Ready pod/mongo-0 --timeout=120s
kubectl -n todo-lab exec mongo-0 -- mongosh --quiet nrapp --eval 'db.ghichu.find({}, {_id: 0}).toArray()'
```

```text
[ { noi_dung: 'còn đây không?' } ]
```

Pod mới **vẫn tên `mongo-0`**, gắn lại **đúng PVC `data-mongo-0`**, dữ liệu còn nguyên (bài 17).

Trong lúc Mongo khởi động lại, thử ngay:

```bash
kubectl -n todo-lab exec deploy/todo -- wget -qO- http://localhost:5003/health/ready
```

Có thể thấy `503 Service Unavailable`: Todo đang nối lại Mongo, readiness thất bại, Todo tạm bị rút khỏi Service. Vài giây sau gọi lại là `ok`. **Không Pod Todo nào bị khởi động lại**, vì liveness không kiểm tra Mongo (bài 18).

### Bước 8: Bài tự làm

Làm không xem đáp án, mỗi bài kiểm tra lại bằng lệnh.

1. Đổi `LOG_LEVEL` trong `20-todo.yaml` thành `info`, áp dụng, rồi làm cho các Pod nhận giá trị mới.
2. Tăng Todo lên 3 bản bằng cách sửa file. Xem log cả 3 Pod cùng lúc: `kubectl -n todo-lab logs -l app=todo --prefix --tail=3`.
3. Mở Todo ra máy để gọi `curl http://localhost:5003/health/ready` mà không sửa file.
4. Đọc `../../../backend/k8s/apps/todo.yaml` của NRApp. Tìm: initContainer, ba probe, resources. So với `20-todo.yaml` khác ở đâu?

<details>
<summary>Gợi ý</summary>

1. Sửa file, `kubectl apply -f todo/`, rồi `kubectl -n todo-lab rollout restart deploy/todo` (biến môi trường chỉ đọc lúc khởi động, bài 16).
2. Sửa `replicas: 3`, `kubectl apply -f todo/`.
3. `kubectl -n todo-lab port-forward svc/todo 5003:5003`. Nếu lab WSO2 đang chạy thì cổng 5003 trên máy đã bị Todo của Compose dùng, đổi thành `15003:5003` và gọi `localhost:15003`.
4. Tự đọc. Chú ý initContainer chờ phụ thuộc thay vì để startup probe thất bại.

</details>

### Dọn dẹp

```bash
kubectl delete namespace todo-lab
```

Một lệnh xóa hết: Deployment, StatefulSet, Service, ConfigMap, Secret, **và PVC `data-mongo-0` cùng dữ liệu**.

## 4. Hay nhầm

| Nhầm | Đúng |
| --- | --- |
| Dùng `image: wso2-lab-todo` (tag `latest`) | Node đi tìm trên Docker Hub. Đặt tag cụ thể và `imagePullPolicy: IfNotPresent` |
| Thấy `RESTARTS 1` là hỏng | Đọc Events và `logs --previous` trước. Ở đây là bình thường khi phụ thuộc lên chậm |
| ConfigMap ở namespace `default`, Deployment ở `todo-lab` | Phải cùng namespace |
| Quên `-n todo-lab`, `kubectl get pods` không thấy gì | Thêm `-n todo-lab`, hoặc `-A` để xem mọi namespace |
| `kubectl delete namespace` để "khởi động lại" | Mất luôn dữ liệu trong PVC |

## 5. Tự kiểm tra

1. Vì sao Mongo dùng StatefulSet còn Todo dùng Deployment?
2. Kubernetes thay cho `depends_on` bằng gì? Nêu hai cách.
3. Todo gọi Mongo bằng `mongodb://mongo:27017`. Nếu Mongo nằm ở namespace `db` thì phải đổi thành gì?
4. Trong lúc Mongo khởi động lại, vì sao Todo trả 503 ở `/health/ready` nhưng không bị khởi động lại?
5. Bạn xóa namespace `todo-lab` rồi `kubectl apply -f todo/` lại. Bản ghi "còn đây không?" còn không?

<details>
<summary>Đáp án</summary>

1. Mongo giữ dữ liệu, cần tên ổn định và PVC riêng gắn lại đúng khi Pod bị thay. Todo không giữ dữ liệu, các bản thay thế được cho nhau.
2. Ứng dụng tự thử kết nối lại + probe (readiness để không nhận request, startup để chờ hoặc khởi động lại); hoặc initContainer chờ phụ thuộc.
3. `mongodb://mongo.db:27017` (hoặc `mongo.db.svc.cluster.local`).
4. `/health/ready` kiểm tra Mongo nên readiness thất bại, Todo bị rút khỏi Service. Liveness dùng `/health/live` không kiểm tra Mongo nên vẫn thành công, không bị khởi động lại.
5. Không. Xóa namespace là xóa PVC, mà `reclaimPolicy: Delete` nên dữ liệu bị xóa theo.

</details>

## 6. Đọc tài liệu chính thức

- [Namespaces](https://kubernetes.io/docs/concepts/overview/working-with-objects/namespaces/): đọc hết, ngắn.
- [StatefulSets](https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/): đọc lại, giờ bạn đã thấy `mongo-0` và `data-mongo-0` thật.

**Tiếp theo:** [Bài 20: Gỡ lỗi có phương pháp](20-go-loi.md)
