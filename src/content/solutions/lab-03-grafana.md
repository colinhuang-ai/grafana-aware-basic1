---
title: "Lab 3 — Query & Dashboard trên Grafana"
lab: "3"
session: 3
description: "Lời giải chi tiết: kết nối Grafana với Prometheus và xây dashboard Infra Overview với PromQL chính xác."
order: 2
---

## Mục tiêu của Lab 3

Ở Lab 1 và Lab 2, bạn đã có Prometheus đang scrape metrics từ Node Exporter (và DB exporter). Prometheus rất giỏi **lưu trữ** và **truy vấn** metrics, nhưng giao diện `Graph` của nó chỉ để "thử query", không phải để giám sát hằng ngày.

Trong Lab này, bạn sẽ:

1. Thêm **Grafana** vào stack (bằng Docker Compose).
2. Kết nối Grafana với Prometheus như một **data source** — làm cả 2 cách: qua UI và qua **provisioning file** (cách khuyến nghị).
3. Xây dashboard **"Infra Overview"** gồm 4 panel (CPU %, RAM %, Disk %, Network I/O) với **PromQL chính xác**.
4. Thêm biến (variable) `$instance` để lọc dashboard theo host.
5. Đặt **threshold** và **đơn vị** cho từng panel.
6. Import dashboard cộng đồng **Node Exporter Full (ID 1860)** để so sánh và học cách tổ chức dashboard chuyên nghiệp.

> **💡 Vì sao cần Grafana khi đã có Prometheus?**
> Prometheus là "kho dữ liệu + engine truy vấn". Grafana là "lớp trực quan hoá": dashboard nhiều panel, biến động (variables), threshold màu, alert, chia sẻ cho team. Tách vai trò đúng nguyên tắc mỗi tool làm tốt một việc — Prometheus lo metrics, Grafana lo hiển thị.

---

## Bước 0 — Kiểm tra điểm xuất phát

Trước khi thêm Grafana, hãy chắc chắn Prometheus đang chạy và có dữ liệu. Giả sử bạn đang có thư mục dự án như sau (kết quả từ Lab 2):

```
monitoring-lab/
├── docker-compose.yml
└── prometheus/
    └── prometheus.yml
```

Kiểm tra Prometheus còn sống và Node Exporter đang UP:

```bash
# Mở Prometheus và vào Status → Targets, hoặc kiểm tra nhanh bằng API:
curl -s http://localhost:9090/api/v1/query?query=up | grep -o '"value":\[[^]]*\]'
```

Kết quả mong đợi: bạn thấy các cặp giá trị `1` (target UP). Nếu chưa UP, quay lại Lab 2 xử lý trước — dashboard rỗng phần lớn là do **không có dữ liệu**, không phải do Grafana.

> **⚠️ Lưu ý:** Toàn bộ Lab này giả định các service chạy chung một **Docker network** (do Docker Compose tự tạo). Nhờ đó Grafana gọi Prometheus bằng tên service `http://prometheus:9090` chứ không phải `localhost`. Đây là lỗi cực kỳ phổ biến, sẽ nói kỹ ở Bước 2.

---

## Bước 1 — Thêm Grafana vào Docker Compose

Mở `docker-compose.yml` và thêm service `grafana`. Dưới đây là file hoàn chỉnh (đã gộp cả Prometheus + Node Exporter từ các lab trước để bạn dễ hình dung tổng thể):

```yaml
services:
  prometheus:
    image: prom/prometheus:latest
    container_name: prometheus
    ports:
      - "9090:9090"
    volumes:
      - ./prometheus/prometheus.yml:/etc/prometheus/prometheus.yml:ro
    command:
      - '--config.file=/etc/prometheus/prometheus.yml'
    restart: unless-stopped

  node-exporter:
    image: prom/node-exporter:latest
    container_name: node-exporter
    ports:
      - "9100:9100"
    restart: unless-stopped

  grafana:
    image: grafana/grafana:latest
    container_name: grafana
    ports:
      - "3000:3000"
    volumes:
      - grafana-data:/var/lib/grafana
      - ./grafana/provisioning:/etc/grafana/provisioning:ro
    environment:
      - GF_SECURITY_ADMIN_USER=admin
      - GF_SECURITY_ADMIN_PASSWORD=admin
    restart: unless-stopped

volumes:
  grafana-data:
```

