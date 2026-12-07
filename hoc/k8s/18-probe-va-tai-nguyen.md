# Bài 18: Probe (kiểm tra sức khỏe) và tài nguyên

> **Dựa trên tài liệu chính thức:** [Liveness, Readiness, and Startup Probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/), [Resource Management for Pods and Containers](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/)
> **Thời gian:** 35 phút. **Cần biết trước:** [Bài 15](15-service.md), [Bài 16](16-configmap-secret.md).

## Mục tiêu

Sau bài này bạn:
- phân biệt ba loại probe: startup, readiness, liveness, và hậu quả khi mỗi loại thất bại;
- tận mắt thấy Kubernetes rút một Pod hỏng khỏi Service rồi khởi động lại nó;
- hiểu vì sao Todo có hai đường `/health/live` và `/health/ready`;
- khai `requests` và `limits`, và thấy chuyện gì xảy ra khi vượt trần RAM.

## 1. Vấn đề

Đến giờ Kubernetes chỉ biết container **có đang chạy không**. Nhưng:
- Tiến trình còn chạy mà ứng dụng **treo** (kẹt vòng lặp, cạn kết nối...) thì sao? Kubernetes vẫn thấy "Running".
- Pod vừa khởi động, ứng dụng **chưa sẵn sàng** (chưa nối được database) mà Service đã gửi request vào. Bài 16 bạn đã gặp `Connection refused` thoáng qua ngay sau khi cập nhật.
- Một Pod ăn hết RAM của node, kéo theo các Pod khác.

## 2. Khái niệm

### Ba loại probe

Probe là việc **kubelet định kỳ hỏi** container. Ba loại, ba câu hỏi, ba hậu quả khác nhau:

| Probe | Câu hỏi | Thất bại thì |
| --- | --- | --- |
| **startup** | "Đã khởi động xong chưa?" | Chưa xong thì chờ tiếp; quá `failureThreshold` lần thì **khởi động lại** container. Trong lúc chờ, hai probe kia **chưa chạy** |
| **readiness** | "Nhận request được chưa?" | **Rút Pod khỏi Service** (không gửi request nữa). **Không** khởi động lại |
| **liveness** | "Còn sống không, hay treo rồi?" | **Khởi động lại** container |

So với Compose: `healthcheck` của Compose chỉ **đánh dấu** `unhealthy`, không tự làm gì (trừ `depends_on` dùng nó lúc khởi động). Kubernetes thì **hành động**.

Cách hỏi:

| Kiểu | Ví dụ | Thành công khi |
| --- | --- | --- |
| `httpGet` | `path: /healthz, port: 3000` | Mã HTTP từ 200 đến 399 |
| `tcpSocket` | `port: 27017` | Mở được kết nối TCP |
| `exec` | `command: ["mongosh", ...]` | Lệnh thoát với mã 0 |

Thông số hay dùng: `periodSeconds` (bao lâu hỏi một lần), `failureThreshold` (sai liên tiếp bao nhiêu lần mới tính là hỏng), `timeoutSeconds`, `initialDelaySeconds`.

### Liveness KHÔNG được kiểm tra phụ thuộc

Đây là lỗi thiết kế kinh điển. Giả sử liveness của Todo kiểm tra Mongo:

```text
Mongo tạm ngừng 1 phút
→ liveness của MỌI Pod Todo thất bại
→ kubelet khởi động lại MỌI Pod Todo, liên tục
→ Mongo lên lại, Todo đang khởi động dở, càng lâu hồi phục
```

Đúng là:
- **liveness** chỉ kiểm tra **chính tiến trình** (`/health/live` của Todo luôn trả `ok` nếu tiến trình còn phục vụ được);
- **readiness** kiểm tra **phụ thuộc** (`/health/ready` của Todo kiểm tra Mongo). Mongo ngừng thì Todo chỉ bị rút khỏi Service, Mongo lên lại thì tự nhận request trở lại.

Mở [../../todo/src/modules/health/health.service.ts](../../todo/src/modules/health/health.service.ts) sẽ thấy đúng thiết kế đó: `getLiveness()` trả `ok` luôn, `getReadiness()` kiểm tra `mongodb`.

### requests và limits

```yaml
resources:
  requests:          # XIN TRƯỚC: scheduler dùng để chọn node còn đủ chỗ
    cpu: 50m
    memory: 64Mi
  limits:            # TRẦN
    cpu: 200m
    memory: 128Mi
```

| | `requests` | `limits` |
| --- | --- | --- |
| Dùng bởi | Scheduler, khi chọn node | Kernel (cgroups), khi chạy |
| Nghĩa | "Tôi cần ít nhất chừng này" | "Không được dùng quá chừng này" |
| Không đủ / vượt | Không node nào đủ: Pod **`Pending`** | RAM vượt: **bị giết (`OOMKilled`)**. CPU vượt: **bị chạy chậm lại** (throttle), không bị giết |

