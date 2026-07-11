---
title: "Lab 4 — Chẩn đoán & fix sự cố mô phỏng"
lab: "4"
session: 4
description: "Lời giải chi tiết cho 3 case: service down, OOMKilled và DB too many connections — theo quy trình chẩn đoán 5 bước."
order: 3
---

## Mục tiêu bài lab

Trong lab này bạn sẽ **tự tay chẩn đoán và fix** 3 sự cố kinh điển mà DevOps/SRE gặp gần như hàng tuần:

- **Case A — Service down:** một target Prometheus tự nhiên chuyển `DOWN`, không còn thu thập được metrics.
- **Case B — OOMKilled:** một pod bị Kubernetes "giết" lặp đi lặp lại vì vượt giới hạn RAM.
- **Case C — DB "too many connections":** ứng dụng liên tục báo lỗi không kết nối được database.

Với **mỗi case**, bạn sẽ đi đúng theo quy trình chẩn đoán 5 bước ở dưới. Đây chính là thứ nhà tuyển dụng muốn thấy: không phải "biết fix", mà là **biết fix có phương pháp và giải thích được vì sao**.

> **💡 Vì sao lại tự gieo lỗi rồi tự fix?**
> Bạn không thể học bơi bằng cách đọc sách. Môi trường thật ít khi cho bạn cơ hội "làm hỏng rồi sửa" một cách an toàn. Lab này cố ý tạo ra lỗi trong môi trường sandbox để bạn luyện phản xạ chẩn đoán mà không sợ ảnh hưởng production.

---

## Quy trình chẩn đoán 5 bước (khung xương của mọi case)

Trước khi vào từng case, hãy khắc cốt ghi tâm 5 bước này. Mọi lời giải bên dưới đều bám theo nó:

| Bước | Tên | Câu hỏi cần trả lời | Công cụ |
|---|---|---|---|
| 1 | **Triệu chứng** | Cái gì đang sai? Ai/cái gì báo? | Alert, dashboard, user report |
| 2 | **Thu thập bằng chứng** | Ở đâu? Khi nào? Tại sao? | metrics + logs + events |
| 3 | **Nguyên nhân gốc** | Vì sao lại xảy ra? | Đối chiếu bằng chứng, loại trừ giả thuyết |
| 4 | **Cách fix** | Làm gì để hết lỗi? | restart / sửa config / tăng resource |
| 5 | **Xác nhận** | Đã thật sự hết chưa? | Kiểm lại metrics/logs, không chỉ "cảm giác" |

> **🧠 Mẹo:** Nguyên tắc vàng — **metrics cho biết "ở đâu và khi nào", logs cho biết "tại sao".** Đừng chỉ nhìn một nguồn. Người mới hay dừng ở bước 3 (đoán nguyên nhân) rồi nhảy sang fix mà bỏ qua bước 5 (xác nhận) — đó là lý do lỗi "quay lại" sau 10 phút.

> 📷 **Ảnh đề xuất:** Sơ đồ vòng tròn 5 bước chẩn đoán, mũi tên nối bước 5 quay lại bước 1 (nếu chưa hết lỗi).

---

## Case A — Service down: target Prometheus chuyển DOWN

### A.0 — Cách gieo lỗi (dành cho giảng viên)

Có 2 cách gieo, chọn 1 (hoặc chạy lần lượt cả hai để học viên gặp 2 kiểu nguyên nhân khác nhau):

**Cách 1 — Dừng exporter (mô phỏng service crash):**

```bash
# Giả sử node-exporter đang chạy từ Lab 1
docker stop node-exporter
```

**Cách 2 — Sai config port (mô phỏng lỗi cấu hình):**

Sửa `prometheus.yml`, đổi port đúng `9100` thành port sai `9200`:

```yaml
scrape_configs:
  - job_name: 'node'
    static_configs:
      - targets: ['node-exporter:9200']   # ❌ port sai, đúng phải là 9100
```

Sau đó reload Prometheus:

```bash
# Nếu Prometheus chạy với cờ --web.enable-lifecycle
curl -X POST http://localhost:9090/-/reload
# Hoặc đơn giản: docker restart prometheus
```