Giải thích các dòng quan trọng:

| Dòng | Ý nghĩa |
|---|---|
| `image: grafana/grafana:latest` | Image chính thức của Grafana. Trong môi trường thật nên ghim version cụ thể (vd `grafana/grafana:11.1.0`) thay vì `latest`. |
| `ports: 3000:3000` | Grafana chạy ở cổng **3000**. Mở trình duyệt `http://localhost:3000`. |
| `grafana-data:/var/lib/grafana` | **Volume lưu trữ**: giữ lại dashboard, user, cấu hình sau khi container restart. Không có dòng này, mọi thứ mất khi `docker compose down`. |
| `./grafana/provisioning:/etc/grafana/provisioning` | Nơi Grafana đọc file provisioning (data source, dashboard) khi khởi động. Dùng ở Bước 2. |
| `GF_SECURITY_ADMIN_PASSWORD` | Đặt mật khẩu admin ngay từ đầu qua biến môi trường. |

> **💡 Vì sao dùng named volume `grafana-data`?**
> Grafana lưu trạng thái (dashboard bạn tạo tay, cấu hình) trong `/var/lib/grafana`. Nếu không gắn volume, container là "phù du": xoá container là mất sạch công sức. Named volume giúp dữ liệu sống sót qua các lần restart/update image.

Tạo thư mục cho provisioning trước (dùng ở bước sau):

```bash
mkdir -p grafana/provisioning/datasources
mkdir -p grafana/provisioning/dashboards
```

Khởi động toàn bộ stack:

```bash
docker compose up -d
```

**Kết quả mong đợi:** 3 container `prometheus`, `node-exporter`, `grafana` đều ở trạng thái `Up`. Kiểm chứng:

```bash
docker compose ps
```

Bạn thấy cột `STATUS` là `Up` và Grafana map cổng `0.0.0.0:3000->3000/tcp`.

> **⚠️ Lỗi thường gặp — cổng 3000 đã bị chiếm:**
> Thông báo `Bind for 0.0.0.0:3000 failed: port is already allocated`. Thường do một app Node/React dev server đang chạy. Đổi mapping thành `"3001:3000"` rồi truy cập `http://localhost:3001`, hoặc tắt tiến trình đang giữ cổng.

---

## Bước 2 — Đăng nhập và đổi mật khẩu mặc định

Mở trình duyệt: `http://localhost:3000`

Đăng nhập lần đầu:

- **Username:** `admin`
- **Password:** `admin`

Grafana sẽ **bắt bạn đổi mật khẩu** ngay sau khi đăng nhập. Hãy đặt một mật khẩu mới (không dùng `admin`).

> **💡 Vì sao BẮT BUỘC đổi mật khẩu `admin/admin`?**
> `admin/admin` là cặp thông tin đăng nhập mặc định mà **mọi người trên Internet đều biết**. Grafana thường được expose ra mạng nội bộ hoặc thậm chí public. Tài khoản admin có toàn quyền: đọc mọi metrics hạ tầng, tạo/xoá dashboard, thêm data source trỏ tới hệ thống khác, chạy alert. Bot quét cổng 3000 và thử `admin/admin` là một trong những kịch bản tấn công phổ biến nhất. Đổi mật khẩu (và tốt hơn là tắt hẳn login mặc định, dùng SSO) là bước bảo mật tối thiểu.

> **🧠 Mẹo:** Trong dự án thật, đừng hardcode mật khẩu trong `docker-compose.yml`. Dùng file `.env` (thêm vào `.gitignore`) hoặc secret manager, rồi tham chiếu `GF_SECURITY_ADMIN_PASSWORD=${GRAFANA_ADMIN_PASSWORD}`.

> 📷 **Ảnh đề xuất:** Màn hình login Grafana và popup "Update your password" xuất hiện ngay sau lần đăng nhập đầu tiên.

