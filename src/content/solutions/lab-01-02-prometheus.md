---
title: "Lab 1 & 2 — Prometheus + Node/DB Exporter"
lab: "1-2"
session: 2
description: "Lời giải chi tiết: dựng nguồn metrics bằng Docker và cấu hình Prometheus scrape các exporter."
order: 1
---

## Mục tiêu lời giải

Sau khi làm xong hai lab này bạn sẽ có một "phòng lab giám sát" chạy hoàn toàn bằng Docker Compose gồm:

- **Node Exporter** — phơi bày (expose) metrics của hệ điều hành: CPU, RAM, disk, network.
- **MySQL** — một database "thật" để có nguồn dữ liệu giám sát.
- **mysqld_exporter** — biến các số liệu nội bộ của MySQL thành metrics kiểu Prometheus.
- **Prometheus** — server kéo (pull/scrape) metrics từ các exporter theo chu kỳ và lưu vào TSDB.

Kết quả cuối cùng: mở Prometheus UI, vào **Status → Targets**, thấy cả 3 job đều **UP**, và chạy được các truy vấn `up`, `node_cpu_seconds_total`, `rate(...)`.

> **💡 Vì sao gộp Lab 1 và Lab 2 vào một `docker-compose.yml`?**
> Trong syllabus, Lab 1 tạo nguồn metrics còn Lab 2 dựng Prometheus để scrape. Thực tế đi làm, ta khai báo tất cả trong **một** file Compose để mọi container nằm chung một mạng Docker và gọi nhau bằng **tên service** (ví dụ `node-exporter:9100`) thay vì IP. Điều này làm cấu hình `prometheus.yml` gọn, ổn định và tái lập được trên mọi máy.

---

## Bước 0 — Cấu trúc thư mục lab

Tạo thư mục làm việc với cấu trúc sau:

```text
monitoring-lab/
├── docker-compose.yml         # Khai báo toàn bộ 4 service
├── prometheus/
│   └── prometheus.yml         # Cấu hình scrape cho Prometheus
└── mysql/
    └── init/
        └── 01-exporter-user.sql   # Tạo user MySQL cho exporter
```

Tạo nhanh bằng lệnh (chạy trong PowerShell hoặc bash):

```bash
mkdir -p monitoring-lab/prometheus monitoring-lab/mysql/init
cd monitoring-lab
```

> **💡 Vì sao tách thư mục `prometheus/` và `mysql/init/`?**
> Ta sẽ **mount** (gắn) các thư mục này vào container. Tách riêng cấu hình khỏi file Compose giúp: (1) dễ sửa config mà không đụng tới phần khai báo service; (2) MySQL tự động chạy mọi file `.sql` đặt trong `/docker-entrypoint-initdb.d` **lần đầu khởi tạo** — ta tận dụng để tạo sẵn user cho exporter mà không phải gõ lệnh thủ công.

---

## Bước 1 — File `mysql/init/01-exporter-user.sql`

mysqld_exporter cần một user MySQL **riêng, quyền tối thiểu** để đọc trạng thái server. Tạo file `mysql/init/01-exporter-user.sql`:

```sql
-- User dành riêng cho mysqld_exporter, chỉ đọc trạng thái, không đụng dữ liệu.
CREATE USER IF NOT EXISTS 'exporter'@'%' IDENTIFIED BY 'exporterpass'
  WITH MAX_USER_CONNECTIONS 3;

-- Quyền tối thiểu cần thiết để đọc metrics.
GRANT PROCESS, REPLICATION CLIENT, SELECT ON *.* TO 'exporter'@'%';

FLUSH PRIVILEGES;
```

> **💡 Vì sao phải tạo user riêng với quyền tối thiểu?**
> Đây là **lỗi kinh điển** khiến mysqld_exporter báo target DOWN. Exporter chỉ cần đọc `SHOW GLOBAL STATUS`, `SHOW SLAVE STATUS`… nên chỉ cần 3 quyền: `PROCESS` (xem tiến trình), `REPLICATION CLIENT` (trạng thái replication), và `SELECT` (đọc bảng hệ thống). **Tuyệt đối không** dùng user `root` cho exporter trong thực tế — nguyên tắc least privilege giúp giảm rủi ro nếu credential bị lộ.

