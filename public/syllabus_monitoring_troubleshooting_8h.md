# Syllabus — Monitoring, Troubleshooting & Test Integration (k8s / Infra)

**Thời lượng:** 1 buổi / 8 giờ (480 phút, đã gồm nghỉ giải lao)
**Hình thức:** Lý thuyết ngắn + Demo + Lab thực hành (hands-on)
**Đối tượng:** DevOps / SRE / Developer mới làm quen observability & CI/CD testing
**Số session:** 5

---

## 1. Mục tiêu buổi học (Learning Outcomes)

Sau buổi học, học viên có thể:

1. Hiểu bức tranh tổng thể về **Observability** (Metrics – Logs – Traces) và vai trò của từng nhóm tool giám sát k8s/infra.
2. **Cài đặt & cấu hình** Prometheus + các Exporter (Node Exporter, Database Exporter) để thu thập metrics.
3. Viết được **PromQL** cơ bản → nâng cao và **xây dựng Dashboard** trực quan trên Grafana.
4. **Troubleshoot** sự cố hạ tầng/dịch vụ: đọc logs, khoanh vùng lỗi, áp dụng quy trình chẩn đoán và fix cơ bản.
5. **Tích hợp test tự động** (Selenium / JUnit / pytest) vào pipeline Jenkins và xử lý khi test fail.
6. Biết cách dùng **AI (trợ lý)** để giải thích PromQL phức tạp, sinh test case, và tăng tốc troubleshooting.

---

## 2. Yêu cầu chuẩn bị trước (Prerequisites & Setup)

Học viên cần chuẩn bị **trước buổi học** để không mất thời gian cài đặt:

| Hạng mục | Yêu cầu |
|---|---|
| Máy | RAM ≥ 8GB, còn trống ≥ 15GB disk |
| Phần mềm | Docker + Docker Compose, `kubectl`, Git, VS Code (hoặc IDE tuỳ chọn) |
| Cluster (tuỳ chọn) | `kind`/`minikube` hoặc Docker Desktop bật Kubernetes |
| Tài khoản | Truy cập Jenkins (lab dùng chung hoặc Jenkins chạy container) |
| Kiến thức nền | Command line cơ bản, khái niệm container, HTTP/port |

> **Gợi ý giảng viên:** chuẩn bị sẵn 1 repo `docker-compose.yml` gồm Prometheus, Grafana, Node Exporter, một service demo + DB exporter để học viên `clone` và `up` ngay.

---

## 3. Timeline tổng quan (8 giờ)