---

## Bước 3 — Thêm Data Source Prometheus

Có 2 cách. Ta sẽ làm cả hai để bạn hiểu, nhưng **khuyến nghị dùng cách provisioning**.

### Cách A — Qua UI (nhanh, để hiểu khái niệm)

1. Menu trái → **Connections** → **Data sources** → **Add data source**.
2. Chọn **Prometheus**.
3. Ở ô **Connection → Prometheus server URL**, nhập:
   ```
   http://prometheus:9090
   ```
4. Cuộn xuống dưới cùng → **Save & test**.

**Kết quả mong đợi:** hiện thông báo xanh **"Successfully queried the Prometheus API"** (hoặc "Data source is working").

> **⚠️ Lỗi thường gặp — điền `http://localhost:9090`:**
> Đây là lỗi số 1 của người mới. Grafana chạy **bên trong container**, nên `localhost` với nó là chính container Grafana, **không phải** máy host. Vì cả hai service ở chung network Compose, phải gọi Prometheus bằng **tên service**: `http://prometheus:9090`. Nếu bạn chạy Grafana ngoài Docker (cài trực tiếp trên máy) thì mới dùng `http://localhost:9090`.

### Cách B — Qua Provisioning file (KHUYẾN NGHỊ)

Tạo file `grafana/provisioning/datasources/datasources.yml`:

```yaml
apiVersion: 1

datasources:
  - name: Prometheus
    type: prometheus
    access: proxy
    url: http://prometheus:9090
    isDefault: true
    editable: true
```

Giải thích các trường:

| Trường | Ý nghĩa |
|---|---|
| `access: proxy` | Grafana **backend** gọi Prometheus (server-to-server), an toàn hơn `direct` (browser gọi thẳng). Gần như luôn dùng `proxy`. |
| `url` | Vẫn là `http://prometheus:9090` — tên service trong network Compose. |
| `isDefault: true` | Đặt data source này làm mặc định cho panel mới. |
| `editable: true` | Cho phép chỉnh trong UI. Đặt `false` nếu muốn "khoá cứng" theo file. |

Áp dụng bằng cách restart Grafana (nó đọc provisioning khi khởi động):

```bash
docker compose restart grafana
```

**Kết quả mong đợi:** vào **Connections → Data sources**, bạn thấy "Prometheus" đã có sẵn, không cần bấm gì. Vào nó → **Save & test** vẫn báo thành công.

> **💡 Vì sao KHUYẾN NGHỊ provisioning thay vì click chuột trên UI?**
> - **Reproducible (tái lập được):** ai `git clone` repo rồi `docker compose up` là có ngay data source giống hệt, không phải "hướng dẫn bấm 8 bước".
> - **Version control:** cấu hình nằm trong Git, review được, rollback được, biết ai đổi gì.
> - **Không phụ thuộc trí nhớ con người:** UI dễ sai (điền nhầm URL, quên tick default). File thì cố định.
> - **Đúng tinh thần Infrastructure as Code:** cùng triết lý với `prometheus.yml`.
> Cách A (UI) tốt để học nhanh và debug; cách B (file) là cách bạn dùng trong dự án thật.

> **🧠 Mẹo:** Nếu bạn đã thêm data source "Prometheus" bằng UI (Cách A) rồi lại provisioning cùng tên, Grafana có thể báo trùng tên. Xoá cái tạo tay đi, để provisioning quản lý.

---

## Bước 4 — Tạo Dashboard "Infra Overview"

1. Menu trái → **Dashboards** → **New** → **New dashboard**.
2. Bấm **Add visualization** → chọn data source **Prometheus**.
3. Bạn vào màn hình soạn panel: ô query PromQL ở dưới, khu vẽ ở trên, panel options bên phải.

Ta sẽ tạo lần lượt 4 panel. Với mỗi panel: nhập PromQL, chọn **panel type**, đặt **đơn vị** và **threshold**, rồi **Apply**. Sau khi đủ 4 panel thì **Save dashboard** với tên **Infra Overview**.