Đơn vị:
- CPU: `1` = một nhân. `500m` = nửa nhân. `50m` = 5% một nhân (`m` là mili).
- RAM: `Mi` = mebibyte (1024 x 1024 byte), `Gi` = gibibyte. Ghi `M` (megabyte) là đơn vị khác, dễ nhầm.

So với Compose: `mem_limit: 3g` của APIM tương đương `limits.memory`.

## 3. Thực hành

### Bước 1: Thêm probe và resources

[../lab/k8s/18-deployment-probes.yaml](../lab/k8s/18-deployment-probes.yaml) là Deployment của bài 16, thêm:

```yaml
          # Readiness: "nhận request được chưa?". Sai thì Pod bị rút khỏi Service, KHÔNG bị restart.
          readinessProbe:
            httpGet:
              path: /healthz
              port: 3000
            periodSeconds: 2
            failureThreshold: 1
          # Liveness: "còn sống không?". Sai liên tiếp failureThreshold lần thì kubelet restart container.
          livenessProbe:
            httpGet:
              path: /healthz
              port: 3000
            periodSeconds: 5
            failureThreshold: 3
          resources:
            requests:
              cpu: 50m
              memory: 64Mi
            limits:
              cpu: 200m
              memory: 128Mi
```

Thông số ở đây đặt ngắn để quan sát nhanh. Thực tế thường thưa hơn.

```bash
cd /mnt/data/webnrapp/wso2-lab/hoc/lab/k8s
kubectl apply -f 18-deployment-probes.yaml
kubectl rollout status deploy/hello
kubectl get pods -l app=hello
```

### Bước 2: Làm một Pod giả vờ hỏng

`server.js` có đường `/hong`: gọi vào thì `/healthz` của **Pod đó** bắt đầu trả mã 500. Gọi qua Service, nên một Pod ngẫu nhiên bị "hỏng":

```bash
kubectl exec thu -- wget -qO- http://hello/hong
```

```text
hello-6b4c7d6b97-t4jqq bắt đầu giả vờ hỏng
```

Sau khoảng 3 giây:

```bash
kubectl get pods -l app=hello
```

```text
NAME                     READY   STATUS    RESTARTS   AGE
hello-6b4c7d6b97-mrrtn   1/1     Running   0          8s
hello-6b4c7d6b97-t4jqq   0/1     Running   0          5s     ← Running nhưng 0/1 READY
hello-6b4c7d6b97-xzrgv   1/1     Running   0          4s
```

`Running` nhưng `0/1`: readiness thất bại.

### Bước 3: Pod hỏng không nhận request

```bash
kubectl exec thu -- sh -c 'for i in $(seq 1 12); do wget -qO- http://hello; done' | sort | uniq -c
```

```text
      8 Chào từ ConfigMap từ hello-6b4c7d6b97-mrrtn (phiên bản 2.0)
      4 Chào từ ConfigMap từ hello-6b4c7d6b97-xzrgv (phiên bản 2.0)
```

12 request, **không request nào** rơi vào `t4jqq`. Xem EndpointSlice:

```bash
kubectl describe endpointslice -l kubernetes.io/service-name=hello | grep -E 'Addresses|Ready|TargetRef'
```

```text
  - Addresses:  10.244.1.10
      Ready:    true
    TargetRef:  Pod/hello-6b4c7d6b97-mrrtn
  - Addresses:  10.244.2.16
      Ready:    false                          ← bị đánh dấu không sẵn sàng
    TargetRef:  Pod/hello-6b4c7d6b97-t4jqq
  - Addresses:  10.244.1.11
      Ready:    true
    TargetRef:  Pod/hello-6b4c7d6b97-xzrgv
```

Người dùng không hề thấy lỗi. Đó là việc của readiness.

### Bước 4: Liveness khởi động lại Pod

Chờ thêm khoảng 15 giây (liveness: 3 lần x 5 giây):

```bash
kubectl get pods -l app=hello
```

```text
NAME                     READY   STATUS    RESTARTS     AGE
hello-6b4c7d6b97-mrrtn   1/1     Running   0            23s
hello-6b4c7d6b97-t4jqq   1/1     Running   1 (5s ago)   20s    ← đã khởi động lại, khỏe lại
hello-6b4c7d6b97-xzrgv   1/1     Running   0            19s
```

`RESTARTS 1`, và `1/1` trở lại vì trạng thái "hỏng" nằm trong bộ nhớ, khởi động lại là mất. Đọc chuyện vừa xảy ra:

```bash
kubectl describe pod hello-6b4c7d6b97-t4jqq | tail -6
```

```text
  Warning  Unhealthy  kubelet  Readiness probe failed: Get "http://10.244.2.16:3000/healthz": dial tcp 10.244.2.16:3000: connect: connection refused
  Warning  Unhealthy  kubelet  Readiness probe failed: HTTP probe failed with statuscode: 500
  Warning  Unhealthy  kubelet  Liveness probe failed: HTTP probe failed with statuscode: 500
  Normal   Killing    kubelet  Container hello failed liveness probe, will be restarted
```

