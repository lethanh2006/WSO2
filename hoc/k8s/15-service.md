# Bài 15: Service và DNS

> **Dựa trên tài liệu chính thức:** [Service](https://kubernetes.io/docs/concepts/services-networking/service/), [DNS for Services and Pods](https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/), [Learn Kubernetes Basics, module 4: Expose your app](https://kubernetes.io/docs/tutorials/kubernetes-basics/expose/)
> **Thời gian:** 40 phút. **Cần biết trước:** [Bài 14](14-deployment.md), Deployment `hello` đang chạy 3 Pod.

## Mục tiêu

Sau bài này bạn:
- hiểu vì sao không gọi thẳng IP Pod mà phải qua Service;
- tạo Service, thấy request được chia đều cho các Pod;
- gọi Service bằng tên DNS từ Pod khác;
- mở ứng dụng ra máy bằng NodePort và `port-forward`;
- tự tìm ra lỗi Service không có Pod nào.

## 1. Vấn đề

Deployment `hello` có 3 Pod, mỗi Pod một IP. Nhưng:
- Pod bị thay là **IP đổi** (bài 13, 14).
- Có 3 Pod: gọi cái nào? Ai chia đều?

Ở Compose bạn gọi bằng tên service (`http://app:3000`). Kubernetes cần thứ tương tự, nhưng chịu được việc Pod liên tục đến và đi.

## 2. Khái niệm

### Service

**Service cho một nhóm Pod một địa chỉ cố định và một tên DNS cố định**, rồi chia request cho các Pod trong nhóm. Nhóm được chọn bằng **nhãn** (bài 12).

```text
                         Service "hello"
Pod khác ──"hello"──▶   ClusterIP 10.96.165.87:80   ──┬──▶ Pod 10.244.2.7:3000 (app=hello)
           (CoreDNS                                   ├──▶ Pod 10.244.2.8:3000 (app=hello)
            đổi tên                                   └──▶ Pod 10.244.1.4:3000 (app=hello)
            ra IP)                selector: app=hello
                                  chỉ gửi tới Pod đang SẴN SÀNG
```

- Địa chỉ của Service (**ClusterIP**) không bao giờ đổi trong suốt đời Service.
- Danh sách Pod đứng sau Service luôn được cập nhật. Kubernetes lưu nó trong các đối tượng **EndpointSlice**.
- Service chỉ gửi request tới Pod **đang sẵn sàng (Ready)**. Bài 18 sẽ dùng điều này.

Bên dưới: **CoreDNS** trả lời câu hỏi "tên `hello` là IP nào", còn **kube-proxy** trên mỗi node cài luật mạng để gói tin gửi tới ClusterIP được chuyển tới một Pod. ClusterIP không phải card mạng thật nào cả.

### Ba con số cổng

```yaml
ports:
  - port: 80            # cổng của SERVICE: Pod khác gọi hello:80
    targetPort: 3000    # cổng của CONTAINER trong Pod
    nodePort: 30080     # (chỉ với NodePort) cổng mở trên MỌI node
```

### Các loại Service

| `type` | Gọi được từ | Dùng khi |
| --- | --- | --- |
| `ClusterIP` (mặc định) | Chỉ bên trong cụm | Service gọi nhau: Todo gọi Mongo |
| `NodePort` | Ngoài cụm, qua `<IP node>:<nodePort>` (30000-32767) | Thử nghiệm, môi trường đơn giản |
| `LoadBalancer` | Ngoài cụm, qua bộ cân bằng tải của cloud | Production trên cloud |

### Tên DNS

Service `hello` trong namespace `default` có các tên:

| Tên | Gọi được từ |
| --- | --- |
| `hello` | Pod **cùng namespace** |
| `hello.default` | Mọi namespace |
| `hello.default.svc.cluster.local` | Mọi namespace (tên đầy đủ) |

Gọi Service ở namespace khác thì **phải** thêm tên namespace. Bài 19 sẽ gặp.

### So với Compose

| Compose | Kubernetes |
| --- | --- |
| Tên service tự thành tên DNS | Phải tạo đối tượng Service |
| DNS trả về IP container | DNS trả về ClusterIP, rồi kube-proxy chia cho các Pod |
| `ports:` để mở ra máy | NodePort, LoadBalancer, hoặc `port-forward` để thử |

## 3. Thực hành

### Bước 1: Tạo Service

[../lab/k8s/15-service.yaml](../lab/k8s/15-service.yaml) có hai Service: `hello` (ClusterIP) và `hello-nodeport` (NodePort), cùng chọn `app: hello`.

```bash
cd /mnt/data/webnrapp/wso2-lab/hoc/lab/k8s
kubectl apply -f 15-service.yaml
kubectl get svc
```

```text
NAME             TYPE        CLUSTER-IP     EXTERNAL-IP   PORT(S)        AGE
hello            ClusterIP   10.96.165.87   <none>        80/TCP         0s
hello-nodeport   NodePort    10.96.46.121   <none>        80:30080/TCP   0s
kubernetes       ClusterIP   10.96.0.1      <none>        443/TCP        117s
```

Service `kubernetes` có sẵn: đó là apiserver, để Pod trong cụm gọi được Kubernetes API.

### Bước 2: Xem Pod nào đứng sau Service

```bash
kubectl get endpointslices -l kubernetes.io/service-name=hello
```

```text
NAME          ADDRESSTYPE   PORTS   ENDPOINTS                          AGE
hello-vvk9w   IPv4          3000    10.244.1.4,10.244.2.8,10.244.2.7   0s
```

Ba IP chính là ba Pod (so với `kubectl get pods -o wide`).

### Bước 3: Tạo một Pod để gọi thử từ bên trong cụm

ClusterIP chỉ gọi được từ trong cụm. Tạo một Pod `alpine` đứng yên để làm "máy khách":

```bash
kubectl run thu --image=alpine --restart=Never -- sleep 3600
kubectl wait --for=condition=Ready pod/thu --timeout=120s
```

`alpine` có trên Docker Hub nên node tự tải. Pod `thu` sẽ dùng tiếp ở các bài sau; nó tự thoát sau 1 giờ, khi đó xóa rồi tạo lại bằng hai lệnh trên.

### Bước 4: Gọi Service bằng tên, thấy chia tải

```bash
kubectl exec thu -- sh -c 'for i in 1 2 3 4 5 6; do wget -qO- http://hello; done'
```

```text
Xin chào từ hello-84d8467d84-v2x2m (phiên bản 2.0)
Xin chào từ hello-84d8467d84-l6hmb (phiên bản 2.0)
Xin chào từ hello-84d8467d84-l6hmb (phiên bản 2.0)
Xin chào từ hello-84d8467d84-rgpsj (phiên bản 2.0)
Xin chào từ hello-84d8467d84-v2x2m (phiên bản 2.0)
Xin chào từ hello-84d8467d84-l6hmb (phiên bản 2.0)
```

Gọi một tên, request rơi vào cả ba Pod. Đây là lý do `server.js` in tên máy.

### Bước 5: Xem DNS hoạt động

```bash
kubectl exec thu -- nslookup hello.default.svc.cluster.local
kubectl exec thu -- cat /etc/resolv.conf
```

```text
Name:	hello.default.svc.cluster.local
Address: 10.96.165.87

search default.svc.cluster.local svc.cluster.local cluster.local
nameserver 10.96.0.10
options ndots:5
```

- Tên trả về đúng ClusterIP của Service.
- `nameserver 10.96.0.10` là CoreDNS.
- Dòng `search`: gõ tên ngắn `hello` thì hệ thống tự thử `hello.default.svc.cluster.local`. Vì vậy tên ngắn chỉ dùng được **trong cùng namespace**.

### Bước 6: Mở ra máy bằng NodePort

```bash
for i in 1 2 3; do curl -s http://127.0.0.1:30080; done
```

```text
Xin chào từ hello-84d8467d84-l6hmb (phiên bản 2.0)
Xin chào từ hello-84d8467d84-v2x2m (phiên bản 2.0)
Xin chào từ hello-84d8467d84-rgpsj (phiên bản 2.0)
```

Đường đi: máy bạn `127.0.0.1:30080` → container node `hoc-control-plane:30080` (nhờ `extraPortMappings` trong `kind-hoc.yaml`, bài 11) → NodePort → một Pod. Với cụm thật, bạn gọi `<IP bất kỳ node nào>:30080`.

### Bước 7: `port-forward` để gỡ lỗi

```bash
kubectl port-forward svc/hello 8089:80
```

Lệnh này chiếm terminal. Mở terminal khác:

```bash
curl http://localhost:8089
curl http://localhost:8089
```

Cả hai lần **cùng một Pod**. `port-forward` tới Service thực chất chọn **một Pod** rồi nối thẳng vào đó, không chia tải. Nó là công cụ gỡ lỗi, không phải cách mở dịch vụ. Ctrl+C ở terminal đầu để dừng.

### Bước 8: Sai nhãn thì Service rỗng

Đổi bộ chọn của Service thành một nhãn gõ sai:

```bash
kubectl patch svc hello -p '{"spec":{"selector":{"app":"helo"}}}'
kubectl get endpointslices -l kubernetes.io/service-name=hello
kubectl exec thu -- wget -qO- -T 3 http://hello
```

```text
NAME          ADDRESSTYPE   PORTS     ENDPOINTS   AGE
hello-vvk9w   IPv4          <unset>   <unset>     23s

wget: can't connect to remote host (10.96.165.87): Connection refused
```

- Tên DNS vẫn phân giải được (có địa chỉ `10.96.165.87`), vì Service vẫn tồn tại.
- Nhưng **không có Pod nào** đứng sau (`ENDPOINTS <unset>`), nên `Connection refused`.

Đây là lỗi Service hay gặp nhất. **Khi Service không trả lời, việc đầu tiên là xem EndpointSlice.** Sửa lại:

```bash
kubectl apply -f 15-service.yaml
kubectl get endpointslices -l kubernetes.io/service-name=hello     # lại có 3 IP
```

### Giữ lại cho bài sau

Giữ Deployment `hello`, Service `hello`, `hello-nodeport` và Pod `thu`.

## 4. Hay nhầm

| Nhầm | Đúng |
| --- | --- |
| Gọi `http://hello:3000` | Gọi cổng **Service** (`port: 80`): `http://hello` hoặc `http://hello:80`. `3000` là `targetPort` của container |
| Ping ClusterIP để kiểm tra | ClusterIP là địa chỉ ảo do kube-proxy xử lý cho cổng TCP/UDP đã khai báo, thường không trả lời ping. Kiểm tra bằng gọi đúng cổng |
| Gọi tên ngắn sang namespace khác | Phải ghi `ten-service.ten-namespace` |
| `port-forward` để chạy thật | Chỉ là đường hầm gỡ lỗi tới một Pod, dừng khi tắt lệnh |
| Service không trả lời, đi sửa ứng dụng | Xem EndpointSlice trước: rỗng là do nhãn hoặc Pod chưa Ready |

## 5. Tự kiểm tra

1. Vì sao không lưu IP Pod vào cấu hình của service khác?
2. Service `hello` có `port: 80, targetPort: 3000`. Pod khác gọi URL nào? Container nghe cổng nào?
3. `bad address 'hello'` và `Connection refused` khi gọi `http://hello` khác nhau thế nào? Mỗi cái kiểm tra gì?
4. Mongo trong bài 19 nên dùng loại Service nào? Vì sao không dùng NodePort?
5. Pod ở namespace `todo-lab` muốn gọi Service `hello` ở namespace `default`. Gọi tên gì?

<details>
<summary>Đáp án</summary>

1. IP Pod đổi mỗi khi Pod bị thay. Service có địa chỉ và tên cố định.
2. Gọi `http://hello` (cổng 80). Container nghe 3000.
3. `bad address`: không phân giải được tên. Kiểm tra tên Service, namespace (`kubectl get svc -A`). `Connection refused`: có tên, có IP nhưng không có Pod nhận. Kiểm tra EndpointSlice, nhãn, Pod có Ready không.
4. ClusterIP (hoặc headless, bài 17). Chỉ Todo trong cụm cần gọi Mongo. NodePort mở database ra ngoài cụm, thêm rủi ro.
5. `hello.default` (hoặc `hello.default.svc.cluster.local`).

</details>

## 6. Đọc tài liệu chính thức

- [Service](https://kubernetes.io/docs/concepts/services-networking/service/): trang dài. Đọc phần đầu, phần định nghĩa Service, `port`/`targetPort`, các loại Service (ClusterIP, NodePort, LoadBalancer).
- [DNS for Services and Pods](https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/): đọc phần tên của Service và phần `search` trong `resolv.conf`.
- [Learn Kubernetes Basics, module 4](https://kubernetes.io/docs/tutorials/kubernetes-basics/expose/): bài "Using a Service to Expose Your App".

**Tiếp theo:** [Bài 16: ConfigMap và Secret](16-configmap-secret.md)