> **⚠️ Lưu ý:** `MAX_USER_CONNECTIONS 3` giới hạn số kết nối đồng thời của user `exporter`. Điều này ngăn exporter (khi lỗi vòng lặp) mở quá nhiều connection làm cạn connection pool của MySQL — chính là mầm mống của "Case C – DB connection lỗi" ở Session 4.

---

## Bước 2 — File `prometheus/prometheus.yml`

Tạo file `prometheus/prometheus.yml` với 3 job:

```yaml
global:
  scrape_interval: 15s        # Mặc định 15 giây kéo metrics một lần
  scrape_timeout: 10s         # Bỏ qua nếu target không trả lời trong 10s
  evaluation_interval: 15s    # Chu kỳ đánh giá rule (chưa dùng ở lab này)

scrape_configs:
  # Job 1: Prometheus tự giám sát chính nó
  - job_name: 'prometheus'
    static_configs:
      - targets: ['localhost:9090']

  # Job 2: Node Exporter — metrics hệ điều hành
  - job_name: 'node'
    static_configs:
      - targets: ['node-exporter:9100']

  # Job 3: MySQL qua mysqld_exporter — metrics database
  - job_name: 'mysql'
    static_configs:
      - targets: ['mysqld-exporter:9104']
```

> **💡 Vì sao `targets` dùng `node-exporter:9100` chứ không phải `localhost:9100`?**
> Prometheus chạy **bên trong container của nó**. Với Prometheus, `localhost` là chính container Prometheus — nên `localhost:9090` (job đầu) đúng vì cổng 9090 là của chính nó. Nhưng Node Exporter chạy ở **container khác**, muốn gọi tới thì phải dùng **tên service** trong Docker Compose. Docker có DNS nội bộ tự phân giải `node-exporter` → IP container tương ứng. Đây là lý do các target ở đây là `node-exporter:9100` và `mysqld-exporter:9104`, **không** phải `localhost`.

> **🧠 Mẹo:** `scrape_interval: 15s` là mức cân bằng tốt cho lab. Giảm xuống `5s` cho đồ thị mượt hơn khi demo, nhưng sẽ tốn CPU/disk hơn. Trong production thường để 15–60s.

---

## Bước 3 — File `docker-compose.yml`

Đây là file trung tâm. Tạo `docker-compose.yml` ở thư mục gốc `monitoring-lab/`:

```yaml
services:
  # ---------- Node Exporter: metrics của host/OS ----------
  node-exporter:
    image: prom/node-exporter:latest
    container_name: node-exporter
    restart: unless-stopped
    ports:
      - "9100:9100"
    networks:
      - monitoring

  # ---------- MySQL: database nguồn ----------
  mysql:
    image: mysql:8
    container_name: mysql
    restart: unless-stopped
    environment:
      MYSQL_ROOT_PASSWORD: rootpass
      MYSQL_DATABASE: demo
    ports:
      - "3306:3306"
    volumes:
      # Chạy tự động các file .sql khi khởi tạo lần đầu
      - ./mysql/init:/docker-entrypoint-initdb.d:ro
      - mysql-data:/var/lib/mysql
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "-h", "localhost", "-prootpass"]
      interval: 10s
      timeout: 5s
      retries: 5
    networks:
      - monitoring

  # ---------- mysqld_exporter: biến metrics MySQL thành /metrics ----------
  mysqld-exporter:
    image: prom/mysqld-exporter:latest
    container_name: mysqld-exporter
    restart: unless-stopped
    # DSN của user exporter đã tạo ở bước 1; dùng tên service 'mysql' làm host
    command:
      - '--mysqld.username=exporter:exporterpass'
      - '--mysqld.address=mysql:3306'
    ports:
      - "9104:9104"
    depends_on:
      mysql:
        condition: service_healthy
    networks:
      - monitoring

  # ---------- Prometheus: server scrape & TSDB ----------
  prometheus:
    image: prom/prometheus:latest
    container_name: prometheus
    restart: unless-stopped
    ports:
      - "9090:9090"
    volumes:
      # Mount file config vào đúng đường dẫn Prometheus đọc
      - ./prometheus/prometheus.yml:/etc/prometheus/prometheus.yml:ro
      - prometheus-data:/prometheus
    command:
      - '--config.file=/etc/prometheus/prometheus.yml'
      - '--storage.tsdb.path=/prometheus'
    depends_on:
      - node-exporter
      - mysqld-exporter
    networks:
      - monitoring

volumes:
  mysql-data:
  prometheus-data:

networks:
  monitoring:
    driver: bridge
```