Dòng đầu tiên rất đáng chú ý: ngay lúc container mới khởi động, cổng 3000 **chưa mở**, readiness báo `connection refused`. Nhờ readiness, Pod chưa nhận request lúc đó. Đây chính là nguyên nhân `Connection refused` thoáng qua ở bài 16: khi chưa có readiness, Kubernetes coi container vừa chạy là sẵn sàng ngay.

### Bước 5: Vượt trần RAM

[../lab/k8s/18-oom.yaml](../lab/k8s/18-oom.yaml) là một Pod cố tình giữ thêm 10 MB mỗi 0,2 giây, với `limits.memory: 64Mi`:

```bash
kubectl apply -f 18-oom.yaml
kubectl get pod tham-an -w          # chờ khoảng 10 giây rồi Ctrl+C
```

```text
NAME      READY   STATUS      RESTARTS   AGE
tham-an   0/1     OOMKilled   0          8s
```

```bash
kubectl get pod tham-an -o jsonpath='{.status.containerStatuses[0].state.terminated.reason} exitCode={.status.containerStatuses[0].state.terminated.exitCode}{"\n"}'
kubectl logs tham-an | tail -2
```

```text
OOMKilled exitCode=137
40 MB
50 MB
```

Bị kernel giết ở khoảng 50-60 MB, mã thoát 137 (như `docker stop` không xử lý `SIGTERM` ở bài 5: 128 + 9 = `SIGKILL`). Pod này dùng `restartPolicy: Never` nên nằm yên cho bạn xem. Trong Deployment, nó sẽ được khởi động lại liên tục và thành `CrashLoopBackOff`.

```bash
kubectl delete pod tham-an
```

### Giữ lại cho bài sau

Bài 19 làm việc ở namespace khác. Có thể giữ hoặc xóa các đối tượng `hello` (bài 20 có hướng dẫn dọn).

## 4. Hay nhầm

| Nhầm | Đúng |
| --- | --- |
| Liveness kiểm tra database | Database ngừng là mọi Pod bị khởi động lại liên tục. Dùng readiness cho phụ thuộc |
| Readiness thất bại thì Pod bị khởi động lại | Không. Chỉ bị rút khỏi Service. Liveness mới khởi động lại |
| Liveness quá gắt với ứng dụng khởi động chậm | Bị giết trước khi kịp lên. Dùng startup probe để cho thời gian khởi động |
| Không đặt `limits.memory` | Một Pod rò bộ nhớ có thể làm cả node thiếu RAM |
| Đặt `requests` quá cao "cho chắc" | Scheduler giữ chỗ theo `requests`, cụm hết chỗ sớm, Pod khác `Pending` |
| `memory: 128M` | `M` là megabyte (10^6), `Mi` là mebibyte (2^20). Dùng `Mi`, `Gi` |

## 5. Tự kiểm tra

1. Pod `0/1 Running`, `RESTARTS 0`. Probe nào đang thất bại? Pod có nhận request không?
2. Pod `RESTARTS` tăng dần, Events có `failed liveness probe, will be restarted`. Ứng dụng có thể đang bị gì?
3. Vì sao Todo dùng `/health/live` cho liveness và `/health/ready` cho readiness, không dùng `/health/ready` cho cả hai?
4. Pod có `requests.cpu: 50` (50 nhân). Chuyện gì xảy ra trên cụm `hoc`?
5. Container vượt `limits.cpu` có bị giết không?

<details>
<summary>Đáp án</summary>

1. Readiness. Pod không nhận request từ Service.
2. Treo, quá tải, hoặc liveness đặt quá gắt (timeout ngắn, ứng dụng trả chậm). Xem log `--previous` và Events.
3. Nếu liveness kiểm tra Mongo, Mongo ngừng thì mọi Pod Todo bị khởi động lại liên tục. Readiness kiểm tra Mongo thì chỉ rút Todo khỏi Service, Mongo lên lại là tự nhận request trở lại.
4. Không node nào có 50 nhân, Pod nằm `Pending` mãi. `describe` sẽ báo `Insufficient cpu` (bài 20 thử).
5. Không. Bị hạn chế thời gian CPU (chạy chậm lại). Chỉ vượt RAM mới bị giết.

</details>

## 6. Đọc tài liệu chính thức

- [Liveness, Readiness, and Startup Probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/): trang khái niệm, đọc hết. Phần cấu hình chi tiết (các thông số) nằm ở trang Tasks "Configure Liveness, Readiness and Startup Probes" được dẫn link từ đây.
- [Resource Management for Pods and Containers](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/): đọc phần requests và limits, đơn vị CPU và bộ nhớ, và cách scheduler dùng requests.

**Tiếp theo:** [Bài 19: Bài tổng hợp: đưa Todo lên Kubernetes](19-bai-tong-hop-todo.md)
