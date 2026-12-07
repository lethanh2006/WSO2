# Bài 10: Vì sao cần Kubernetes

> **Dựa trên tài liệu chính thức:** [Overview](https://kubernetes.io/docs/concepts/overview/), [Controllers](https://kubernetes.io/docs/concepts/architecture/controller/)
> **Thời gian:** 20 phút. **Cần biết trước:** cả phần 1, đặc biệt [Bài 9](../docker/09-docker-compose.md).

## Mục tiêu

Sau bài này bạn:
- biết Compose thiếu gì khi chạy ứng dụng thật;
- hiểu ý tưởng cốt lõi của Kubernetes: **trạng thái mong muốn** và **vòng lặp điều khiển**;
- biết Kubernetes **không** làm gì;
- quyết định được khi nào cần Kubernetes, khi nào Compose là đủ.

Bài này không có thực hành. Nó là cái khung để các bài sau có chỗ bám.

## 1. Vấn đề

Compose rất tốt cho một máy. Nhưng giả sử Todo chạy thật cho người dùng:

| Tình huống | Compose làm được không |
| --- | --- |
| Tiến trình Todo chết | Được, nếu khai `restart:` |
| Todo **vẫn chạy nhưng treo**, không trả lời request | Không. Container vẫn "Up" |
| Một bản Todo không chịu nổi tải, cần chạy 5 bản và chia đều request | Rất hạn chế |
| Lên phiên bản mới **không gián đoạn**, lỗi thì quay lại bản cũ | Không có sẵn |
| Tải tăng thì tự thêm bản, tải giảm thì bớt | Không |
| Máy chủ hỏng | Mọi thứ chết theo. Compose chỉ biết một máy |
| Chạy trên 10 máy, tự chọn máy còn trống RAM để đặt container | Không |

Kubernetes (viết tắt **K8s**: chữ K, 8 chữ cái ở giữa, chữ s) giải quyết những việc này.

## 2. Khái niệm

### Kubernetes là gì

Theo tài liệu chính thức: Kubernetes là một nền tảng mã nguồn mở, di động, mở rộng được, để **quản lý các ứng dụng chạy bằng container**.

Những gì nó mang lại (theo trang Overview):

| Tính năng | Nghĩa | Học ở |
| --- | --- | --- |
| Tự phục hồi (self-healing) | Container chết thì chạy lại, Pod hỏng thì thay, chưa sẵn sàng thì chưa cho nhận request | bài 14, 18 |
| Tìm dịch vụ và chia tải | Mỗi nhóm container có một tên DNS và một địa chỉ cố định, request được chia đều | bài 15 |
| Cập nhật dần và quay lại | Lên phiên bản mới từng phần, lỗi thì quay lại | bài 14 |
| Quản lý cấu hình và bí mật | Đổi cấu hình không cần build lại image | bài 16 |
| Quản lý lưu trữ | Tự gắn ổ đĩa cho container | bài 17 |
| Xếp container vào máy hợp lý | Dựa vào lượng CPU/RAM mỗi container khai báo | bài 18 |
| Co giãn theo chiều ngang | Thêm bớt số bản chạy | bài 14 |

### Kubernetes KHÔNG làm gì

Cũng theo trang Overview, Kubernetes:
- **không build mã nguồn** của bạn. Image vẫn build bằng Docker như phần 1;
- **không cung cấp sẵn database, message queue**... Bạn tự chạy chúng như mọi ứng dụng khác;
- không phải một nền tảng "đẩy code lên là chạy" (PaaS) hoàn chỉnh.

### Ý tưởng cốt lõi: trạng thái mong muốn

Đây là ý quan trọng nhất của cả phần 2.

**Cách ra lệnh** (như `docker run`):

```text
"Chạy container A."  "Chạy container B."  "Chạy container C."
→ Ba container chạy. Một cái chết thì... nó chết. Không ai nhớ bạn muốn có ba.
```

**Cách khai báo** (Kubernetes):

```text
"Tôi muốn LUÔN có 3 bản Todo đang khỏe."
→ Kubernetes ghi nhớ điều này và liên tục làm cho thực tế đúng như vậy.
```

Bạn không nói **làm gì**. Bạn nói **muốn có gì**. Kubernetes tự tìm cách đạt được và giữ nó.

### Vòng lặp điều khiển (control loop)

Tài liệu chính thức so sánh với **máy điều hòa có bộ điều nhiệt**:
- Bạn đặt 25°C: đó là **trạng thái mong muốn** (desired state).
- Phòng đang 28°C: đó là **trạng thái hiện tại** (current state).
- Bộ điều nhiệt liên tục so sánh hai con số và bật/tắt máy lạnh để kéo nhiệt độ phòng về 25°C.

Trong Kubernetes, những "bộ điều nhiệt" đó gọi là **controller**. Mỗi controller lo một loại việc, và chạy mãi một vòng lặp:

```text
        ┌──────────────────────────────────────────┐
        ▼                                          │
  Quan sát thực tế ──▶ So với mong muốn ──▶ Hành động để kéo thực tế về
  (đang có 2 Pod)      (muốn 3 Pod)         (tạo thêm 1 Pod)
```

Hệ quả: bạn xóa một Pod, controller thấy "còn 2, muốn 3" và tạo Pod mới. Không ai phải gõ lệnh. Bài 14 bạn sẽ tự thấy.

Tài liệu cũng nói cụm có thể **không bao giờ đứng yên** ở trạng thái mong muốn, vì luôn có thứ thay đổi (máy hỏng, Pod chết). Không sao, miễn là controller vẫn chạy và liên tục sửa.

Compose cũng có một chút ý tưởng này (`docker compose up -d` so file với thực tế), nhưng **chỉ khi bạn gõ lệnh**. Kubernetes làm việc đó **liên tục**.

### Khi nào cần Kubernetes

| Tình huống | Nên dùng |
| --- | --- |
| Dev trên laptop, một máy, vài service | Compose |
| Lab WSO2 này | Compose |
| Production nhiều service, cần không gián đoạn, nhiều bản, nhiều máy | Kubernetes |
| Học để chuẩn bị cho production | Kubernetes trên kind (phần 2 này) |

Kubernetes không miễn phí: cụm học 3 node của khóa này tốn khoảng 1,4 GB RAM khi chạy bài tổng hợp, chưa tính ứng dụng. Cụm `nrapp` lúc nghỉ khoảng 1,8 GB.

## 3. Hay nhầm

- **"Kubernetes thay thế Docker."** Không hẳn. Bạn vẫn build image bằng Docker. Kubernetes chạy image đó (bằng `containerd`, bài 11).
- **"Kubernetes làm ứng dụng nhanh hơn."** Không. Nó làm ứng dụng **bền hơn** và dễ vận hành hơn ở quy mô lớn.
- **"Học Kubernetes là học thuộc lệnh `kubectl`."** Không. Học Kubernetes là hiểu các **đối tượng** (Pod, Deployment, Service...) và cách controller giữ chúng. Lệnh chỉ là công cụ.

## 4. Tự kiểm tra

1. Nêu hai việc Kubernetes làm được mà Compose không làm được.
2. "Trạng thái mong muốn" và "trạng thái hiện tại" là gì? Ai kéo cái này về cái kia?
3. Bạn chạy 3 container bằng `docker run`. Một cái chết. Chuyện gì xảy ra? Nếu khai "muốn 3 bản" trong Kubernetes thì sao?
4. Kubernetes có build image từ Dockerfile cho bạn không?

<details>
<summary>Đáp án</summary>

1. Ví dụ: thay container còn sống nhưng treo; cập nhật dần không gián đoạn và quay lại; chạy trên nhiều máy; tự co giãn theo tải.
2. Mong muốn: điều bạn khai báo (vd 3 bản). Hiện tại: điều đang thực sự có. Các controller liên tục so sánh và hành động để kéo hiện tại về mong muốn.
3. `docker run`: còn 2, không ai làm gì (trừ khi có restart policy, và chỉ với đúng container đó trên đúng máy đó). Kubernetes: controller thấy còn 2, tạo thêm 1.
4. Không. Bạn build image (bằng Docker hoặc công cụ khác), đưa lên registry hoặc nạp vào cụm, rồi Kubernetes chạy nó.

</details>

## 5. Đọc tài liệu chính thức

- [Overview](https://kubernetes.io/docs/concepts/overview/): đọc hết, đặc biệt phần "Why you need Kubernetes" và "What Kubernetes is not".
- [Controllers](https://kubernetes.io/docs/concepts/architecture/controller/): đọc phần đầu (ví dụ bộ điều nhiệt và vòng lặp điều khiển). Phần sau nói chi tiết cách controller làm việc, đọc lại sau bài 14.

**Tiếp theo:** [Bài 11: Kiến trúc cụm và dựng cụm bằng kind](11-kien-truc-cum-va-kind.md)