| Thời gian | Session | Nội dung | Loại |
|---|---|---|---|
| 08:30 – 09:30 (60') | **Session 1** | Tổng quan Observability & bộ công cụ Monitoring k8s/Infra | Lý thuyết + Demo |
| 09:30 – 11:00 (90') | **Session 2** | Prometheus + Exporters: cài đặt & scrape metrics | Lý thuyết + **Lab 1 & 2** |
| 11:00 – 11:10 | ☕ | Nghỉ giải lao | |
| 11:10 – 12:30 (80') | **Session 3** | Grafana + PromQL: query & build dashboard | Demo + **Lab 3** |
| 12:30 – 13:30 | 🍽️ | Nghỉ trưa | |
| 13:30 – 15:00 (90') | **Session 4** | Troubleshooting, đọc logs & fix cơ bản (k8s/infra) | Demo + **Lab 4** |
| 15:00 – 15:10 | ☕ | Nghỉ giải lao | |
| 15:10 – 16:40 (90') | **Session 5** | Tích hợp Test tự động vào Jenkins (Selenium/JUnit/pytest) | Lý thuyết + **Lab 5** |
| 16:40 – 17:00 (20') | Wrap-up | Tổng kết, Q&A, tài nguyên học tiếp | |

---

## Session 1 — Tổng quan Monitoring & Observability (60')

### Mục tiêu
Nắm được "tại sao cần monitoring", phân biệt các trụ cột observability và biết mỗi loại tool giải quyết vấn đề gì.

### Nội dung
1. **Monitoring vs Observability** — khác biệt và khi nào cần cái nào.
2. **3 trụ cột:** Metrics – Logs – Traces (và Events/Alerts).
3. **Bản đồ công cụ (tool landscape):**
   - Metrics: **Prometheus**, Grafana, VictoriaMetrics, Thanos.
   - Logs: **Loki**, ELK/EFK (Elasticsearch–Fluentd/Filebeat–Kibana), Grafana Loki.
   - Traces: Jaeger, Tempo, OpenTelemetry.
   - Alerting: Alertmanager, Grafana Alerting, PagerDuty/Opsgenie.
   - K8s-native: `kubectl top`, Metrics Server, kube-state-metrics, cAdvisor.
4. **Kiến trúc Prometheus:** pull model, scrape, TSDB, exporter, service discovery.
5. **4 Golden Signals** (Latency, Traffic, Errors, Saturation) & **USE / RED method** — cách chọn metrics quan trọng.
6. Demo nhanh: mở một Grafana dashboard mẫu để "nhìn thấy đích đến" của buổi học.

### Câu hỏi thảo luận
- Hệ thống hiện tại của bạn đang giám sát cái gì? Thiếu gì?
- Khi có sự cố, bạn nhìn vào đâu đầu tiên?

---

## Session 2 — Prometheus + Exporters: cài đặt & scrape metrics (90')

### Mục tiêu
Tự tay dựng Prometheus, chạy exporter tạo metrics, cấu hình scrape để thu thập.

### Nội dung
1. Cài đặt Prometheus bằng Docker/Docker Compose.
2. Cấu trúc file `prometheus.yml`: `global`, `scrape_configs`, `job_name`, `targets`, `scrape_interval`.
3. **Exporter là gì** & hệ sinh thái exporter (Node, cAdvisor, blackbox, DB exporters…).
4. Node Exporter — metrics hệ điều hành (CPU, RAM, disk, network).
5. Database Exporter (ví dụ `mysqld_exporter` / `postgres_exporter`) — metrics DB.
6. Kiểm tra target trên `Status → Targets`, đọc endpoint `/metrics`.

### 🧪 Lab 1 — Tạo metrics service & database bằng Docker
**Mục tiêu:** chạy Node Exporter + Database Exporter để có nguồn metrics.

**Các bước:**
1. Chạy Node Exporter:
   ```bash
   docker run -d --name node-exporter -p 9100:9100 prom/node-exporter
   ```
2. Chạy 1 database (ví dụ MySQL) + exporter tương ứng (dùng `docker-compose`).
3. Truy cập `http://localhost:9100/metrics` và endpoint exporter DB → quan sát metrics thô.

**Nghiệm thu:** mở được 2 endpoint `/metrics`, chỉ ra được 3 metric bất kỳ và giải thích ý nghĩa.

### 🧪 Lab 2 — Cài Prometheus & scrape các service đang expose
**Mục tiêu:** cấu hình Prometheus collect metrics từ các exporter ở Lab 1.

**Các bước:**
1. Tạo `prometheus.yml` với các `scrape_configs` trỏ tới `node-exporter:9100` và `db-exporter:<port>`.
2. Chạy Prometheus container, mount file config.
3. Vào `Status → Targets` xác nhận tất cả target ở trạng thái **UP**.
4. Dùng tab **Graph** chạy thử query đầu tiên: `up`, `node_cpu_seconds_total`.

**Ví dụ `prometheus.yml`:**
```yaml
global:
  scrape_interval: 15s
scrape_configs:
  - job_name: 'node'
    static_configs:
      - targets: ['node-exporter:9100']
  - job_name: 'mysql'
    static_configs:
      - targets: ['mysql-exporter:9104']
```

**Nghiệm thu:** tất cả targets UP; chạy được truy vấn `up == 1`.

**Thử thách (nâng cao):** cố tình dừng 1 container → quan sát target chuyển DOWN → đây là "mồi" cho Session 4 (troubleshooting).

---

## Session 3 — Grafana + PromQL: query & build dashboard (80')

### Mục tiêu
Hiểu PromQL, kết nối Grafana với Prometheus, tự xây dashboard giám sát.

### Nội dung
1. Cài Grafana (Docker), thêm **Data Source** Prometheus.
2. **PromQL cơ bản:**
   - Instant vector vs range vector.
   - Selector & label matching: `metric{label="value"}`.
   - Hàm thông dụng: `rate()`, `irate()`, `sum()`, `avg()`, `by (…)`, `increase()`, `histogram_quantile()`.
3. Các query mẫu thực chiến:
   ```promql
   # CPU usage theo instance
   100 - (avg by(instance)(rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100)

   # % RAM đã dùng
   (1 - (node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)) * 100

   # % disk đã dùng
   100 - (node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"} * 100)
   ```
4. Xây **Panel** (Time series, Gauge, Stat, Table), **Variables**, **Threshold**, **Legend**.
5. (Giới thiệu) Alert rule cơ bản trên Grafana.

### 🧪 Lab 3 — Query metrics & build Dashboard
**Mục tiêu:** trực quan hoá metrics từ Prometheus.

**Các bước:**
1. Thêm data source Prometheus vào Grafana.
2. Tạo dashboard "Infra Overview" với ít nhất 4 panel: CPU %, RAM %, Disk %, Network I/O.
3. Thêm biến `instance` để lọc theo host.
4. (Tuỳ chọn) Import một dashboard cộng đồng (ví dụ Node Exporter Full, ID `1860`) và so sánh.

**Nghiệm thu:** dashboard hiển thị dữ liệu thật, đổi biến `instance` panel cập nhật đúng.

### 🤖 AI Assist
> **Prompt mẫu:** "Giải thích ý nghĩa câu PromQL sau từng thành phần và cho biết khi nào nên dùng `rate` vs `irate`: `sum by(instance)(rate(node_cpu_seconds_total{mode!='idle'}[5m]))`."

Học viên dùng AI để giải mã 2–3 câu PromQL phức tạp và ghi lại giải thích.

---

## Session 4 — Troubleshooting, đọc logs & fix cơ bản (90')

### Mục tiêu
Có quy trình chẩn đoán sự cố k8s/infra, biết đọc logs và xử lý các lỗi phổ biến.

### Nội dung
1. **Quy trình troubleshooting** (khung 5 bước):
   1. Nhận diện triệu chứng (alert/dashboard/user report).
   2. Khoanh vùng (layer nào: app / container / node / network / DB?).
   3. Thu thập bằng chứng (metrics + logs + events).
   4. Đưa giả thuyết → kiểm chứng.
   5. Fix → xác nhận → ghi lại (post-mortem nhẹ).
2. **Đọc logs & metrics kết hợp:** metrics cho biết "ở đâu / khi nào", logs cho biết "tại sao".
3. **Bộ lệnh k8s cần thuộc:**
   ```bash
   kubectl get pods -o wide
   kubectl describe pod <pod>        # xem Events, lý do restart
   kubectl logs <pod> [-c <container>] [--previous]
   kubectl top pod / kubectl top node
   kubectl get events --sort-by=.lastTimestamp
   ```
4. **Các lỗi phổ biến & cách đọc:**
   - `CrashLoopBackOff`, `ImagePullBackOff`, `OOMKilled`, `Pending` (thiếu resource/scheduling), `Readiness/Liveness probe failed`.
   - Node: disk full, high load, DNS lỗi, port bị chiếm.
   - Service: 5xx tăng, latency cao, connection pool DB cạn.
5. **Đọc log của service (Docker/infra):**
   ```bash
   docker logs <container> --tail 100 -f
   journalctl -u <service> -n 200 --no-pager
   ```
6. Nguyên tắc **fix cơ bản an toàn:** restart có kiểm soát, rollback, tăng resource limit, sửa config, mở/đóng port — luôn xác nhận lại bằng dashboard/logs.

### 🧪 Lab 4 — Chẩn đoán & fix sự cố mô phỏng
**Mục tiêu:** áp dụng quy trình vào 2–3 tình huống lỗi có sẵn.

**Tình huống mẫu (giảng viên gieo lỗi trước):**
- **Case A – Service down:** một target Prometheus chuyển DOWN → dùng `docker logs` tìm nguyên nhân (sai config/crash) → fix → target UP lại.
- **Case B – OOM / CPU spike:** container bị giới hạn RAM thấp gây `OOMKilled` → đọc `kubectl describe` + dashboard → tăng limit / sửa app → xác nhận.
- **Case C – DB connection lỗi:** app log báo "too many connections" → đối chiếu metric DB exporter → điều chỉnh pool/limit.

**Nghiệm thu:** với mỗi case, học viên trình bày: triệu chứng → bằng chứng (log/metric) → nguyên nhân → cách fix → xác nhận đã hết lỗi.

### 🤖 AI Assist
> **Prompt mẫu:** "Đây là log lỗi của pod: `<paste log>`. Đây là mô tả pod: `<describe>`. Nêu 3 nguyên nhân khả dĩ nhất và các lệnh để kiểm chứng."

---

## Session 5 — Tích hợp Test tự động vào Jenkins (90')

### Mục tiêu
Hiểu vì sao cần test trong CI/CD và tích hợp Selenium / JUnit / pytest vào pipeline Jenkins; xử lý khi test fail.

### Nội dung
1. **Vì sao cần testing trong CI/CD:** shift-left, phát hiện lỗi sớm, cổng chất lượng (quality gate) trước khi deploy.
2. **Kim tự tháp test:** Unit → Integration → E2E; công cụ tương ứng: JUnit (Java unit), pytest (Python unit/integration), Selenium (E2E UI).
3. **Cài đặt & cấu hình môi trường test:** JDK + Maven/Gradle (JUnit), Python + venv (pytest), WebDriver/Selenium Grid (Selenium).
4. **Thêm bước test vào pipeline Jenkins** (Declarative `Jenkinsfile`):
   ```groovy
   pipeline {
     agent any
     stages {
       stage('Build')  { steps { sh 'mvn -B compile' } }
       stage('Unit Test (JUnit)') {
         steps { sh 'mvn test' }
         post { always { junit 'target/surefire-reports/*.xml' } }
       }
       stage('Py Test (pytest)') {
         steps { sh 'pytest --junitxml=reports/pytest.xml' }
         post { always { junit 'reports/pytest.xml' } }
       }
       stage('E2E (Selenium)') {
         steps { sh 'pytest tests/e2e --junitxml=reports/e2e.xml' }
         post { always { junit 'reports/e2e.xml' } }
       }
     }
     post {
       failure { echo 'Test failed → notify team' }  // tích hợp Slack/Email
     }
   }
   ```
5. **Môi trường test tách biệt** bằng Docker/Kubernetes: spin-up service + DB test riêng, teardown sau khi chạy (ephemeral environment).
6. **Quản lý dữ liệu test:** fixtures (pytest), test data builders, seed DB, dọn dữ liệu sau test.
7. **Xử lý lỗi khi test fail:** đọc report JUnit, chụp screenshot Selenium khi fail, đánh dấu build UNSTABLE/FAILURE, **thông báo cho team** (Email/Slack), retry test flaky.

### 🧪 Lab 5 — Tích hợp Selenium, JUnit & pytest vào Jenkins
**Mục tiêu:** chạy pipeline có 3 loại test và xử lý kết quả.

**Các bước:**
1. Chuẩn bị repo mẫu có: 1 test JUnit, 1 test pytest, 1 test Selenium (trang Login).
2. Chạy Selenium bằng Docker (`selenium/standalone-chrome`) hoặc Selenium Grid.
3. Tạo `Jenkinsfile` (như trên), tạo job Pipeline trong Jenkins.
4. Chạy pipeline → xem **Test Result** (JUnit report) trên Jenkins.
5. Cố tình làm 1 test fail → cấu hình thông báo (Email/Slack) → sửa test/app → chạy lại pass.

**Nghiệm thu:** pipeline chạy đủ 3 stage test, hiển thị report; khi fail có thông báo và có artifact (screenshot/log).

### 🤖 AI Assist
> **Prompt mẫu:** "Viết bộ test case Selenium (Python) cơ bản cho trang Login của ứng dụng React: kiểm tra đăng nhập thành công, sai mật khẩu, để trống trường. Dùng Page Object Model."

---

## 4. Wrap-up (20')

- **Tổng kết** mạch: Metrics (Prometheus) → Visualize (Grafana/PromQL) → Troubleshoot (logs + metrics) → Quality gate (Jenkins test).
- **Checklist năng lực** học viên tự đánh giá (bên dưới).
- **Q&A** & lỗi thường gặp.
- **Học tiếp:** Alertmanager, Loki (log aggregation), OpenTelemetry tracing, SLO/SLA, chaos testing.

---

## 5. Checklist nghiệm thu buổi học

Học viên đạt nếu hoàn thành:

- [ ] Dựng được Prometheus + Node Exporter + DB Exporter, targets UP.
- [ ] Viết được ≥ 3 câu PromQL và build được dashboard Grafana hiển thị dữ liệu thật.
- [ ] Chẩn đoán & fix được ≥ 2/3 case sự cố trong Lab 4, trình bày đúng quy trình.
- [ ] Chạy được pipeline Jenkins với 3 loại test và xem report; xử lý được 1 test fail.
- [ ] Sử dụng AI để giải thích PromQL / sinh test case / hỗ trợ troubleshoot.

---

## 6. Tài nguyên tham khảo
- Prometheus docs — prometheus.io/docs
- PromQL cheat sheet — promlabs.com / promql.querybuilder
- Grafana dashboards — grafana.com/grafana/dashboards (Node Exporter Full: ID 1860)
- Kubernetes troubleshooting — kubernetes.io/docs/tasks/debug
- Jenkins Pipeline — jenkins.io/doc/book/pipeline
- Selenium — selenium.dev/documentation

---

> **Ghi chú vận hành lớp:** Ưu tiên tỉ lệ **~40% lý thuyết/demo – 60% thực hành**. Chuẩn bị sẵn môi trường "một lệnh chạy" (docker-compose + Jenkins container) và bộ lỗi gieo sẵn cho Session 4 để tiết kiệm thời gian.