> 📷 **Ảnh đề xuất:** Giao diện soạn panel của Grafana — chú thích 3 vùng: (1) ô nhập query PromQL, (2) khu vẽ biểu đồ, (3) panel options bên phải (Visualization type, Unit, Thresholds).

---

### Panel 1 — CPU % (Time series)

**PromQL:**

```promql
100 - (avg by(instance)(rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100)
```

**Cấu hình panel:**

| Mục | Giá trị |
|---|---|
| Visualization | **Time series** |
| Unit (Standard options → Unit) | **Percent (0-100)** |
| Thresholds | 70 = vàng, 85 = đỏ |
| Title | `CPU Usage %` |

> **💡 Vì sao query này lại tính đúng CPU %?**
> Node Exporter **không** cung cấp thẳng "CPU đang dùng bao nhiêu %". Nó cho `node_cpu_seconds_total` — bộ đếm tích luỹ số **giây CPU** đã ở mỗi trạng thái (`idle`, `user`, `system`, `iowait`...). Bóc tách:
> - `rate(...{mode="idle"}[5m])` = tỉ lệ thời gian CPU **rảnh** trong 5 phút qua (giá trị 0..1 mỗi core).
> - `avg by(instance)(...)` = trung bình trên tất cả core của cùng một host → % rảnh trung bình.
> - `* 100` đổi sang phần trăm; `100 - ...` = **% bận** = 100% trừ đi % rảnh.
> Nói ngắn: "CPU bận = 100 trừ CPU rảnh". Dùng `idle` vì nó là mode ổn định, dễ tính nhất.

> **🧠 Mẹo — vì sao `[5m]` mà không phải `[1m]`?** `rate()` cần range vector đủ dài để "mượt" và chịu được vài lần scrape bị miss. `[5m]` với `scrape_interval=15s` là an toàn (có ~20 điểm dữ liệu). Range quá ngắn dễ ra `NaN` hoặc giật.

**Panel type — vì sao Time series?** CPU dao động liên tục theo thời gian; bạn cần thấy **xu hướng** (spike lúc mấy giờ, có tăng dần không). Time series (đường theo trục thời gian) là lựa chọn tự nhiên.

---

### Panel 2 — RAM % (Gauge)

**PromQL:**

```promql
(1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes) * 100
```

**Cấu hình panel:**

| Mục | Giá trị |
|---|---|
| Visualization | **Gauge** |
| Unit | **Percent (0-100)** |
| Min / Max | 0 / 100 |
| Thresholds | 75 = vàng, 90 = đỏ |
| Title | `RAM Usage %` |

> **💡 Vì sao dùng `MemAvailable` chứ không phải `MemFree`?**
> `MemFree` là RAM **hoàn toàn trống** — con số này thường thấp một cách "đáng sợ" vì Linux cố tình dùng RAM rảnh làm cache/buffer (và sẽ nhả ra khi app cần). `MemAvailable` là ước lượng của kernel về **lượng RAM thực sự có thể cấp cho app mới mà không phải swap** — đây mới là con số phản ánh đúng "còn bao nhiêu để dùng". Công thức: `1 - available/total` = tỉ lệ đã thực sự dùng, `* 100` ra phần trăm.

**Panel type — vì sao Gauge?** RAM % là một giá trị "mức độ đầy" hiện tại, có ngưỡng nguy hiểm rõ ràng (đầy = nguy cơ OOM). Gauge (đồng hồ kim) hiển thị **giá trị hiện tại so với thang 0-100 và vùng màu threshold** rất trực quan — liếc một cái biết ngay đang "xanh/vàng/đỏ".

---

### Panel 3 — Disk % (Stat)

**PromQL:**

```promql
100 - (node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"} * 100)
```

**Cấu hình panel:**

| Mục | Giá trị |
|---|---|
| Visualization | **Stat** |
| Unit | **Percent (0-100)** |
| Thresholds | 80 = vàng, 90 = đỏ |
| Graph mode | None (hoặc Area cho sparkline nhỏ) |
| Title | `Disk Usage % (/)` |

