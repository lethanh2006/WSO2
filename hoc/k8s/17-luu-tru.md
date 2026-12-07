# Bài 17: Lưu trữ: PersistentVolume, PVC và StatefulSet

> **Dựa trên tài liệu chính thức:** [Persistent Volumes](https://kubernetes.io/docs/concepts/storage/persistent-volumes/), [StatefulSets](https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/)
> **Thời gian:** 30 phút. **Cần biết trước:** [Bài 4](../docker/04-du-lieu-volume-bind-mount.md) (volume của Docker), [Bài 14](14-deployment.md).

## Mục tiêu

Sau bài này bạn:
- phân biệt PersistentVolume, PersistentVolumeClaim, StorageClass;
- xin ổ đĩa cho Pod và thấy dữ liệu còn sau khi xóa Pod;
- hiểu vì sao database dùng StatefulSet thay vì Deployment.

## 1. Vấn đề

Giống Docker (bài 4): hệ thống file của container mất khi container mất. Mà ở Kubernetes, Pod còn bị thay **thường xuyên hơn**: cập nhật phiên bản, node hỏng, thiếu tài nguyên... Database như Mongo cần chỗ lưu sống lâu hơn Pod.

Khác Docker: cụm có nhiều node. Ổ đĩa nằm ở đâu? Pod chạy sang node khác thì sao? Người viết ứng dụng có cần biết ổ đĩa là loại gì (ổ cứng node, ổ đĩa cloud, NFS...) không?

## 2. Khái niệm

### Ba đối tượng

```text
Bạn (người viết ứng dụng)               Cụm (người quản trị / tự động)
─────────────────────────               ──────────────────────────────
PersistentVolumeClaim (PVC)  ──khớp──▶  PersistentVolume (PV)
"tôi cần 1 GiB, đọc ghi                 "một ổ 1 GiB cụ thể, ở chỗ X"
 từ một node"                                     ▲
       │                                          │ tạo tự động
       │ chỉ định (hoặc dùng mặc định)            │
       └──────────────────────────────▶  StorageClass
                                         "cách tạo ổ đĩa: loại gì, ở đâu"
```

| Đối tượng | Là gì | Thuộc namespace |
| --- | --- | --- |
| **PersistentVolume (PV)** | Một phần lưu trữ **cụ thể** trong cụm | Không (thuộc cả cụm) |
| **PersistentVolumeClaim (PVC)** | **Yêu cầu** lưu trữ của ứng dụng: bao nhiêu, kiểu truy cập nào | Có |
| **StorageClass** | Cách **tự động tạo** PV khi có PVC (cấp phát động) | Không |

Cách hiểu: PVC là **tờ phiếu yêu cầu**, StorageClass là **nhà cung cấp**, PV là **cái ổ đĩa được giao**. Người viết ứng dụng chỉ viết PVC, không cần biết ổ đĩa thật là gì. Đổi từ kind sang cloud thì PVC giữ nguyên, chỉ StorageClass khác.

Pod dùng PVC giống dùng volume của Docker: khai `volumes:` trỏ tới PVC, rồi `volumeMounts:` gắn vào đường dẫn trong container.

### Vài thông số

| Thông số | Nghĩa |
| --- | --- |
| `accessModes: ReadWriteOnce` (RWO) | Chỉ **một node** gắn để đọc ghi tại một thời điểm. Phổ biến nhất |
| `ReadWriteMany` (RWX) | Nhiều node cùng gắn. Cần loại lưu trữ hỗ trợ (NFS...) |
| `reclaimPolicy: Delete` | Xóa PVC thì PV và **dữ liệu** bị xóa theo |
| `volumeBindingMode: WaitForFirstConsumer` | Chưa tạo ổ cho đến khi có Pod dùng PVC (để tạo ổ đúng node Pod chạy) |

kind có sẵn StorageClass `standard` (mặc định), dùng `rancher.io/local-path`: ổ đĩa là **một thư mục trên node**. Đủ cho học, nhưng dữ liệu gắn chặt vào node đó.

### StatefulSet

Deployment coi các Pod là **giống hệt nhau, thay thế được cho nhau**, tên ngẫu nhiên. Hợp với ứng dụng không giữ dữ liệu (Todo, hello).

Database thì khác: mỗi bản có dữ liệu riêng, cần danh tính ổn định. **StatefulSet** cho:

| | Deployment | StatefulSet |
| --- | --- | --- |
| Tên Pod | `hello-6d4bf98dd5-k766v` (ngẫu nhiên) | `mongo-0`, `mongo-1` (cố định, theo thứ tự) |
| Ổ đĩa | Các Pod dùng chung một PVC (nếu có) | **Mỗi Pod một PVC riêng**, tạo từ `volumeClaimTemplates` |
| Pod bị thay | Pod mới tên mới | Pod mới **cùng tên, gắn lại đúng PVC cũ** |
| Khởi động | Cùng lúc | Lần lượt `0`, `1`, `2`... |
| Tên DNS riêng từng Pod | Không | Có, qua headless Service: `mongo-0.mongo` |

Bài 19 dùng StatefulSet cho Mongo.

## 3. Thực hành

### Bước 1: StorageClass có sẵn

```bash
kubectl get storageclass
```

```text
NAME                 PROVISIONER             RECLAIMPOLICY   VOLUMEBINDINGMODE
standard (default)   rancher.io/local-path   Delete          WaitForFirstConsumer
```

### Bước 2: PVC chờ Pod

Tạo một PVC đứng một mình:

```bash
cat <<'EOF' | kubectl apply -f -
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: cho-pod
spec:
  accessModes: ["ReadWriteOnce"]
  resources:
    requests:
      storage: 10Mi
EOF
kubectl get pvc cho-pod
kubectl describe pvc cho-pod | tail -2
```

```text
NAME      STATUS    VOLUME   CAPACITY   ACCESS MODES   STORAGECLASS
cho-pod   Pending                                      standard

  Normal  WaitForFirstConsumer  ...  waiting for first consumer to be created before binding
```

`Pending` ở đây là **bình thường**: StorageClass chờ có Pod dùng mới tạo ổ (`WaitForFirstConsumer`).

```bash
kubectl delete pvc cho-pod
```

### Bước 3: PVC kèm Pod

[../lab/k8s/17-pvc.yaml](../lab/k8s/17-pvc.yaml) có một PVC `so-ghi` và một Pod `ghi-so`. Mỗi lần khởi động, Pod ghi thêm một dòng vào `/data/so.txt` rồi in cả file:

```yaml
      command: ["sh", "-c", "echo \"Pod $(hostname) khởi động lúc $(date +%T)\" >> /data/so.txt; cat /data/so.txt; sleep 3600"]
      volumeMounts:
        - name: du-lieu
          mountPath: /data          # đường dẫn bên trong container
  volumes:
    - name: du-lieu
      persistentVolumeClaim:
        claimName: so-ghi           # trỏ tới PVC
```

```bash
cd /mnt/data/webnrapp/wso2-lab/hoc/lab/k8s
kubectl apply -f 17-pvc.yaml
kubectl wait --for=condition=Ready pod/ghi-so --timeout=120s
kubectl get pvc,pv
kubectl logs ghi-so
```

```text
NAME                           STATUS   VOLUME                                     CAPACITY   ACCESS MODES   STORAGECLASS
persistentvolumeclaim/so-ghi   Bound    pvc-b015a3c9-195c-425d-8c74-f0413f9b52a6   100Mi      RWO            standard

NAME                                                        CAPACITY   RECLAIM POLICY   STATUS   CLAIM
persistentvolume/pvc-b015a3c9-195c-425d-8c74-f0413f9b52a6   100Mi      Delete           Bound    default/so-ghi

Pod ghi-so khởi động lúc 08:43:59
```

Có Pod dùng, StorageClass **tự tạo** một PV và gắn (`Bound`) với PVC. Bạn không hề viết PV nào.

### Bước 4: Xóa Pod, dữ liệu còn

```bash
kubectl delete pod ghi-so
```

Lệnh này mất khoảng 30 giây. Vì sao? `sh` là PID 1 trong container, không xử lý `SIGTERM` (bài 5), nên Kubernetes chờ hết thời gian ân hạn mặc định 30 giây rồi mới giết.

Tạo lại Pod (PVC vẫn còn):

```bash
kubectl apply -f 17-pvc.yaml
kubectl wait --for=condition=Ready pod/ghi-so --timeout=120s
kubectl logs ghi-so
```

```text
Pod ghi-so khởi động lúc 08:43:59
Pod ghi-so khởi động lúc 08:44:34
```

Dòng thứ nhất do Pod cũ ghi. Dữ liệu sống lâu hơn Pod.

### Bước 5: Dữ liệu thật nằm ở đâu

```bash
kubectl get pv -o jsonpath='{.items[0].spec.hostPath.path}{"\n"}'
```

```text
/var/local-path-provisioner/pvc-b015a3c9-195c-425d-8c74-f0413f9b52a6_default_so-ghi
```

Đó là thư mục **bên trong container node** chạy Pod. Vì vậy Pod luôn được đặt lại đúng node đó. Ở cloud, StorageClass tạo ổ đĩa mạng, Pod chuyển node được.

### Dọn dẹp

```bash
kubectl delete -f 17-pvc.yaml
kubectl get pv
```

Xóa PVC thì PV cũng biến mất (`reclaimPolicy: Delete`), **dữ liệu mất theo**.

## 4. Hay nhầm

| Nhầm | Đúng |
| --- | --- |
| PVC `Pending` là lỗi | Với `WaitForFirstConsumer` thì bình thường cho đến khi có Pod dùng |
| Xóa PVC mà nghĩ dữ liệu còn | Với `reclaimPolicy: Delete`, xóa PVC là xóa dữ liệu |
| Deployment 3 bản cùng dùng một PVC `ReadWriteOnce` | Chỉ một node gắn được. Pod ở node khác kẹt. Database dùng StatefulSet |
| Tự viết PV bằng tay | Thường không cần. StorageClass tạo PV tự động |
| `kubectl delete namespace` để dọn, quên mất PVC ở trong | Xóa namespace là xóa mọi PVC trong đó, tức là xóa dữ liệu |

## 5. Tự kiểm tra

1. PV và PVC khác nhau thế nào? Cái nào thuộc namespace?
2. Vì sao người viết ứng dụng không cần biết ổ đĩa thật là loại gì?
3. Mongo chạy bằng StatefulSet 1 bản. Pod `mongo-0` bị xóa. Pod mới tên gì, dữ liệu có còn không?
4. Vì sao `kubectl delete pod ghi-so` mất 30 giây còn xóa Pod `hello` ở bài 14 lại gần như tức thì?

<details>
<summary>Đáp án</summary>

1. PV là phần lưu trữ cụ thể, thuộc cả cụm. PVC là yêu cầu của ứng dụng, thuộc một namespace, và được gắn (bind) với một PV.
2. Ứng dụng chỉ viết PVC (cần bao nhiêu, kiểu truy cập). StorageClass của từng cụm lo tạo ổ đĩa thật.
3. Vẫn tên `mongo-0`, gắn lại đúng PVC `data-mongo-0` nên dữ liệu còn. (Bài 19 sẽ thử.)
4. `sh` là PID 1 không xử lý `SIGTERM`, Kubernetes phải chờ hết 30 giây. `hello` (Node) có xử lý `SIGTERM` trong `server.js` nên dừng ngay.

</details>

## 6. Đọc tài liệu chính thức

- [Persistent Volumes](https://kubernetes.io/docs/concepts/storage/persistent-volumes/): đọc phần giới thiệu, vòng đời của PV và PVC (provisioning, binding, using, reclaiming) và access modes.
- [StatefulSets](https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/): đọc phần "Using StatefulSets" (khi nào dùng), các thành phần (headless Service, `volumeClaimTemplates`), và danh tính ổn định của Pod.

**Tiếp theo:** [Bài 18: Probe và tài nguyên](18-probe-va-tai-nguyen.md)