### Giải thích các phần quan trọng

**Network (`networks: monitoring`)**

> **💡 Vì sao khai báo một network riêng?**
> Khi tất cả service cùng chung network `monitoring`, Docker cấp cho chúng một DNS nội bộ: mỗi service gọi service khác bằng **tên** (như `mysql`, `node-exporter`). Nếu không khai báo, Compose vẫn tạo network mặc định — nhưng khai báo tường minh giúp bạn kiểm soát và dễ mở rộng (thêm Grafana ở Lab 3 chỉ việc gắn vào cùng network này).

**Ports (`"9100:9100"` — dạng `host:container`)**

| Service | Cổng | Dùng để |
|---|---|---|
| node-exporter | 9100 | Endpoint `/metrics` của OS |
| mysql | 3306 | Kết nối MySQL (client, exporter) |
| mysqld-exporter | 9104 | Endpoint `/metrics` của MySQL |
| prometheus | 9090 | Prometheus Web UI |

> **💡 Vì sao cần map port ra host (vế trái)?**
> Vế phải là cổng **bên trong** container; vế trái là cổng trên **máy của bạn**. Prometheus scrape các exporter qua network nội bộ (không cần map port), nhưng ta map ra host để **bạn** có thể `curl localhost:9100/metrics` và mở `localhost:9090` từ trình duyệt để kiểm chứng. Trong production thường chỉ map cổng UI cần truy cập.

**DSN của mysqld_exporter (`--mysqld.address=mysql:3306`)**

> **💡 Vì sao host trong DSN là `mysql` mà không phải `localhost`?**
> Cùng lý do với `prometheus.yml`: exporter chạy trong container riêng, muốn nối tới MySQL phải gọi qua **tên service** `mysql`. Từ mysqld_exporter phiên bản mới, DSN được truyền qua flag `--mysqld.username` và `--mysqld.address` (hoặc biến môi trường `MYSQLD_EXPORTER_...`), thay cho biến `DATA_SOURCE_NAME` kiểu cũ.

**`depends_on` + `healthcheck`**

> **💡 Vì sao exporter phải chờ `service_healthy` của MySQL?**
> MySQL mất vài giây tới vài chục giây để khởi động và chạy xong các file init. Nếu mysqld_exporter khởi động trước khi MySQL sẵn sàng, nó sẽ liên tục lỗi kết nối. `healthcheck` (dùng `mysqladmin ping`) cho Compose biết khi nào MySQL thực sự sẵn sàng, và `condition: service_healthy` giữ exporter chờ tới lúc đó.

---

## Bước 4 — Chạy lab và kiểm chứng

### 4.1. Khởi động toàn bộ stack

```bash
docker compose up -d
```

> **💡 Vì sao dùng `-d`?**
> `-d` (detached) chạy container nền, trả lại terminal cho bạn. Bỏ `-d` nếu muốn xem log trực tiếp (nhấn `Ctrl+C` để dừng).

Kiểm tra trạng thái các container:

```bash
docker compose ps
```

**Kết quả mong đợi:** 4 service ở trạng thái `running` (riêng `mysql` có thêm `(healthy)` sau ~20–40 giây).