> **💡 Vì sao lọc `mountpoint="/"`?**
> Một host có nhiều filesystem: `/`, `/boot`, các mount tmpfs, overlay của Docker... Nếu không lọc, panel trả về nhiều dòng và bạn không biết nhìn cái nào. `/` là root filesystem — nơi thường đầy trước và gây sự cố (log phình, image Docker chất đống). Công thức: `100 - (còn trống / tổng * 100)` = % đã dùng.

**Panel type — vì sao Stat?** Disk % thay đổi **rất chậm** (không dao động từng giây như CPU). Bạn chủ yếu quan tâm **con số hiện tại là bao nhiêu** ("đang 82%"). Stat hiển thị một con số lớn, đổi màu theo threshold — gọn và rõ hơn cả Gauge cho loại metric "thay đổi chậm, quan tâm giá trị".

> **⚠️ Lỗi thường gặp — panel Disk trống rỗng:** Nếu chạy trên Docker Desktop (Mac/Windows), mountpoint bên trong container Node Exporter có thể không phải `/` mà là `/rootfs` hoặc khác. Chạy thử trong Prometheus `node_filesystem_size_bytes` (không lọc) để xem `mountpoint` thực tế có những giá trị gì, rồi sửa cho khớp.

---

### Panel 4 — Network I/O (Time series)

**PromQL — 2 query trong cùng một panel:**

Query A (nhận về — download):

```promql
rate(node_network_receive_bytes_total[5m])
```

Query B (gửi đi — upload). Bấm **+ Add query** để thêm query thứ hai:

```promql
rate(node_network_transmit_bytes_total[5m])
```

**Cấu hình panel:**

| Mục | Giá trị |
|---|---|
| Visualization | **Time series** |
| Unit | **bytes/sec (SI) → bytes/sec** |
| Legend | Query A: `RX (receive)`, Query B: `TX (transmit)` |
| Title | `Network I/O` |

> **💡 Vì sao lại `rate()` quanh `*_bytes_total`?**
> `node_network_receive_bytes_total` là **counter** — tổng byte tích luỹ từ khi máy khởi động, chỉ tăng. Bản thân nó vô nghĩa để nhìn (một con số khổng lồ luôn tăng). `rate(...[5m])` biến counter thành **tốc độ**: bao nhiêu **byte mỗi giây** đang chạy qua card mạng — đúng thứ ta muốn thấy. Đây là quy tắc vàng: **counter thì hầu như luôn bọc trong `rate()`/`irate()`/`increase()`**.

> **🧠 Mẹo:** Để tránh cộng gộp mọi interface (`eth0`, `lo`, `docker0`...) rối mắt, có thể lọc `{device!="lo"}` để bỏ loopback. Đặt đơn vị **bytes/sec (SI)** để Grafana tự đổi ra KB/s, MB/s cho dễ đọc.

**Panel type — vì sao Time series?** Lưu lượng mạng là dữ liệu thời gian điển hình, cần thấy 2 đường RX/TX chồng nhau để phát hiện burst hoặc bất thường theo thời gian.

Sau khi tạo đủ 4 panel, bấm **Save dashboard** (icon đĩa mềm góc trên phải), đặt tên **Infra Overview**.

> 📷 **Ảnh đề xuất:** Dashboard "Infra Overview" hoàn chỉnh với 4 panel: CPU (time series), RAM (gauge), Disk (stat), Network I/O (time series 2 đường).

---

## Bước 5 — Thêm biến `$instance` để lọc theo host

Hiện các panel đang hiển thị mọi instance. Khi bạn có nhiều host, bạn muốn một **dropdown** để chọn xem host nào.

1. Mở dashboard → icon **⚙ Settings** (góc trên phải) → tab **Variables** → **Add variable** (hoặc **New variable**).
2. Điền:

| Trường | Giá trị |
|---|---|
| **Type** | Query |
| **Name** | `instance` |
| **Data source** | Prometheus |
| **Query** | `label_values(node_cpu_seconds_total, instance)` |
| **Refresh** | On dashboard load |
| Multi-value / Include All | tuỳ chọn (bật nếu muốn xem tất cả cùng lúc) |