> **⚠️ Lưu ý cho giảng viên:** Đừng nói học viên bạn gieo bằng cách nào. Để họ tự tìm ra "đây là service chết" hay "đây là config sai" — đó mới là phần luyện tập giá trị nhất.

---

### A.1 — Triệu chứng

Học viên phát hiện lỗi qua một trong các dấu hiệu:

- Dashboard Grafana có panel bị **"No data"** hoặc đường biểu đồ **đứt/phẳng về 0**.
- Vào Prometheus UI, mục **Status → Targets**, thấy target hiển thị màu đỏ **DOWN**.

> 📷 **Ảnh đề xuất:** Trang `Status → Targets` của Prometheus với một target màu đỏ `DOWN`, cột `Error` hiển thị thông báo lỗi kết nối.

---

### A.2 — Thu thập bằng chứng

**Bằng chứng 1 — Xác nhận trạng thái bằng PromQL.** Vào tab **Graph** của Prometheus, chạy:

```promql
up
```

Kết quả mẫu:

```text
up{instance="node-exporter:9100", job="node"}   0
up{instance="mysql-exporter:9104", job="mysql"} 1
```

`up == 0` nghĩa là Prometheus **không scrape được** target đó ở lần gần nhất.

Lọc riêng các target đang chết:

```promql
up == 0
```

> **💡 Vì sao `up` lại quan trọng?**
> `up` là metric "tự sinh" (synthetic) do chính Prometheus tạo ra sau mỗi lần scrape: `1` = scrape thành công, `0` = thất bại. Nó là "nhịp tim" của mọi target. Nếu chưa biết bắt đầu từ đâu, luôn hỏi `up` trước tiên.

**Bằng chứng 2 — Xem lý do lỗi ngay trên Targets.** Trong **Status → Targets**, cột `Error` thường ghi rõ:

```text
Get "http://node-exporter:9100/metrics": dial tcp 172.18.0.4:9100: connect: connection refused
```

hoặc nếu là lỗi config port sai:

```text
Get "http://node-exporter:9200/metrics": dial tcp 172.18.0.4:9200: connect: connection refused
```

> **🧠 Mẹo:** Từ khóa `connection refused` = "có địa chỉ nhưng không ai nghe ở port đó" → hoặc service chết, hoặc sai port. Khác với `no such host` / `i/o timeout` (= lỗi DNS/mạng). Đọc đúng loại lỗi giúp bạn khoanh vùng nhanh.

**Bằng chứng 3 — Kiểm tra container còn sống không.**

```bash
docker ps -a --filter "name=node-exporter"
```

Kết quả mẫu (nếu bị `docker stop`):

```text
CONTAINER ID   IMAGE               STATUS                     PORTS     NAMES
a1b2c3d4e5f6   prom/node-exporter  Exited (0) 2 minutes ago             node-exporter
```

`Exited` = container đã dừng → đây là nguyên nhân của cách gieo lỗi số 1.

**Bằng chứng 4 — Đọc logs container (nếu container vẫn chạy nhưng lỗi).**

```bash
docker logs node-exporter --tail 50
```

**Bằng chứng 5 — Thử gọi trực tiếp endpoint metrics** để tách bạch "service chết" hay "Prometheus không tới được":

```bash
# Gọi từ máy host
curl -s http://localhost:9100/metrics | head -n 5

# Gọi từ bên trong container Prometheus (test network nội bộ)
docker exec prometheus wget -qO- http://node-exporter:9100/metrics | head -n 5
```

- Nếu `curl` từ host **thành công** nhưng Prometheus vẫn DOWN → vấn đề là **network/DNS giữa container** hoặc **sai port trong config**.
- Nếu `curl` từ host **cũng thất bại** (`connection refused`) → **service thật sự chết**.

> **💡 Vì sao phải test từ 2 nơi?**
> Trong Docker, mỗi container có network riêng. Prometheus gọi target bằng **tên service** (`node-exporter:9100`), không phải `localhost`. Rất nhiều lỗi "DOWN" thực chất là do target và Prometheus **không cùng một Docker network**, chứ service vẫn chạy bình thường. Test từ 2 nơi giúp bạn phân biệt được.

---

### A.3 — Nguyên nhân gốc

Dựa vào bằng chứng, chốt 1 trong 2:

| Bằng chứng | Nguyên nhân gốc |
|---|---|
| `docker ps -a` → `Exited`; `curl` host thất bại | **Exporter đã dừng/crash** (cách gieo 1) |
| Container `Up`; `curl` host thành công; config ghi port `9200` | **Sai port trong `prometheus.yml`** (cách gieo 2) |

---

### A.4 — Cách fix

**Nếu exporter chết** → khởi động lại:

```bash
docker start node-exporter
# hoặc nếu container đã bị xóa:
docker run -d --name node-exporter -p 9100:9100 --network monitoring prom/node-exporter
```

**Nếu sai config port** → sửa `prometheus.yml` về đúng port và reload:

```yaml
scrape_configs:
  - job_name: 'node'
    static_configs:
      - targets: ['node-exporter:9100']   # ✅ đã sửa về đúng
```

```bash
curl -X POST http://localhost:9090/-/reload
# hoặc: docker restart prometheus
```

> **⚠️ Lưu ý:** Sau khi sửa `prometheus.yml`, **bắt buộc phải reload** — Prometheus không tự đọc lại file config. Nếu quên bước này, bạn sẽ tưởng "sửa rồi mà vẫn DOWN" và đi lạc hướng cả 10 phút.

---

### A.5 — Xác nhận

1. Vào **Status → Targets** → target chuyển **xanh UP**.
2. Chạy lại query để chắc chắn:

```promql
up == 1
```

Kết quả mong đợi: target vừa fix nay trả về `1`.

3. Quay lại Grafana → panel đã có dữ liệu trở lại (không còn "No data").

> **💡 Vì sao không dừng ở bước "thấy màu xanh"?**
> Prometheus scrape theo `scrape_interval` (ví dụ 15s). Ngay sau khi fix, có thể mất 1–2 chu kỳ để `up` chuyển sang `1`. Hãy đợi và refresh, đừng kết luận vội. Xác nhận bằng **cả UI lẫn query** mới chắc chắn.

---

## Case B — OOMKilled: pod bị kill do vượt memory limit

### B.0 — Cách gieo lỗi (dành cho giảng viên)

Tạo một Deployment với `resources.limits.memory` cố tình **đặt thấp**, chạy một app cố tình **ngốn RAM**. File `oom-demo.yaml`:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: memory-hog
spec:
  replicas: 1
  selector:
    matchLabels:
      app: memory-hog
  template:
    metadata:
      labels:
        app: memory-hog
    spec:
      containers:
        - name: hog
          image: polinux/stress          # image có sẵn công cụ 'stress'
          resources:
            limits:
              memory: "64Mi"             # ❌ giới hạn RẤT thấp để dễ OOM
            requests:
              memory: "32Mi"
          command: ["stress"]
          # Cố xin 150MB trong khi limit chỉ 64MB -> chắc chắn OOMKilled
          args: ["--vm", "1", "--vm-bytes", "150M", "--vm-hang", "1"]
```

```bash
kubectl apply -f oom-demo.yaml
```

Chờ khoảng 15–30 giây rồi để học viên bắt đầu chẩn đoán.

> **🧠 Mẹo cho giảng viên:** `polinux/stress` là image nhẹ, chuyên để test tải. Tham số `--vm-bytes 150M` với `limit 64Mi` đảm bảo pod bị kill gần như ngay lập tức và lặp lại (`CrashLoopBackOff`), rất trực quan cho học viên.

---

### B.1 — Triệu chứng

- `kubectl get pods` thấy pod **restart liên tục**, cột `RESTARTS` tăng dần, `STATUS` là `CrashLoopBackOff` hoặc thoáng qua `OOMKilled`.

```bash
kubectl get pods
```

```text
NAME                          READY   STATUS             RESTARTS      AGE
memory-hog-7c9f8d6b5-abcde    0/1     CrashLoopBackOff   4 (20s ago)   2m
```

> 📷 **Ảnh đề xuất:** Output `kubectl get pods` với cột `RESTARTS` số lớn và `STATUS = CrashLoopBackOff`, khoanh đỏ hai cột này.

---

### B.2 — Thu thập bằng chứng

**Bằng chứng 1 — `kubectl describe pod` (quan trọng nhất).**

```bash
kubectl describe pod memory-hog-7c9f8d6b5-abcde
```

Tìm phần `Last State` và `Events`:

```text
    State:          Waiting
      Reason:       CrashLoopBackOff
    Last State:     Terminated
      Reason:       OOMKilled          <-- BẰNG CHỨNG VÀNG
      Exit Code:    137                <-- 137 = 128 + 9 (SIGKILL)
      Started:      Sat, 12 Jul 2026 14:03:10 +0700
      Finished:     Sat, 12 Jul 2026 14:03:11 +0700
    Restart Count:  4