```text
NAME              STATUS                   PORTS
mysql             Up 40s (healthy)         0.0.0.0:3306->3306/tcp
mysqld-exporter   Up 20s                   0.0.0.0:9104->9104/tcp
node-exporter     Up 45s                   0.0.0.0:9100->9100/tcp
prometheus        Up 45s                   0.0.0.0:9090->9090/tcp
```

> **🧠 Mẹo:** Nếu `mysql` mãi chưa `healthy`, xem log bằng `docker compose logs mysql`. Lần đầu khởi tạo database luôn lâu hơn các lần sau.

### 4.2. Kiểm tra endpoint `/metrics` của từng exporter (nghiệm thu Lab 1)

```bash
# Node Exporter — metrics OS
curl -s localhost:9100/metrics | head -n 30

# mysqld_exporter — metrics MySQL
curl -s localhost:9104/metrics | head -n 30
```

**Kết quả mong đợi:** hàng loạt dòng dạng `metric_name{label="..."} <giá_trị>`. Ví dụ, chỉ ra 3 metric và ý nghĩa:

| Metric | Ý nghĩa |
|---|---|
| `node_cpu_seconds_total{mode="idle"}` | Tổng số giây CPU ở trạng thái rảnh (idle) — dùng tính % CPU used |
| `node_memory_MemAvailable_bytes` | Số byte RAM còn khả dụng — dùng tính % RAM used |
| `mysql_up` | Bằng `1` nếu exporter kết nối được MySQL, `0` nếu không |

> **🧠 Mẹo:** Trên Windows nếu `curl` báo lỗi lạ, dùng `curl.exe -s localhost:9100/metrics` (PowerShell có alias `curl` trỏ tới `Invoke-WebRequest`). Hoặc đơn giản mở trực tiếp `http://localhost:9100/metrics` trong trình duyệt.

> **⚠️ Lưu ý:** Kiểm tra `mysql_up`. Nếu nó bằng `0`, exporter kết nối được nhưng **không** đăng nhập được MySQL — 99% là do user/quyền (xem mục "Lỗi thường gặp").

### 4.3. Xác nhận Targets UP trên Prometheus UI (nghiệm thu Lab 2)

1. Mở trình duyệt tới `http://localhost:9090`.
2. Vào menu **Status → Targets** (bản Prometheus mới: **Status → Target health**).
3. Xác nhận cả 3 job — `prometheus`, `node`, `mysql` — đều ở trạng thái **UP** (màu xanh).

> 📷 **Ảnh đề xuất:** màn hình Prometheus "Targets" với 3 job đều UP màu xanh · từ khoá tìm: "prometheus status targets page up"

> **💡 Vì sao trang Targets là nơi cần nhìn đầu tiên?**
> Nó cho biết Prometheus có **kết nối và kéo được** metrics từ mỗi target không. Cột `State` = UP nghĩa là scrape thành công; DOWN kèm dòng `Error` mô tả lý do (connection refused, timeout, 401…). Đây là công cụ debug số một khi metrics "không lên".

### 4.4. Chạy các truy vấn đầu tiên

Vào tab **Graph** (hoặc **Query**), gõ lần lượt:

**Query 1 — kiểm tra sức khỏe mọi target:**

```promql
up
```

Kết quả: mỗi target một dòng, giá trị `1` = UP. Lọc chỉ target đang sống:

```promql
up == 1
```

**Query 2 — metric CPU thô (counter):**

```promql
node_cpu_seconds_total
```

Kết quả: nhiều chuỗi, mỗi cặp `(cpu, mode)` một dòng, giá trị chỉ tăng dần (đây là **counter**).

**Query 3 — tốc độ tiêu thụ CPU (dùng `rate`):**

```promql
# % CPU đang được sử dụng (không tính idle), trung bình theo instance
100 - (avg by(instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100)
```