3. **Apply / Save**. Một dropdown `instance` xuất hiện ở đầu dashboard.

4. Bây giờ **sửa từng panel** để dùng biến. Ví dụ Panel CPU đổi thành:

```promql
100 - (avg by(instance)(rate(node_cpu_seconds_total{instance="$instance", mode="idle"}[5m])) * 100)
```

Tương tự chèn `{instance="$instance"}` vào selector của các panel RAM, Disk, Network.

> **💡 Vì sao dùng variable thay vì sửa query mỗi lần?**
> - **Một dashboard, tái dùng cho mọi host:** thay vì copy 10 dashboard cho 10 server, bạn có **một** dashboard và đổi dropdown.
> - **`label_values(...)` tự động cập nhật:** thêm server mới vào Prometheus → nó tự xuất hiện trong dropdown, không phải sửa dashboard.
> - **Tương tác nhanh khi có sự cố:** đang điều tra, bạn gạt dropdown qua từng host để so sánh trong vài giây.
> - **Chia sẻ được:** URL Grafana nhúng luôn giá trị biến (`?var-instance=...`), gửi cho đồng nghiệp là họ thấy đúng host bạn đang xem.

**Kiểm chứng:** đổi dropdown `instance` → cả 4 panel cập nhật theo host được chọn. Nếu chỉ một host thì bạn thấy đúng một lựa chọn — vẫn hoạt động.

> **⚠️ Lỗi thường gặp — panel trống sau khi thêm `$instance`:** thường do giá trị biến không khớp label thực tế (vd biến là `node-exporter:9100` nhưng metric có `instance="node-exporter:9100"` khác chút). Kiểm tra bằng cách chạy `label_values(up, instance)` trong Explore để xem giá trị thật, và đảm bảo bạn đã bọc `"$instance"` trong nháy kép nếu giá trị có dấu `:`.

> 📷 **Ảnh đề xuất:** Đầu dashboard có dropdown "instance" đang mở, hiển thị danh sách host; bên dưới các panel cập nhật theo lựa chọn.

---

## Bước 6 — Threshold & Đơn vị (tổng kết)

Bạn đã đặt rải rác ở từng panel. Đây là bảng tổng hợp để rà lại:

| Panel | Đơn vị (Unit) | Threshold vàng | Threshold đỏ |
|---|---|---|---|
| CPU % | Percent (0-100) | 70 | 85 |
| RAM % | Percent (0-100) | 75 | 90 |
| Disk % | Percent (0-100) | 80 | 90 |
| Network I/O | bytes/sec (SI) | (không đặt ngưỡng cứng) | — |

> **💡 Vì sao threshold & đơn vị lại quan trọng đến vậy?**
> - **Đơn vị** biến con số thô thành ngữ nghĩa: `83000000` khó đọc, nhưng "83 MB/s" hoặc "83%" thì hiểu ngay. Chọn sai đơn vị (vd để "short" cho phần trăm) làm biểu đồ vô nghĩa.
> - **Threshold** biến dashboard từ "bảng số" thành "hệ thống cảnh báo trực quan": mắt người bắt **màu** nhanh hơn nhiều so với đọc số. Đỏ = hành động ngay. Đây là nền tảng để sau này dựng **alert rule** (Session sau).

> **🧠 Mẹo:** Network không nên đặt threshold cố định vì "bao nhiêu là cao" phụ thuộc băng thông từng máy (100Mbps vs 10Gbps). Với CPU/RAM/Disk thì % có ngưỡng phổ quát nên đặt threshold rất hợp lý.

---

## Bước 7 — Import dashboard cộng đồng: Node Exporter Full (ID 1860)

Thay vì tự vẽ hàng chục panel, cộng đồng đã có sẵn dashboard chất lượng cao. **Node Exporter Full** (ID `1860`) là dashboard nổi tiếng nhất cho Node Exporter.

**Cách import:**

1. Menu trái → **Dashboards** → **New** → **Import**.
2. Ở ô **Import via grafana.com**, nhập `1860` → bấm **Load**.
3. Ở màn hình tiếp theo, chọn **Prometheus data source** (chọn data source Prometheus bạn đã tạo) → **Import**.