...
Events:
  Type     Reason     Age                 From     Message
  ----     ------     ----                ----     -------
  Warning  BackOff    10s (x8 over 2m)    kubelet  Back-off restarting failed container
```

> **💡 Vì sao `Reason: OOMKilled` và `Exit Code: 137` lại là "bằng chứng vàng"?**
> Khi container vượt `memory limit`, kernel Linux (OOM killer) gửi tín hiệu `SIGKILL` (số 9) để giết tiến trình. Mã thoát khi bị kill bởi tín hiệu `N` là `128 + N` → `128 + 9 = 137`. Vì vậy **Exit Code 137 gần như luôn đồng nghĩa OOM**. Đây là dấu hiệu bạn phải nhận ra ngay khi nhìn `describe`.

**Bằng chứng 2 — Dashboard RAM / `kubectl top`.** Nếu pod sống đủ lâu, xem mức tiêu thụ:

```bash
kubectl top pod
```

```text
NAME                          CPU(cores)   MEMORY(bytes)
memory-hog-7c9f8d6b5-abcde    2m           63Mi          # sát trần 64Mi rồi bị kill
```

> **⚠️ Lưu ý:** `kubectl top` cần **Metrics Server** được cài trong cluster. Nếu báo `error: Metrics API not available`, hãy dựa vào `describe` (đã đủ kết luận) hoặc dashboard Grafana có metric `container_memory_working_set_bytes` từ cAdvisor.

**Bằng chứng 3 — Đối chiếu trên Grafana (nếu có).** Query mẫu so sánh mức dùng với limit:

```promql
# RAM đang dùng của container
container_memory_working_set_bytes{pod=~"memory-hog.*"}

# So với limit đã đặt
kube_pod_container_resource_limits{pod=~"memory-hog.*", resource="memory"}
```

Bạn sẽ thấy đường "đang dùng" chạm trần "limit" đúng thời điểm pod bị kill.

> 📷 **Ảnh đề xuất:** Panel Grafana chồng 2 đường: memory usage (răng cưa tăng lên rồi rơi về 0 mỗi lần restart) và đường limit nằm ngang — điểm chạm trần trùng với lúc pod chết.

---

### B.3 — Nguyên nhân gốc

Có 2 nhóm nguyên nhân, cần phân biệt để fix đúng:

| Tình huống | Nguyên nhân gốc | Hướng fix đúng |
|---|---|---|
| App thực sự cần nhiều RAM hơn, limit đặt quá thấp | **Limit không đủ** | Tăng `limits.memory` |
| App bị **rò rỉ bộ nhớ** (memory leak), dùng tăng vô hạn | **Bug trong app** | Sửa app, không chỉ tăng limit |

> **💡 Vì sao phải phân biệt?**
> Nếu app có **memory leak** mà bạn chỉ tăng limit, bạn chỉ **trì hoãn** cái chết — vài giờ sau nó lại OOM ở mức cao hơn. Cách nhận biết: nếu RAM tăng **đơn điệu không bao giờ giảm** kể cả khi tải thấp → nghi leak. Nếu RAM cao vì tải thật (nhiều request) → là thiếu tài nguyên. Trong lab này, app `stress` cố xin 150M > limit 64M, nên đây là **case "limit không đủ"**.

---

### B.4 — Cách fix

**Fix cho lab (tăng limit cho đủ):** sửa `oom-demo.yaml`:

```yaml
          resources:
            requests:
              memory: "128Mi"    # đặt request hợp lý để scheduler xếp đúng chỗ
            limits:
              memory: "256Mi"    # ✅ đủ cho app cần ~150M