> **💡 Vì sao phải bọc `rate(...)` quanh `node_cpu_seconds_total`?**
> `node_cpu_seconds_total` là **counter** — chỉ tăng, con số tuyệt đối gần như vô nghĩa với con người. `rate(...[5m])` tính **tốc độ tăng trung bình mỗi giây trong 5 phút gần nhất**, cho biết CPU đang bận cỡ nào *ngay lúc này*. Lấy `100 - (% thời gian idle)` ra được `% CPU đang dùng`. Đây là mẫu query nền tảng bạn sẽ tái sử dụng ở Lab 3 (Grafana).

> **⚠️ Lưu ý:** Nếu `rate(...[5m])` trả về rỗng lúc mới chạy, hãy đợi ít nhất 1–2 phút để Prometheus tích lũy đủ điểm dữ liệu. `rate` cần tối thiểu 2 điểm trong cửa sổ thời gian mới tính được.

---

## Bước 5 — Bài tập mở rộng: gieo lỗi để target DOWN (mồi cho troubleshooting)

Đây là "thử thách nâng cao" trong syllabus và là mồi cho Session 4.

### 5.1. Cố tình dừng Node Exporter

```bash
docker compose stop node-exporter
```

### 5.2. Quan sát

1. Đợi khoảng 15–30 giây (qua vài chu kỳ scrape).
2. Vào **Status → Targets**: job `node` chuyển sang **DOWN**, kèm lỗi kiểu `connection refused`.
3. Chạy lại query `up` — dòng của job `node` giờ có giá trị `0`.

```promql
up{job="node"} == 0
```

> **💡 Vì sao target chuyển DOWN mà không mất hẳn khỏi danh sách?**
> Target vẫn được **khai báo** trong `prometheus.yml`, nên Prometheus vẫn cố scrape nó mỗi chu kỳ. Vì container đã dừng, kết nối bị từ chối → `up = 0`. Đây chính xác là cách bạn phát hiện một service chết trong thực tế: metric `up` là "nhịp tim" của mọi target.

> 📷 **Ảnh đề xuất:** trang Targets với job `node` màu đỏ DOWN kèm dòng lỗi "connection refused" · từ khoá tìm: "prometheus target down connection refused"

### 5.3. Khôi phục

```bash
docker compose start node-exporter
```

Sau ~15–30 giây, job `node` trở lại **UP**. Bạn vừa mô phỏng trọn vẹn một vòng "sự cố → phát hiện → khắc phục".

---

## Lỗi thường gặp & cách xử lý

### 1. Target `mysql` DOWN hoặc `mysql_up = 0` — quyền user exporter

**Triệu chứng:** trang Targets báo job `mysql` DOWN, hoặc `mysql_up` bằng `0`. Log exporter (`docker compose logs mysqld-exporter`) báo `Access denied for user 'exporter'`.

**Nguyên nhân:** file `01-exporter-user.sql` chưa chạy (thường vì volume `mysql-data` đã tồn tại từ lần chạy trước — script init **chỉ chạy khi khởi tạo database lần đầu**), hoặc sai mật khẩu trong DSN.

**Cách xử lý:**

```bash
# Cách A: tạo lại user thủ công
docker compose exec mysql mysql -uroot -prootpass -e "
CREATE USER IF NOT EXISTS 'exporter'@'%' IDENTIFIED BY 'exporterpass' WITH MAX_USER_CONNECTIONS 3;
GRANT PROCESS, REPLICATION CLIENT, SELECT ON *.* TO 'exporter'@'%';
FLUSH PRIVILEGES;"

# Cách B: xoá sạch và khởi tạo lại từ đầu (mất dữ liệu MySQL trong lab)
docker compose down -v      # -v xoá cả volume, để script init chạy lại
docker compose up -d
```

> **💡 Vì sao `docker compose down -v` lại khắc phục được?**
> Cờ `-v` xoá các named volume (`mysql-data`). Lần `up` kế tiếp, MySQL thấy thư mục dữ liệu trống nên **khởi tạo lại từ đầu** và chạy mọi file trong `/docker-entrypoint-initdb.d` — tạo lại user exporter. Đây là bẫy hay gặp: sửa file `.sql` rồi `up` lại nhưng **không** thấy tác dụng, vì volume cũ còn nguyên.

