# Bài 14: Deployment: tự phục hồi, co giãn, cập nhật, quay lại

> **Dựa trên tài liệu chính thức:** [Deployments](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/), [ReplicaSet](https://kubernetes.io/docs/concepts/workloads/controllers/replicaset/), Learn Kubernetes Basics: [module 2: Deploy an app](https://kubernetes.io/docs/tutorials/kubernetes-basics/deploy-app/), [module 5: Scale](https://kubernetes.io/docs/tutorials/kubernetes-basics/scale/), [module 6: Update](https://kubernetes.io/docs/tutorials/kubernetes-basics/update/)
> **Thời gian:** 40 phút. **Cần biết trước:** [Bài 13](13-pod.md).

## Mục tiêu

Sau bài này bạn:
- hiểu quan hệ Deployment → ReplicaSet → Pod;
- tận mắt thấy tự phục hồi (xóa Pod, Pod mới xuất hiện);
- co giãn số bản chạy;
- lên phiên bản mới không gián đoạn, gặp bản lỗi thì quay lại.

## 1. Vấn đề

Bài 13 kết thúc bằng một Pod bị xóa và không ai tạo lại. Ta cần thứ gì đó **nhớ** "phải có N bản" và tự thay Pod khi cần. Đó là **controller** ở bài 10, cụ thể ở đây là Deployment.

## 2. Khái niệm

### Ba tầng

```text
Deployment "hello"            bạn tạo; lo việc CẬP NHẬT phiên bản
   │ tạo và quản lý
   ▼
ReplicaSet "hello-6d4bf98dd5" do Deployment tạo; lo việc GIỮ ĐỦ SỐ Pod
   │ tạo và quản lý
   ▼
Pod hello-6d4bf98dd5-75glv    do ReplicaSet tạo
Pod hello-6d4bf98dd5-h4bwv
Pod hello-6d4bf98dd5-w7nlr
```

- **ReplicaSet**: đảm bảo luôn có đúng N Pod khớp bộ chọn nhãn. Thiếu thì tạo, thừa thì xóa.
- **Deployment**: quản lý ReplicaSet. Mỗi khi bạn đổi `template` (ví dụ đổi image), Deployment tạo **ReplicaSet mới** cho phiên bản mới, rồi dần dần tăng cái mới, giảm cái cũ.
- Tên Pod: `<deployment>-<mã của template>-<ngẫu nhiên>`. Mã giữa giống nhau nghĩa là cùng một phiên bản template.

Bạn chỉ làm việc với Deployment. Gần như không bao giờ tạo ReplicaSet trực tiếp.

### Ba chỗ có nhãn

```yaml
spec:
  selector:
    matchLabels:
      app: hello        # (1) Deployment quản lý những Pod có nhãn này
  template:
    metadata:
      labels:
        app: hello      # (2) Pod tạo ra được gắn nhãn này
```

(1) và (2) **phải khớp**, nếu không Deployment tạo ra Pod mà chính nó không nhận. Kubernetes chặn ngay khi `apply`. Ngoài ra `metadata.labels` của chính Deployment (nếu có) là nhãn của **Deployment**, chỉ để bạn lọc, không liên quan đến Pod.

### Cập nhật dần (rolling update)

Đổi image từ `hello:1.0` sang `hello:2.0`, Deployment không xóa hết rồi tạo lại (sẽ gián đoạn). Nó thay **từng phần**, theo hai thông số:

| Thông số | Mặc định | Nghĩa |
| --- | --- | --- |
| `maxSurge` | 25% | Được tạo **thêm** tối đa bao nhiêu Pod so với `replicas` trong lúc cập nhật |
| `maxUnavailable` | 25% | Được phép **thiếu** tối đa bao nhiêu Pod sẵn sàng |

Với 3 bản: thêm tối đa 1 (25% của 3, làm tròn lên), thiếu tối đa 0 (làm tròn xuống). Nên Kubernetes tạo 1 Pod mới, chờ nó sẵn sàng, xóa 1 Pod cũ, lặp lại. **Lúc nào cũng có ít nhất 3 Pod phục vụ.**

Mỗi lần đổi template là một **revision**. Deployment giữ các ReplicaSet cũ (với 0 Pod) để quay lại được.

## 3. Thực hành

Nếu còn Pod `hello` của bài 13 thì xóa trước: `kubectl delete pod hello --ignore-not-found`.

### Bước 1: Đọc và tạo Deployment

[../lab/k8s/14-deployment.yaml](../lab/k8s/14-deployment.yaml):

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: hello
spec:
  replicas: 3                     # muốn luôn có 3 Pod
  selector:                       # Deployment "sở hữu" những Pod có nhãn này...
    matchLabels:
      app: hello
  template:                       # ...và tạo Pod mới theo khuôn này
    metadata:
      labels:
        app: hello                # PHẢI khớp selector ở trên, nếu không apply sẽ báo lỗi
    spec:
      containers:
        - name: hello
          image: hello:1.0
          imagePullPolicy: IfNotPresent
          ports:
            - containerPort: 3000
```

Phần `template` chính là một Pod của bài 13, chỉ bỏ `apiVersion` và `kind`.

```bash
cd /mnt/data/webnrapp/wso2-lab/hoc/lab/k8s
kubectl apply -f 14-deployment.yaml
kubectl rollout status deploy/hello
```

```text
Waiting for deployment "hello" rollout to finish: 0 of 3 updated replicas are available...
Waiting for deployment "hello" rollout to finish: 1 of 3 updated replicas are available...
Waiting for deployment "hello" rollout to finish: 2 of 3 updated replicas are available...
deployment "hello" successfully rolled out
```

### Bước 2: Thấy ba tầng

```bash
kubectl get deploy,rs,pods -o wide
```

Rút gọn:

```text
NAME                    READY   UP-TO-DATE   AVAILABLE   IMAGES
deployment.apps/hello   3/3     3            3           hello:1.0

NAME                               DESIRED   CURRENT   READY
replicaset.apps/hello-6d4bf98dd5   3         3         3

NAME                         READY   STATUS    IP           NODE
pod/hello-6d4bf98dd5-75glv   1/1     Running   10.244.2.4   hoc-worker2
pod/hello-6d4bf98dd5-h4bwv   1/1     Running   10.244.2.3   hoc-worker2
pod/hello-6d4bf98dd5-w7nlr   1/1     Running   10.244.1.2   hoc-worker
```

- `DESIRED 3` là `spec`, `READY 3` là `status` (bài 12).
- Pod được rải trên hai node worker. Không Pod nào ở control plane: node control plane có **taint** (một dấu "không nhận Pod thường"), bài 20 sẽ gặp lại.

Ai sở hữu Pod:

```bash
kubectl get pod <tên-một-pod> -o jsonpath='{.metadata.ownerReferences[0].kind}/{.metadata.ownerReferences[0].name}{"\n"}'
```

```text
ReplicaSet/hello-6d4bf98dd5
```

### Bước 3: Tự phục hồi

Mở terminal thứ hai và theo dõi:

```bash
kubectl get pods -w
```

Ở terminal thứ nhất, xóa một Pod (thay bằng tên thật):

```bash
kubectl delete pod hello-6d4bf98dd5-75glv
```

Ở terminal theo dõi, Pod cũ chuyển `Terminating`, và **ngay lập tức** một Pod mới tên khác xuất hiện (`Pending` → `ContainerCreating` → `Running`):

```text
NAME                     READY   STATUS    RESTARTS   AGE
hello-6d4bf98dd5-h4bwv   1/1     Running   0          3s
hello-6d4bf98dd5-k766v   1/1     Running   0          3s    ← mới
hello-6d4bf98dd5-w7nlr   1/1     Running   0          3s
```

ReplicaSet controller thấy "muốn 3, có 2" và tạo thêm. Đây là vòng lặp điều khiển của bài 10, chạy thật.

### Bước 4: Co giãn

```bash
kubectl scale deploy/hello --replicas=5
kubectl get pods -o wide
```

5 Pod, rải trên hai worker. Bây giờ apply lại file:

```bash
kubectl apply -f 14-deployment.yaml
kubectl get deploy hello
```

```text
NAME    READY   UP-TO-DATE   AVAILABLE   AGE
hello   3/3     3            3           17s
```

Về lại 3, vì file ghi `replicas: 3`. **`kubectl scale` là ra lệnh tạm thời; file mới là sự thật.** Muốn 5 lâu dài thì sửa file.

### Bước 5: Cập nhật lên `hello:2.0`

Sửa `14-deployment.yaml`: đổi `image: hello:1.0` thành `image: hello:2.0`. Rồi:

```bash
kubectl apply -f 14-deployment.yaml
kubectl rollout status deploy/hello
```

```text
Waiting for deployment "hello" rollout to finish: 1 out of 3 new replicas have been updated...
Waiting for deployment "hello" rollout to finish: 2 out of 3 new replicas have been updated...
Waiting for deployment "hello" rollout to finish: 1 old replicas are pending termination...
deployment "hello" successfully rolled out
```

Thay từng Pod một. Xem ReplicaSet:

```bash
kubectl get rs
```

```text
NAME               DESIRED   CURRENT   READY   AGE
hello-6d4bf98dd5   0         0         0       19s    ← phiên bản 1.0, giữ lại để quay về
hello-84d8467d84   3         3         3       2s     ← phiên bản 2.0
```

```bash
kubectl rollout history deploy/hello
```

```text
REVISION  CHANGE-CAUSE
1         <none>
2         <none>
```

### Bước 6: Phát hành bản lỗi

Giả sử ai đó gõ nhầm tag thành một image không tồn tại:

```bash
kubectl set image deploy/hello hello=hello:3.0
```

(`set image` là cách ra lệnh để đổi image, dùng ở đây cho nhanh.) Chờ khoảng 15 giây:

```bash
kubectl get pods
```

```text
NAME                     READY   STATUS         RESTARTS   AGE
hello-84d8467d84-l6hmb   1/1     Running        0          17s
hello-84d8467d84-rgpsj   1/1     Running        0          16s
hello-84d8467d84-v2x2m   1/1     Running        0          17s
hello-869494487-lf49c    0/1     ErrImagePull   0          15s
```

Điểm mấu chốt: **ba Pod 2.0 vẫn chạy và phục vụ bình thường.** Kubernetes tạo 1 Pod mới, Pod đó không bao giờ sẵn sàng, nên nó **không xóa** Pod cũ nào (`maxUnavailable` = 0). Bản lỗi không làm sập dịch vụ.

Lý do lỗi nằm trong Events:

```bash
kubectl describe pod hello-869494487-lf49c | tail -5
```

```text
Failed to pull image "hello:3.0": ... pull access denied, repository does not exist or may require authorization
```

`kubectl rollout status deploy/hello` sẽ đứng chờ mãi (Ctrl+C để thoát).

### Bước 7: Quay lại

```bash
kubectl rollout undo deploy/hello
kubectl rollout status deploy/hello
```

```text
Warning: resource deployments/hello was previously managed with 'kubectl apply'. Rolling back will not update the kubectl.kubernetes.io/last-applied-configuration annotation ...
deployment.apps/hello rolled back
deployment "hello" successfully rolled out
```

Pod lỗi bị xóa, còn lại 3 Pod 2.0.

Đọc kỹ cảnh báo: `undo` thay đổi cụm nhưng **file của bạn không đổi**. Trong thực tế làm việc với file và git, cách quay lại đúng là **sửa file về phiên bản cũ rồi `kubectl apply`**. `rollout undo` dùng khi cần cứu nhanh, sau đó nhớ sửa file cho khớp.

### Bước 8: Thử sai nhãn

```bash
cat <<'EOF' | kubectl apply -f -
apiVersion: apps/v1
kind: Deployment
metadata:
  name: sai-nhan
spec:
  replicas: 1
  selector:
    matchLabels:
      app: hello
  template:
    metadata:
      labels:
        app: helo
    spec:
      containers:
        - name: hello
          image: hello:1.0
EOF
```

```text
The Deployment "sai-nhan" is invalid: spec.template.metadata.labels: Invalid value: {"app":"helo"}: `selector` does not match template `labels`
```

Kubernetes chặn ngay. (`-f -` nghĩa là đọc YAML từ bàn phím/đoạn văn bản, không phải từ file.)

### Giữ lại cho bài sau

Đừng xóa Deployment `hello`. Bài 15 dùng nó. Nhớ sửa lại file `14-deployment.yaml` về `hello:2.0` nếu chưa, cho khớp với cụm.

## 4. Hay nhầm

| Nhầm | Đúng |
| --- | --- |
| Xóa Pod để "tắt" ứng dụng | Pod mới xuất hiện ngay. Tắt thì `kubectl scale --replicas=0` hoặc xóa Deployment |
| Sửa thẳng ReplicaSet | Deployment sẽ ghi đè. Luôn sửa Deployment |
| `kubectl scale` rồi quên | Lần `apply` file sau trả về số trong file |
| Cập nhật bằng cách xóa Deployment rồi tạo lại | Gây gián đoạn. Đổi image rồi `apply` để cập nhật dần |
| Nghĩ bản lỗi sẽ làm sập hết | Với cấu hình mặc định, Pod cũ chỉ bị xóa khi Pod mới đã sẵn sàng |

## 5. Tự kiểm tra

1. Deployment, ReplicaSet và Pod: ai tạo ai? Ai giữ đủ số Pod? Ai lo cập nhật phiên bản?
2. Hai Pod `hello-84d8467d84-l6hmb` và `hello-6d4bf98dd5-w7nlr` có cùng phiên bản template không?
3. Trong bước 6, vì sao dịch vụ không bị gián đoạn dù bản mới lỗi?
4. Bạn `kubectl rollout undo` rồi hôm sau đồng nghiệp `kubectl apply -f` file cũ trong git (vẫn ghi `hello:3.0`). Chuyện gì xảy ra?
5. Với `replicas: 4` và mặc định 25%/25%, trong lúc cập nhật có tối đa bao nhiêu Pod, tối thiểu bao nhiêu Pod sẵn sàng?

<details>
<summary>Đáp án</summary>

1. Deployment tạo ReplicaSet, ReplicaSet tạo Pod. ReplicaSet giữ đủ số. Deployment lo cập nhật bằng cách tạo ReplicaSet mới và điều chỉnh số lượng giữa cũ và mới.
2. Không. Phần mã giữa (`84d8467d84` và `6d4bf98dd5`) khác nhau, tức là hai template khác nhau.
3. `maxUnavailable` làm tròn xuống thành 0, nên Kubernetes không xóa Pod cũ nào khi Pod mới chưa sẵn sàng. Pod mới lỗi thì Pod cũ vẫn ở nguyên.
4. Bản lỗi được triển khai lại. Vì vậy phải sửa file (và commit) cho khớp sau khi `undo`.
5. 25% của 4 là 1. Tối đa 4 + 1 = 5 Pod, tối thiểu 4 - 1 = 3 Pod sẵn sàng.

</details>

## 6. Đọc tài liệu chính thức

- [Deployments](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/): trang dài. Đọc theo thứ tự: tạo Deployment, cập nhật, quay lại (rollback), co giãn. Phần "strategy" có `maxSurge`, `maxUnavailable`.
- [ReplicaSet](https://kubernetes.io/docs/concepts/workloads/controllers/replicaset/): đọc phần đầu để biết nó làm gì và vì sao nên dùng Deployment thay vì ReplicaSet.
- Learn Kubernetes Basics [module 2](https://kubernetes.io/docs/tutorials/kubernetes-basics/deploy-app/), [5](https://kubernetes.io/docs/tutorials/kubernetes-basics/scale/), [6](https://kubernetes.io/docs/tutorials/kubernetes-basics/update/): các bài tương ứng, dùng cách ra lệnh. Giờ bạn đọc sẽ thấy rất quen.

**Tiếp theo:** [Bài 15: Service và DNS](15-service.md)