```

```bash
kubectl apply -f oom-demo.yaml
```

**Nếu nguyên nhân là app leak** (ngoài phạm vi lab, nhưng cần biết): sửa code rò rỉ (đóng connection/file, giải phóng buffer), hoặc đặt giới hạn hợp lý ở tầng ứng dụng (ví dụ `-Xmx` cho JVM).

> **🧠 Mẹo — luôn đặt cả `requests` và `limits`:**
> - `requests` = mức RAM Kubernetes **đảm bảo** dành cho pod, dùng để **xếp lịch** (scheduling).
> - `limits` = **trần** cứng; vượt là bị OOMKilled.
> Đặt `requests` quá thấp so với nhu cầu thật khiến scheduler nhồi nhiều pod lên một node rồi cả node "ngộp" → OOM hàng loạt. Đặt hai giá trị sát với thực tế đo được (từ `kubectl top`/Grafana) là thói quen tốt.

---

### B.5 — Xác nhận

```bash
kubectl get pods
```

```text
NAME                          READY   STATUS    RESTARTS   AGE
memory-hog-6d4c7b9a8-fghij    1/1     Running   0          90s
```

- `STATUS = Running`, `RESTARTS = 0` và **không tăng thêm** sau vài phút.
- `kubectl describe pod` không còn `Last State: OOMKilled`.
- Trên Grafana, đường RAM ổn định **dưới** đường limit, không còn răng cưa rơi về 0.

> **⚠️ Lưu ý:** Đợi ít nhất 3–5 phút và refresh vài lần. OOM đôi khi xảy ra theo chu kỳ (khi có tải). "0 restart trong 30 giây" chưa đủ để tuyên bố chiến thắng.

---

## Case C — DB connection "too many connections"

### C.0 — Cách gieo lỗi (dành cho giảng viên)

**Bước 1 — Đặt `max_connections` thấp** cho MySQL. Với container MySQL:

```bash
docker run -d --name mysql-demo \
  -e MYSQL_ROOT_PASSWORD=root \
  -e MYSQL_DATABASE=appdb \
  -p 3306:3306 \
  mysql:8.0 --max-connections=5      # ❌ chỉ cho phép 5 kết nối
```

**Bước 2 — Cho app mở nhiều kết nối** vượt quá 5 (ví dụ connection pool đặt `pool_size=20`, hoặc chạy nhiều instance app). Một cách gieo nhanh bằng script mở đồng thời nhiều kết nối và giữ nguyên:

```bash
# Mở 10 kết nối cùng lúc và giữ chúng bằng SLEEP -> vượt trần 5
for i in $(seq 1 10); do
  docker exec -d mysql-demo mysql -uroot -proot -e "SELECT SLEEP(300);"
done
```

Sau đó app mới cố kết nối sẽ bị từ chối.

> **⚠️ Lưu ý cho giảng viên:** `--max-connections=5` là mức cực thấp phi thực tế, cố ý để lỗi xảy ra ngay. Production thường là hàng trăm/nghìn. Nhấn mạnh với học viên rằng vấn đề **bản chất** là "cung (max_connections) < cầu (số kết nối app mở)", giá trị cụ thể chỉ là minh họa.

---

### C.1 — Triệu chứng

App liên tục lỗi, log ứng dụng in ra:

```text
ERROR: (1040, 'Too many connections')
django.db.utils.OperationalError: (1040, 'Too many connections')
```

hoặc phía Java:

```text
com.mysql.cj.jdbc.exceptions.CommunicationsException:
  Data source rejected establishment of connection: Too many connections
```

Người dùng cuối thấy trang lỗi 500, hoặc request treo/timeout.

> 📷 **Ảnh đề xuất:** Log ứng dụng cuộn nhanh với nhiều dòng đỏ `1040 Too many connections` lặp lại.

---

### C.2 — Thu thập bằng chứng

**Bằng chứng 1 — Đọc app logs** để lấy mã lỗi chính xác:

```bash
docker logs my-app --tail 100 | grep -i "too many"
```

Mã `1040` của MySQL nói rõ: **số kết nối đồng thời đã chạm trần `max_connections`.**

**Bằng chứng 2 — Đối chiếu metric từ DB exporter (mấu chốt của lab).** Đây là lúc monitoring phát huy tác dụng. Vào Prometheus/Grafana chạy:

```promql
# Số kết nối đang mở tại thời điểm hiện tại
mysql_global_status_threads_connected