### 2. Sai tên service trong `targets`

**Triệu chứng:** target DOWN với lỗi `no such host` hoặc `dial tcp: lookup ...`.

**Nguyên nhân:** trong `prometheus.yml` ghi `localhost:9100` thay vì `node-exporter:9100`, hoặc gõ sai tên service (`nodeexporter`, `node_exporter`…).

**Cách xử lý:** đảm bảo tên trong `targets` **khớp chính xác** tên service trong `docker-compose.yml`. Sửa xong, nạp lại config:

```bash
docker compose restart prometheus
# hoặc nếu bật --web.enable-lifecycle:  curl -X POST localhost:9090/-/reload
```

### 3. Port trùng (`port is already allocated`)

**Triệu chứng:** `docker compose up` báo `Bind for 0.0.0.0:9090 failed: port is already allocated`.

**Nguyên nhân:** cổng (9090/9100/3306/9104) đã bị tiến trình khác chiếm (Prometheus cũ, MySQL cài sẵn trên máy…).

**Cách xử lý:**

```bash
# Tìm tiến trình đang giữ cổng (ví dụ 3306)
# Linux/macOS:
lsof -i :3306
# Windows (PowerShell):
netstat -ano | findstr :3306
```

Rồi hoặc dừng tiến trình đó, hoặc đổi cổng **host** trong Compose, ví dụ `"3307:3306"` (chỉ đổi vế trái, giữ nguyên vế phải).

### 4. Prometheus không đọc được file config (quyền/đường dẫn)

**Triệu chứng:** container `prometheus` khởi động rồi tắt ngay; log báo `error loading config` hoặc `permission denied`.

**Nguyên nhân:** sai đường dẫn mount, YAML sai thụt lề (indent), hoặc file config không có quyền đọc.

**Cách xử lý:**

```bash
# Xem log để biết chính xác lỗi
docker compose logs prometheus

# Kiểm tra cú pháp YAML trước khi chạy (dùng chính image Prometheus)
docker run --rm -v "$(pwd)/prometheus/prometheus.yml:/cfg.yml:ro" \
  prom/prometheus:latest promtool check config /cfg.yml
```

> **🧠 Mẹo:** YAML rất khó tính với thụt lề — **luôn dùng dấu cách (space), không dùng tab**. `promtool check config` là cách nhanh nhất phát hiện lỗi cú pháp trước khi tốn công chạy container.

---

## Checklist nghiệm thu

Đánh dấu hoàn thành khi:

- [ ] `docker compose ps` cho thấy cả 4 service `running`, riêng `mysql` là `(healthy)`.
- [ ] Mở được `http://localhost:9100/metrics` và `http://localhost:9104/metrics`, thấy metrics thô.
- [ ] Chỉ ra được **≥ 3 metric** bất kỳ và giải thích ý nghĩa (ví dụ `node_cpu_seconds_total`, `node_memory_MemAvailable_bytes`, `mysql_up`).
- [ ] Trang **Status → Targets** cho thấy cả 3 job (`prometheus`, `node`, `mysql`) đều **UP**.
- [ ] Chạy được `up == 1` và query `rate(node_cpu_seconds_total{mode="idle"}[5m])` ra dữ liệu.
- [ ] Dừng một container → thấy target chuyển **DOWN** (`up = 0`) → `start` lại → target trở về **UP**.

> **💡 Vì sao checklist cuối cùng lại yêu cầu tự gieo lỗi rồi khôi phục?**
> Nghiệm thu không chỉ là "chạy được lúc mọi thứ ổn", mà là hiểu **hệ thống phản ứng thế nào khi có sự cố**. Nắm vững metric `up` và trang Targets ở đây chính là nền tảng để bạn xử lý Case A ("Service down") trong Lab 4 của Session 4.
