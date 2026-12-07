# Bài 16: ConfigMap và Secret

> **Dựa trên tài liệu chính thức:** [ConfigMaps](https://kubernetes.io/docs/concepts/configuration/configmap/), [Secrets](https://kubernetes.io/docs/concepts/configuration/secret/)
> **Thời gian:** 25 phút. **Cần biết trước:** [Bài 15](15-service.md), Pod `thu` đang chạy.

## Mục tiêu

Sau bài này bạn:
- tách cấu hình ra khỏi image và khỏi file Deployment;
- đưa ConfigMap và Secret vào container thành biến môi trường;
- hiểu Secret **không** được mã hóa mặc định, base64 không phải mã hóa;
- biết đổi ConfigMap xong thì Pod có thấy ngay không.

## 1. Vấn đề

Bài 5 đã đặt nguyên tắc: **build image một lần, đổi cấu hình theo môi trường.** Ở Compose, cấu hình nằm trong `environment:`. Lab WSO2 có 10 biến cho Todo, trong đó có 2 bí mật (`TODO_INTERNAL_SECRET`, `USER_INTERNAL_SECRET`).

Trong Kubernetes, nếu viết hết vào file Deployment thì:
- cấu hình và cách chạy dính chặt vào nhau;
- bí mật nằm lẫn trong file mà ai cũng đọc được.

## 2. Khái niệm

### ConfigMap

**ConfigMap lưu cấu hình thông thường** (không bí mật) dạng `khóa: giá trị`. Ví dụ: `MONGO_URL`, `LOG_LEVEL`, `PORT`.

### Secret

**Secret lưu dữ liệu nhạy cảm**: mật khẩu, token, khóa. Dùng giống hệt ConfigMap. Nhưng hãy đọc kỹ điều tài liệu chính thức cảnh báo:

- Mặc định, Secret được lưu **không mã hóa** trong etcd. Ai có quyền đọc API hoặc etcd là đọc được.
- Giá trị trong Secret được viết dạng **base64**. Base64 là **mã hóa ký tự (encoding)**, không phải **mã hóa bảo mật (encryption)**. Ai cũng giải được bằng một lệnh (bước 4).

Vậy Secret hơn ConfigMap ở đâu? Có thể phân quyền đọc riêng, không bị in ra trong `kubectl describe`, có thể bật mã hóa khi lưu (encryption at rest) ở cấp cụm, và công cụ hiểu đó là dữ liệu nhạy cảm. Nhưng **không bao giờ commit bí mật thật vào git**, kể cả dưới dạng Secret YAML.

### Đưa vào container

| Cách | Viết trong Pod | Kết quả |
| --- | --- | --- |
| Mọi khóa thành biến môi trường | `envFrom: - configMapRef: name: x` | Mỗi khóa thành một biến |
| Chọn từng khóa | `env: - name: A  valueFrom: secretKeyRef: {name, key}` | Một biến |
| Gắn thành file | `volumes:` + `volumeMounts:` | Mỗi khóa thành một file |

Một khác biệt quan trọng:
- **Biến môi trường** chỉ được đọc **lúc container khởi động**. Đổi ConfigMap thì Pod đang chạy **không thấy**. Phải khởi động lại Pod.
- **Gắn thành file** thì kubelet cập nhật file sau một lúc, ứng dụng đọc lại file là thấy (trừ khi gắn bằng `subPath`).

### `data` và `stringData`

```yaml
kind: Secret
data:
  API_KEY: a2hvbmctcGhhaS1iaS1tYXQtdGhhdC1kYXk=   # bạn tự base64
stringData:
  API_KEY: khong-phai-bi-mat-that-day             # viết thường, Kubernetes tự base64
```

Viết tay thì dùng `stringData` cho dễ đọc.

## 3. Thực hành

### Bước 1: Đọc các file

[../lab/k8s/16-config.yaml](../lab/k8s/16-config.yaml):

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: hello-config
data:                               # cấu hình thường: được phép đọc công khai
  GREETING: "Chào từ ConfigMap"
  LOG_LEVEL: "info"
---
apiVersion: v1
kind: Secret
metadata:
  name: hello-secret
type: Opaque
stringData:                         # viết dạng chữ thường; K8s tự lưu thành base64 trong "data"
  API_KEY: "khong-phai-bi-mat-that-day"
```

[../lab/k8s/16-deployment-config.yaml](../lab/k8s/16-deployment-config.yaml) là Deployment của bài 14 thêm đoạn:

```yaml
          envFrom:                    # nạp MỌI khóa của ConfigMap thành biến môi trường
            - configMapRef:
                name: hello-config
          env:                        # hoặc chọn từng khóa một
            - name: API_KEY
              valueFrom:
                secretKeyRef:
                  name: hello-secret
                  key: API_KEY
```

### Bước 2: Áp dụng

```bash
cd /mnt/data/webnrapp/wso2-lab/hoc/lab/k8s
kubectl apply -f 16-config.yaml -f 16-deployment-config.yaml
kubectl rollout status deploy/hello
```

Đổi template (thêm `envFrom`, `env`) là một lần cập nhật dần, như đổi image ở bài 14.

### Bước 3: Kiểm tra

```bash
kubectl exec thu -- wget -qO- http://hello
kubectl exec deploy/hello -- sh -c 'echo GREETING=$GREETING API_KEY=$API_KEY LOG_LEVEL=$LOG_LEVEL'
```

```text
Chào từ ConfigMap từ hello-6c6f5b4489-vjnpv (phiên bản 2.0)
GREETING=Chào từ ConfigMap API_KEY=khong-phai-bi-mat-that-day LOG_LEVEL=info
```

`kubectl exec deploy/hello` chọn giúp bạn một Pod của Deployment.

Nếu lần gọi đầu tiên báo `Connection refused`, chờ 1-2 giây rồi gọi lại: ngay sau khi cập nhật, danh sách Pod sau Service có thể chậm một nhịp. Bài 18 giải thích và sửa triệt để việc này.

### Bước 4: Secret chỉ là base64

```bash
kubectl get secret hello-secret -o jsonpath='{.data.API_KEY}'; echo
kubectl get secret hello-secret -o jsonpath='{.data.API_KEY}' | base64 -d; echo
```

```text
a2hvbmctcGhhaS1iaS1tYXQtdGhhdC1kYXk=
khong-phai-bi-mat-that-day
```

Một lệnh là đọc được. Ai có quyền `get secret` là có bí mật.

### Bước 5: Đổi ConfigMap, Pod có thấy không?

```bash
kubectl patch configmap hello-config -p '{"data":{"GREETING":"Chào lần 2"}}'
kubectl exec thu -- wget -qO- http://hello
```

```text
Chào từ ConfigMap từ hello-6c6f5b4489-vjnpv (phiên bản 2.0)
```

**Vẫn là giá trị cũ.** Biến môi trường được đọc lúc container khởi động. Khởi động lại các Pod (theo kiểu cập nhật dần, không gián đoạn):

```bash
kubectl rollout restart deploy/hello
kubectl rollout status deploy/hello
kubectl exec thu -- wget -qO- http://hello
```

```text
Chào lần 2 từ hello-7955bc8766-hfsg4 (phiên bản 2.0)
```

Trả ConfigMap về như file:

```bash
kubectl apply -f 16-config.yaml
```

Rồi `kubectl rollout restart deploy/hello` nếu muốn các Pod nhận lại giá trị trong file.

### Giữ lại cho bài sau

Giữ ConfigMap `hello-config`, Deployment `hello`, Pod `thu`.

## 4. Hay nhầm

| Nhầm | Đúng |
| --- | --- |
| Secret đã được mã hóa | Mặc định chỉ base64. Ai đọc được Secret là có giá trị |
| Commit Secret YAML chứa mật khẩu thật vào git | Không bao giờ. Dùng file ngoài git (NRApp dùng `secrets.env` không commit) hoặc công cụ quản lý bí mật |
| Đổi ConfigMap là Pod tự đổi | Với biến môi trường thì không. Phải `kubectl rollout restart` |
| Ghi số không có ngoặc kép trong ConfigMap: `PORT: 5003` | Giá trị trong `data` phải là chuỗi: `PORT: "5003"`, nếu không `apply` báo lỗi |
| Pod dùng ConfigMap ở namespace khác | ConfigMap và Secret phải **cùng namespace** với Pod |

## 5. Tự kiểm tra

1. Trong `compose.yaml` của lab, biến nào của `todo` nên vào ConfigMap, biến nào vào Secret?
2. Bạn đổi `LOG_LEVEL` trong ConfigMap. Các Pod đang chạy có log ở mức mới không? Phải làm gì?
3. Đồng nghiệp nói "mật khẩu đã base64 trong Secret rồi, commit lên git cũng được". Bạn trả lời gì?
4. `kubectl create secret generic x --from-literal=K=V --dry-run=client -o yaml` in ra gì? Dùng để làm gì?

<details>
<summary>Đáp án</summary>

1. ConfigMap: `PORT`, `MONGO_URL`, `USER_SERVICE_URL`, `AUTH_MODE`, `WSO2_JWKS_URL`, `LOG_FORMAT`, `LOG_LEVEL`. Secret: `TODO_INTERNAL_SECRET`, `USER_INTERNAL_SECRET`. (Bài 19 làm đúng như vậy.)
2. Không, nếu đưa vào bằng biến môi trường. Chạy `kubectl rollout restart deploy/<tên>`.
3. Base64 không phải mã hóa, ai cũng giải được bằng `base64 -d`. Commit lên git là lộ mật khẩu cho mọi người có quyền đọc repo, và nằm mãi trong lịch sử git.
4. In ra YAML của một Secret với `K` đã base64, không gửi lên cụm. Dùng để sinh khung YAML (cũng như bài 12).

</details>

## 6. Đọc tài liệu chính thức

- [ConfigMaps](https://kubernetes.io/docs/concepts/configuration/configmap/): đọc phần đầu, ví dụ dùng ConfigMap làm biến môi trường và làm file, và đoạn về cập nhật ConfigMap đang được gắn.
- [Secrets](https://kubernetes.io/docs/concepts/configuration/secret/): đọc **khung cảnh báo ở đầu trang** về việc Secret không mã hóa mặc định, rồi phần cách dùng. Các loại Secret đặc biệt (TLS, docker registry...) đọc lướt.

**Tiếp theo:** [Bài 17: Lưu trữ](17-luu-tru.md)