**Kết quả mong đợi:** một dashboard đồ sộ hiện ra với hàng chục panel: CPU chi tiết theo mode, memory breakdown, disk I/O, network theo từng interface, file descriptors, context switches...

> **💡 Vì sao nên import dashboard cộng đồng dù đã tự làm?**
> Không phải để thay dashboard của bạn, mà để **học cách người có kinh nghiệm tổ chức**:
> - Cách họ **nhóm panel theo Row** (CPU / Memory / Disk / Network).
> - Cách họ viết **PromQL nâng cao** (bạn có thể mở từng panel bấm "Edit" để xem query, chép về học).
> - Cách họ dùng **variable** `$job`, `$node` chuyên nghiệp.
> - Cách chọn **panel type & đơn vị** cho từng loại metric.

**So sánh nhanh hai dashboard:**

| Tiêu chí | Infra Overview (bạn tự làm) | Node Exporter Full (1860) |
|---|---|---|
| Số panel | 4 (gọn, nắm được đại cục) | Hàng chục (chi tiết sâu) |
| Mục đích | Liếc nhanh sức khoẻ hệ thống | Điều tra sâu khi có sự cố |
| Hiểu từng dòng query | Có (bạn tự viết) | Cần đọc để hiểu |
| Bảo trì | Bạn tự kiểm soát | Do cộng đồng cập nhật |

> **🧠 Mẹo thực chiến:** Đội vận hành thường có **cả hai loại**: một dashboard "overview" 4-6 panel để cắm lên màn hình lớn (NOC), và dashboard "full" như 1860 để "khoan sâu" (drill-down) khi overview báo đỏ. Đây chính là hai lớp bạn vừa dựng.

> **⚠️ Lỗi thường gặp — import xong panel toàn "No data":** gần như luôn do (1) chưa chọn đúng data source Prometheus lúc import, hoặc (2) label của bạn khác dashboard giả định (dashboard 1860 dùng biến `$job`, `$node` — vào Settings kiểm tra query của biến có khớp label thực tế trong Prometheus của bạn không).

> 📷 **Ảnh đề xuất:** Màn hình Import dashboard với ô "Import via grafana.com" đang điền số 1860, và bên dưới là dashboard Node Exporter Full sau khi import thành công.

---

## Checklist nghiệm thu Lab 3

Đánh dấu hoàn thành khi bạn tự làm được tất cả:

- [ ] Grafana chạy được ở `http://localhost:3000`, 3 container UP.
- [ ] Đã **đổi mật khẩu** admin mặc định (không còn `admin/admin`).
- [ ] Data source Prometheus kết nối thành công ("Data source is working"), URL dùng **tên service** `http://prometheus:9090` chứ không phải `localhost`.
- [ ] Đã tạo data source bằng **provisioning file** `datasources.yml` và giải thích được vì sao nên provisioning.
- [ ] Dashboard **"Infra Overview"** có đủ **4 panel** hiển thị **dữ liệu thật**:
  - [ ] CPU % (Time series) — PromQL đúng.
  - [ ] RAM % (Gauge) — dùng `MemAvailable`.
  - [ ] Disk % (Stat) — lọc `mountpoint="/"`.
  - [ ] Network I/O (Time series, RX + TX) — bọc `rate()`.
- [ ] Mỗi panel đã đặt **đơn vị** đúng (Percent / bytes/sec) và **threshold** màu.
- [ ] Có biến `$instance`; đổi dropdown thì **cả 4 panel cập nhật đúng theo host**.
- [ ] Đã **import dashboard 1860** (Node Exporter Full) và nói được 2 điểm khác biệt so với dashboard tự làm.

> **🧠 Chốt lại:** Bạn vừa hoàn tất mắt xích thứ hai của observability: **Metrics (Prometheus) → Trực quan hoá (Grafana)**. Ở các lab sau, dashboard này chính là "màn hình đầu tiên bạn nhìn vào" khi có sự cố (Session 4 — Troubleshooting) và là nền để dựng **alert** tự động.