# Trần tối đa cho phép
mysql_global_variables_max_connections
```

Kết quả mẫu:

```text
mysql_global_status_threads_connected   5
mysql_global_variables_max_connections  5
```

Đặt cạnh nhau bằng một query "tỉ lệ sử dụng":

```promql
mysql_global_status_threads_connected
  / mysql_global_variables_max_connections
```

Nếu tỉ lệ này **= 1 (100%)** hoặc sát 1 → pool kết nối đã cạn, mọi kết nối mới bị từ chối.

> **💡 Vì sao đối chiếu 2 metric này lại "chốt hạ" được nguyên nhân?**
> Log chỉ cho biết "có lỗi too many connections". Nhưng **hai metric này chứng minh bằng số**: `threads_connected` (đang dùng) đã bằng `max_connections` (trần). Đây là bằng chứng định lượng, không thể chối cãi, và còn cho bạn thấy **xu hướng theo thời gian** — lỗi bùng lúc nào, có phải giờ cao điểm không.

> 📷 **Ảnh đề xuất:** Panel Grafana có 2 đường: `threads_connected` (răng cưa tăng dần) chạm và dính vào đường ngang `max_connections`, vùng chạm trần được tô đỏ.

**Bằng chứng 3 — Xem trực tiếp trong MySQL** (nếu vào được bằng 1 kết nối còn sót, hoặc bằng tài khoản có `CONNECTION_ADMIN` được ưu tiên 1 slot dự phòng):

```bash
docker exec -it mysql-demo mysql -uroot -proot -e "SHOW STATUS LIKE 'Threads_connected'; SHOW VARIABLES LIKE 'max_connections'; SHOW PROCESSLIST;"
```

```text
+-------------------+-------+
| Variable_name     | Value |
+-------------------+-------+
| Threads_connected | 5     |
+-------------------+-------+
+-----------------+-------+
| Variable_name   | Value |
+-----------------+-------+
| max_connections | 5     |
+-----------------+-------+
```

`SHOW PROCESSLIST` giúp thấy **ai đang giữ kết nối** (nhiều dòng `SLEEP` treo lâu = dấu hiệu connection leak hoặc pool không nhả).

> **🧠 Mẹo:** MySQL giữ sẵn **1 slot phụ** riêng cho user có quyền `SUPER`/`CONNECTION_ADMIN`, chính là để admin còn "chui vào" xử lý khi hết connection. Nếu bạn cũng không vào được, hãy dùng đúng tài khoản root/admin.

---

### C.3 — Nguyên nhân gốc

Đối chiếu bằng chứng, xác định 1 trong 3 nhóm (thường gặp theo thứ tự này):

| Dấu hiệu | Nguyên nhân gốc | Hướng fix |
|---|---|---|
| `max_connections` đặt quá thấp so với nhu cầu bình thường | **Trần cấu hình thấp** | Tăng `max_connections` |
| Nhiều app/instance × pool lớn > trần | **Pool phía app quá lớn** | Giảm `pool_size` mỗi app |
| `PROCESSLIST` đầy kết nối `Sleep` treo rất lâu | **Connection leak** (app không đóng kết nối) | Sửa code: đóng/nhả kết nối |

> **💡 Vì sao không phải lúc nào cũng "cứ tăng max_connections là xong"?**
> Mỗi kết nối MySQL tốn RAM (buffer riêng). Tăng `max_connections` vô tội vạ có thể làm **DB hết RAM → OOM** (đúng như Case B!). Nếu gốc rễ là **app leak connection**, tăng trần chỉ khiến DB sập muộn hơn với hậu quả nặng hơn. Luôn hỏi: "cầu tăng là do tải thật, hay do app xài ẩu?"

---

### C.4 — Cách fix

**Hướng 1 — Tăng `max_connections`** (khi trần thật sự quá thấp cho nhu cầu bình thường):

```sql
-- Tạm thời (mất khi restart DB), có hiệu lực ngay:
SET GLOBAL max_connections = 200;
```

```bash
docker exec -it mysql-demo mysql -uroot -proot -e "SET GLOBAL max_connections = 200;"
```

Để **bền vững**, đặt trong `my.cnf`:

```ini
[mysqld]
max_connections = 200
```

**Hướng 2 — Giảm connection pool phía app** (khi nhiều app nhân với pool lớn vượt trần). Ví dụ cấu hình pool:

```yaml
# Ví dụ cấu hình pool (SQLAlchemy / HikariCP / ...)
pool_size: 10          # từ 20 giảm còn 10
max_overflow: 5
pool_timeout: 30
pool_recycle: 1800     # tái tạo kết nối cũ, tránh giữ mãi
```

> **🧠 Công thức thô để ước lượng:** `tổng kết nối tối đa ≈ số instance app × (pool_size + max_overflow)`. Con số này phải **nhỏ hơn** `max_connections` của DB, chừa dư một phần cho admin và các job khác.

**Hướng 3 — Sửa connection leak** (khi `PROCESSLIST` đầy kết nối `Sleep` treo): đảm bảo code **luôn đóng** kết nối (dùng `try/finally`, context manager `with`, hoặc để framework/pool quản lý), tránh mở kết nối trong vòng lặp mà quên nhả.

---

### C.5 — Xác nhận

1. Không còn dòng `1040 Too many connections` mới trong app logs:

```bash
docker logs my-app --tail 50 | grep -i "too many" || echo "Sạch — không còn lỗi"
```

2. Metric trở lại vùng an toàn — `threads_connected` **thấp hơn hẳn** `max_connections`:

```promql
mysql_global_status_threads_connected
  / mysql_global_variables_max_connections
```

Kỳ vọng tỉ lệ này ổn định ở mức thấp (ví dụ < 0.7), không còn dính trần.

3. App phục vụ request bình thường trở lại (không còn 500/timeout).

> **⚠️ Lưu ý:** Nếu bạn dọn lỗi bằng cách giết các kết nối `SLEEP` (`KILL <id>`) mà **không** sửa gốc (trần thấp / pool to / leak), lỗi sẽ quay lại ở lần cao điểm sau. Xác nhận thật = **theo dõi metric qua một chu kỳ tải**, không chỉ ngay sau khi fix.

---

## Dùng AI hỗ trợ troubleshooting

AI rất mạnh ở bước **đọc bằng chứng và gợi ý giả thuyết**, nhưng bạn vẫn là người kiểm chứng và quyết định. Cách dùng hiệu quả: **paste log + describe/metric thật vào**, đừng hỏi chung chung.

**Prompt mẫu cho Case B (OOMKilled):**

```text
Đây là log và mô tả pod đang lỗi. Hãy nêu 3 nguyên nhân khả dĩ nhất,
mỗi nguyên nhân kèm 1 lệnh để kiểm chứng, và đề xuất cách fix an toàn.

--- kubectl describe pod ---
<paste toàn bộ output describe, đặc biệt phần Last State và Events>

--- kubectl logs (previous) ---
<paste output: kubectl logs <pod> --previous --tail 100>
```

**Prompt mẫu cho Case C (DB):**

```text
App báo lỗi "1040 Too many connections". Đây là log app và số liệu metric.
Giải thích nguyên nhân gốc có thể, phân biệt 3 khả năng (trần thấp / pool to /
connection leak), và với mỗi khả năng cho lệnh kiểm chứng.

--- app logs ---
<paste log lỗi>

--- metrics ---
mysql_global_status_threads_connected = 5
mysql_global_variables_max_connections = 5

--- SHOW PROCESSLIST ---
<paste output>
```

> **⚠️ Lưu ý khi dùng AI:**
> - **Không paste dữ liệu nhạy cảm**: mật khẩu, connection string thật, token, IP nội bộ, tên khách hàng. Che (`redact`) trước khi gửi.
> - AI có thể **đoán sai** hoặc bịa lệnh không tồn tại. Luôn **tự chạy lệnh kiểm chứng** trước khi tin.
> - Dùng AI để **tăng tốc bước 2–3** (thu thập & giả thuyết), không thay bạn ở bước 5 (xác nhận). Kết luận phải dựa trên metric/log thật.

---

## Bảng tổng hợp: Lỗi → Nguyên nhân → Lệnh chẩn đoán → Fix

| Triệu chứng | Nguyên nhân thường gặp | Lệnh chẩn đoán chính | Cách fix |
|---|---|---|---|
| Target Prometheus **DOWN** | Exporter chết / sai port / khác network | `up == 0`; `docker ps -a`; `docker logs`; `curl .../metrics` | `docker start`; sửa port trong `prometheus.yml` + reload |
| Pod **CrashLoopBackOff / OOMKilled** | Limit RAM thấp / app leak | `kubectl describe pod` (Last State: OOMKilled, Exit 137); `kubectl top pod` | Tăng `limits.memory` + đặt `requests`; sửa leak |
| App **1040 Too many connections** | `max_connections` thấp / pool to / connection leak | app logs; `mysql_global_status_threads_connected` vs `..._max_connections`; `SHOW PROCESSLIST` | Tăng `max_connections`; giảm `pool_size`; sửa code đóng kết nối |
| Pod **ImagePullBackOff** | Sai tên image/tag, thiếu credential registry | `kubectl describe pod` (Events) | Sửa image/tag; thêm imagePullSecret |
| Pod **Pending** | Thiếu tài nguyên node / không xếp được lịch | `kubectl describe pod`; `kubectl top node` | Thêm node / giảm requests |
| Node **disk full** | Log/image tích tụ | `df -h`; `docker system df` | Dọn log; `docker system prune` |

> **🧠 Mẹo ghi nhớ:** Ba con số cần thuộc nằm lòng — **`up == 0`** (target chết), **Exit Code `137`** (OOM), **error `1040`** (hết connection MySQL). Nhìn thấy chúng là bạn khoanh vùng được nguyên nhân trong vài giây.

---

## Checklist nghiệm thu (trình bày đúng mạch chẩn đoán)

Với **mỗi case**, học viên trình bày đủ 5 phần thì mới đạt:

- [ ] **Case A — Service down**
  - [ ] Chỉ ra triệu chứng (Targets DOWN / panel No data).
  - [ ] Trưng bằng chứng: `up == 0`, output `docker ps -a` / `docker logs`, kết quả `curl` endpoint.
  - [ ] Nêu đúng nguyên nhân gốc (exporter chết **hoặc** sai port/network).
  - [ ] Thực hiện fix tương ứng và **reload** Prometheus nếu sửa config.
  - [ ] Xác nhận `up == 1` + panel Grafana có dữ liệu lại.
- [ ] **Case B — OOMKilled**
  - [ ] Chỉ ra triệu chứng (`CrashLoopBackOff`, RESTARTS tăng).
  - [ ] Trưng bằng chứng: `kubectl describe` với `Reason: OOMKilled` + `Exit Code: 137`, `kubectl top` / dashboard RAM.
  - [ ] Phân biệt được "limit thấp" vs "app leak".
  - [ ] Fix: tăng `limits.memory` (và đặt `requests`).
  - [ ] Xác nhận `Running`, `RESTARTS = 0` ổn định, RAM dưới limit.
- [ ] **Case C — Too many connections**
  - [ ] Chỉ ra triệu chứng (app log `1040`).
  - [ ] Trưng bằng chứng: đối chiếu `mysql_global_status_threads_connected` vs `mysql_global_variables_max_connections`, `SHOW PROCESSLIST`.
  - [ ] Xác định nguyên nhân trong 3 nhóm (trần / pool / leak).
  - [ ] Fix đúng nhóm nguyên nhân (không "cứ tăng trần").
  - [ ] Xác nhận log sạch + tỉ lệ connection về vùng an toàn.
- [ ] **Chung**
  - [ ] Mỗi case đi đủ **5 bước**: Triệu chứng → Bằng chứng → Nguyên nhân gốc → Fix → Xác nhận.
  - [ ] Có dùng AI ít nhất 1 lần (paste log/describe) và **tự kiểm chứng** lại gợi ý.
  - [ ] Hoàn thành ≥ 2/3 case (theo tiêu chí nghiệm thu buổi học).

> **💡 Vì sao checklist bắt buộc đủ 5 bước?**
> Nhà tuyển dụng và đồng đội không đánh giá bạn qua việc "may mắn fix được", mà qua việc bạn **giải thích được vì sao lỗi xảy ra và vì sao cách fix của bạn là đúng**. Một quy trình chẩn đoán rõ ràng, lặp lại được chính là dấu hiệu của một SRE/DevOps trưởng thành.
