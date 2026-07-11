---
title: "Bài 2 — Prometheus & Exporters: thu thập metrics"
session: 2
duration: "90 phút"
description: "Cài đặt Prometheus, hiểu scrape_configs, vai trò của exporter và cách thu thập metrics từ Node/DB Exporter — kèm lý do đằng sau mô hình pull."
order: 2
---

## Tại sao bài này quan trọng

Ở Bài 1 bạn đã có "bản đồ" observability và biết Prometheus đứng ở đâu trong bức tranh Metrics – Logs – Traces. Nhưng bản đồ không giúp bạn sống sót qua một đêm trực khi dashboard trống trơn vì… chẳng có metric nào chảy vào. Bài này là nơi bạn tự tay dựng "đường ống" đó.

Đây là bài **nền móng** của cả buổi học. Grafana ở Bài 3 chỉ đẹp khi Prometheus có dữ liệu. Troubleshooting ở Bài 4 chỉ làm được khi bạn hiểu vì sao một target lại `DOWN`. Nếu bạn cấu hình sai `scrape_interval`, đặt label lung tung, hay không hiểu tại sao cần exporter, thì mọi thứ phía sau sẽ "rác vào, rác ra".

Điều tôi muốn bạn rút ra không phải là "gõ lệnh nào để chạy", mà là **hiểu mô hình pull của Prometheus** và các đánh đổi (trade-off) đằng sau từng dòng config. Khi hiểu *tại sao*, bạn sẽ tự debug được 90% sự cố scrape mà không cần Google.

> **💡 Vì sao:** Rất nhiều người mới dựng được Prometheus trong 5 phút nhờ copy-paste, nhưng đến khi target DOWN thì bó tay vì chưa bao giờ hiểu cơ chế. Bài này ưu tiên *why* để bạn tự chủ.

---

## Prometheus hoạt động theo mô hình PULL — và tại sao

Trước khi cài, phải nắm nguyên lý cốt lõi: **Prometheus chủ động đi "kéo" (pull) metrics** từ các mục tiêu, chứ không ngồi chờ ai đó "đẩy" (push) tới.

Cụ thể: cứ sau mỗi chu kỳ (`scrape_interval`), Prometheus gửi một HTTP GET tới đường dẫn `/metrics` của từng target, đọc về một cục text theo định dạng riêng, rồi lưu vào TSDB (Time Series Database) kèm timestamp.

![Kiến trúc Prometheus](https://prometheus.io/assets/architecture.png)

Mô hình pull nghe có vẻ ngược đời (sao không để service tự báo cáo?), nhưng nó có lý do rất thực dụng:

| Ưu điểm của PULL | Vì sao quan trọng |
|---|---|
| Prometheus biết chính xác danh sách target | Nếu một target không trả lời → chắc chắn nó *chết* hoặc *mất mạng*, không phải "quên đẩy" |
| Metric `up` miễn phí | Mỗi lần scrape, Prometheus tự sinh metric `up` (1=sống, 0=chết) → có health check sẵn |
| Không cần mở cổng ra ngoài từ service | Service chỉ cần expose `/metrics` nội bộ; Prometheus đi vào lấy |
| Dễ chạy thử bằng tay | Bạn `curl` `/metrics` là thấy y hệt cái Prometheus thấy |

> **⚠️ Lưu ý:** Pull không hợp với **job ngắn hạn** (batch job chạy 2 giây rồi tắt) — Prometheus chưa kịp scrape thì nó đã chết. Trường hợp này mới cần **Pushgateway** (một ngoại lệ push). Đừng lạm dụng Pushgateway cho service thường trực; đó là anti-pattern phổ biến.

---

## Cài Prometheus bằng Docker & Docker Compose

### Cách nhanh nhất: một lệnh `docker run`

```bash
docker run -d \
  --name prometheus \
  -p 9090:9090 \
  -v "$(pwd)/prometheus.yml:/etc/prometheus/prometheus.yml" \
  prom/prometheus
```

Giải thích từng phần để bạn hiểu, không phải học vẹt:

- `-p 9090:9090` — Prometheus phục vụ Web UI + API ở cổng 9090.
- `-v ...prometheus.yml:/etc/prometheus/prometheus.yml` — **mount** file config từ máy bạn vào đúng vị trí mặc định bên trong container. Đây là mấu chốt: config nằm *ngoài* container để bạn sửa mà không cần build lại image.

> **💡 Vì sao mount config thay vì copy vào image?** Vì config sẽ thay đổi liên tục (thêm target, sửa interval). Mount giúp bạn "sửa file → reload" mà container vẫn nguyên. Nếu bạn `COPY` config vào image, mỗi lần đổi target lại phải build image mới — cực kỳ phiền.

### Cách nên dùng trong thực tế: Docker Compose

Trong lab, bạn sẽ chạy *nhiều* container (Prometheus + các exporter) và chúng cần "gọi tên nhau". Docker Compose giải quyết việc này gọn gàng:

```yaml
# docker-compose.yml
services:
  prometheus:
    image: prom/prometheus
    container_name: prometheus
    ports:
      - "9090:9090"
    volumes:
      - ./prometheus.yml:/etc/prometheus/prometheus.yml
      - prom_data:/prometheus          # giữ TSDB khi restart
    command:
      - '--config.file=/etc/prometheus/prometheus.yml'
      - '--storage.tsdb.retention.time=15d'   # giữ dữ liệu 15 ngày

  node-exporter:
    image: prom/node-exporter
    container_name: node-exporter
    ports:
      - "9100:9100"

volumes:
  prom_data:
```

Cấu trúc thư mục gọn gàng nên như sau:

```
monitoring-lab/
├── docker-compose.yml
├── prometheus.yml          # config chính, được mount vào Prometheus
└── (dữ liệu TSDB nằm trong Docker volume prom_data)
```

> **💡 Vì sao dùng named volume `prom_data`?** Nếu không, mỗi lần `docker compose down` là mất sạch dữ liệu lịch sử. Named volume giúp TSDB tồn tại qua các lần restart — quan trọng khi bạn muốn xem xu hướng vài ngày.

> **🧠 Mẹo:** Điểm vàng của Compose là **service name trở thành hostname**. Trong `prometheus.yml`, bạn trỏ tới `node-exporter:9100` chứ không phải `localhost:9100` hay IP. Compose tự lo DNS nội bộ giữa các container. Đây là lỗi #1 của người mới: dùng `localhost` bên trong container Prometheus và không hiểu sao target DOWN.

---

## Giải phẫu `prometheus.yml`

Đây là "bộ não" của Prometheus. Hiểu file này = hiểu 70% Prometheus. Ta mổ xẻ từng khối:

```yaml
global:
  scrape_interval: 15s        # bao lâu scrape một lần (mặc định cho mọi job)
  scrape_timeout: 10s         # chờ tối đa bao lâu cho một lần scrape
  evaluation_interval: 15s    # bao lâu đánh giá alert/recording rules một lần

scrape_configs:
  - job_name: 'prometheus'    # tự giám sát chính mình
    static_configs:
      - targets: ['localhost:9090']

  - job_name: 'node'
    static_configs:
      - targets: ['node-exporter:9100']
        labels:
          env: 'lab'          # label tĩnh gắn cho mọi metric của job này
          team: 'infra'

  - job_name: 'mysql'
    static_configs:
      - targets: ['mysql-exporter:9104']
```

### `global` — mặc định chung

`scrape_interval` ở đây là giá trị mặc định; mỗi job có thể ghi đè riêng. `scrape_timeout` phải **nhỏ hơn** `scrape_interval` — không thì lần scrape sau chồng lên lần trước.

### `scrape_configs` — trái tim của config

Mỗi phần tử là một **job** — một nhóm target cùng loại. Các khái niệm cần thuộc:

- `job_name` — tên nhóm, tự động thành label `job="node"` trên mọi metric. Dùng để phân biệt "metric này đến từ đâu".
- `targets` — danh sách `host:port` mà Prometheus sẽ scrape.
- `static_configs` — khai báo target *cứng* (gõ tay). Đủ dùng cho lab; production thường dùng **service discovery** (k8s, Consul) để tự phát hiện target.
- `labels` — nhãn tĩnh gắn thêm, ví dụ `env`, `team`, `datacenter`.

> **💡 Vì sao mặc định là `/metrics`?** Prometheus giả định đường dẫn `/metrics` và scheme `http`. Nếu exporter của bạn expose ở `/actuator/prometheus` (Spring Boot) hay chạy HTTPS, bạn khai báo `metrics_path` và `scheme` trong job. Không khai báo đúng → scrape 404 → target DOWN.

### `scrape_interval`: đánh đổi giữa độ chi tiết và tải/dung lượng

Đây là quyết định **có trade-off thật sự**, không phải "càng nhỏ càng tốt".

| `scrape_interval` | Độ chi tiết | Tải & dung lượng |
|---|---|---|
| 5s | Rất mịn, bắt được spike ngắn | Gấp 3 lần dữ liệu, CPU/RAM/disk cao hơn |
| 15s | Cân bằng (khuyến nghị mặc định) | Hợp lý cho hầu hết hạ tầng |
| 60s | Thô, dễ bỏ lỡ spike ngắn | Nhẹ, tiết kiệm |

Tính nhanh để thấy rõ: mỗi time series lưu ~1–2 bytes/mẫu (sau nén). Giả sử bạn có **10.000 series**.

- Ở 15s: 4 mẫu/phút → ~57.6 triệu mẫu/ngày.
- Ở 5s: 12 mẫu/phút → gấp 3, tức ~172 triệu mẫu/ngày.

Nhân với hàng tháng lưu trữ, con số disk phình ra rất nhanh.

> **⚠️ Lưu ý:** `scrape_interval` phải **≤ khoảng thời gian trong `rate()`** bạn dùng ở PromQL. Quy tắc kinh nghiệm: cửa sổ `rate()` nên chứa **ít nhất 4 mẫu**. Nếu scrape 60s mà viết `rate(...[1m])` → chỉ có 1 mẫu → PromQL trả về rỗng hoặc sai. Đây là lý do người ta hay dùng `rate(...[5m])` với scrape 15s.

> **🧠 Mẹo:** Đừng đặt `scrape_interval` đồng loạt 5s cho toàn hệ thống chỉ vì "cho chắc". Hãy đặt 15s làm nền, chỉ hạ xuống 5s cho vài job thật sự cần độ mịn cao (ví dụ latency của service quan trọng). Tối ưu có chọn lọc.

### Relabeling cơ bản — dọn dẹp nhãn trước khi lưu

Relabeling là bước Prometheus *biến đổi label* trước khi lưu metric. Người mới chưa cần thành thạo, nhưng nên hiểu ý tưởng:

```yaml
  - job_name: 'node'
    static_configs:
      - targets: ['node-exporter:9100']
    relabel_configs:
      # Đổi label 'instance' từ 'node-exporter:9100' thành tên gọn 'web-01'
      - source_labels: [__address__]
        target_label: instance
        replacement: 'web-01'
```

> **💡 Vì sao cần relabeling?** Trong môi trường lớn (nhất là k8s service discovery), target sinh ra hàng loạt label kỹ thuật dài dòng (`__meta_kubernetes_pod_...`). Relabeling giúp bạn *giữ lại cái cần, bỏ cái thừa, đặt lại tên dễ đọc*. Ở lab tĩnh, bạn hầu như không cần; nhưng biết nó tồn tại để sau này không hoảng.

---

## Exporter là gì và TẠI SAO nhất định phải có

Đây là hiểu lầm lớn nhất của người mới: "Prometheus tự đo được server chứ?" — **Không**.

Prometheus **chỉ biết một việc duy nhất**: gửi HTTP GET và đọc text theo đúng **định dạng Prometheus exposition format**. Nó không biết đọc `/proc`, không biết nói chuyện với MySQL, không hiểu SNMP. Nó chỉ đọc được thứ giống thế này:

```
# HELP node_cpu_seconds_total Seconds the CPUs spent in each mode.
# TYPE node_cpu_seconds_total counter
node_cpu_seconds_total{cpu="0",mode="idle"} 12345.67
node_cpu_seconds_total{cpu="0",mode="user"} 234.56
```

**Exporter** chính là "phiên dịch viên": nó lấy dữ liệu từ nguồn gốc (kernel, database, thiết bị mạng…) rồi *dịch* sang định dạng `/metrics` mà Prometheus hiểu.

> **💡 Vì sao thiết kế tách rời như vậy?** Đây là quyết định kiến trúc thông minh. Prometheus core giữ nhỏ gọn, không phải biết cách nói chuyện với hàng trăm hệ thống. Cộng đồng viết exporter cho *mọi thứ* — MySQL, Postgres, Redis, Kafka, Nginx, router... Prometheus chỉ cần biết duy nhất một "ngôn ngữ chung". Tách rời = mở rộng vô hạn.

Hệ sinh thái exporter phổ biến:

| Exporter | Đo cái gì | Cổng mặc định |
|---|---|---|
| **node_exporter** | Metric OS của một máy Linux (CPU, RAM, disk, network) | 9100 |
| **cAdvisor** | Metric tài nguyên của từng **container** | 8080 |
| **blackbox_exporter** | Thăm dò từ ngoài: HTTP/TCP/ICMP/DNS có sống không, tốn bao lâu | 9115 |
| **mysqld_exporter** | Metric của MySQL (connections, queries, buffer pool) | 9104 |
| **postgres_exporter** | Metric của PostgreSQL | 9187 |

> **🧠 Mẹo:** Trước khi tự viết exporter, hãy tìm trên [prometheus.io/docs/instrumenting/exporters](https://prometheus.io/docs/instrumenting/exporters/). 99% thứ bạn cần đã có sẵn. Chỉ code exporter riêng khi đo *logic nghiệp vụ đặc thù* của ứng dụng bạn (số đơn hàng, số user online…).

---

## Node Exporter — mắt nhìn vào hệ điều hành

`node_exporter` là exporter bạn dùng nhiều nhất: nó phơi bày sức khỏe của một máy chủ. Chạy nó:

```bash
docker run -d --name node-exporter -p 9100:9100 prom/node-exporter
```

Rồi `curl http://localhost:9100/metrics` để nhìn dữ liệu thô. Các nhóm metric quan trọng cần thuộc mặt:

| Nhóm | Metric tiêu biểu | Ý nghĩa |
|---|---|---|
| CPU | `node_cpu_seconds_total{mode="..."}` | Tổng số giây CPU ở từng chế độ (idle/user/system/iowait) |
| Memory | `node_memory_MemAvailable_bytes`, `node_memory_MemTotal_bytes` | RAM còn dùng được / tổng RAM |
| Filesystem | `node_filesystem_avail_bytes`, `node_filesystem_size_bytes` | Dung lượng disk còn trống / tổng |
| Network | `node_network_receive_bytes_total`, `node_network_transmit_bytes_total` | Byte nhận/gửi trên interface |

### Counter vs Gauge — và TẠI SAO counter cần `rate()`

Đây là khái niệm **quan trọng bậc nhất** của bài, hiểu sai là viết PromQL sai cả buổi.

**Gauge** — giá trị có thể *lên xuống* tự do, đọc là hiểu ngay:
- `node_memory_MemAvailable_bytes` = 2GB nghĩa là "ngay lúc này còn 2GB RAM". Xong.

**Counter** — giá trị **chỉ tăng** (chỉ reset khi tiến trình khởi động lại):
- `node_cpu_seconds_total{mode="idle"}` = 12345 nghĩa là "từ lúc boot đến giờ, CPU đã idle tổng cộng 12345 giây". Con số này **luôn tăng**.

Vấn đề: bản thân con số counter *gần như vô nghĩa*. Biết CPU đã idle 12345 giây kể từ boot thì giúp được gì? Cái ta thật sự muốn biết là **"tốc độ tăng"** — mỗi giây gần đây CPU idle bao nhiêu? Đó là lúc `rate()` xuất hiện:

```promql
# % CPU đang được sử dụng (không tính idle), trung bình trong 5 phút
100 - (avg by(instance)(rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100)
```

`rate(counter[5m])` = "tính độ dốc trung bình mỗi giây, dựa trên các mẫu trong 5 phút qua". Nó biến một con số tích luỹ khô khan thành **tốc độ** — thứ ta thực sự quan tâm.

> **💡 Vì sao counter chỉ tăng lại là thiết kế tốt?** Vì nó *chống mất mẫu*. Giả sử Prometheus lỡ mất 1 lần scrape (mạng chớp tắt). Với counter, lần scrape sau vẫn có tổng tích luỹ đầy đủ → `rate()` vẫn tính đúng. Nếu là gauge "số request trong 15s vừa rồi", mất một mẫu là mất luôn dữ liệu đoạn đó. Counter + `rate()` bền vững hơn hẳn.

> **⚠️ Lưu ý:** Đừng bao giờ `sum()` một counter theo thời gian rồi tưởng là "tổng số". Và đừng dùng `rate()` cho gauge — vô nghĩa. Quy tắc: **counter → luôn bọc `rate()`/`increase()`; gauge → dùng trực tiếp**. `rate()` cũng đủ thông minh để tự xử lý khi counter reset về 0 (tiến trình restart).

---

## Database Exporter — và những rủi ro đi kèm

Với DB, bạn dùng `mysqld_exporter` hoặc `postgres_exporter`. Điểm khác biệt then chốt so với node_exporter: **exporter DB phải đăng nhập vào database** để chạy truy vấn thu thập số liệu. Điều này kéo theo cả tiện ích lẫn rủi ro.

```yaml
  mysql-exporter:
    image: prom/mysqld-exporter
    container_name: mysql-exporter
    ports:
      - "9104:9104"
    environment:
      # DSN = Data Source Name: exporter dùng nó để kết nối MySQL
      - DATA_SOURCE_NAME=exporter:StrongPass@(mysql:3306)/
    depends_on:
      - mysql
```

Metric DB hữu ích thường theo dõi:

| Metric (MySQL) | Vì sao quan tâm |
|---|---|
| `mysql_global_status_threads_connected` | Số kết nối hiện tại — sát ngưỡng `max_connections` là báo động (nhớ Case C ở Bài 4!) |
| `mysql_global_status_slow_queries` | Truy vấn chậm tăng → có query cần tối ưu |
| `mysql_global_status_queries` | Tổng lượng query (counter) → `rate()` ra QPS |
| `mysql_up` | Exporter có kết nối được DB không |

### TẠI SAO cần DSN/quyền và rủi ro bảo mật

`DATA_SOURCE_NAME` (DSN) chứa **user, mật khẩu, host** của DB. Exporter cần nó để đăng nhập và chạy `SHOW GLOBAL STATUS`, đọc `performance_schema`… Đây là điểm nhạy cảm:

> **⚠️ Lưu ý (bảo mật):**
> - **Cấp quyền tối thiểu (least privilege).** Đừng đưa user `root` cho exporter. Tạo user riêng chỉ có quyền đọc trạng thái:
>   ```sql
>   CREATE USER 'exporter'@'%' IDENTIFIED BY 'StrongPass';
>   GRANT PROCESS, REPLICATION CLIENT, SELECT ON *.* TO 'exporter'@'%';
>   ```
> - **Đừng nhét mật khẩu vào `prometheus.yml` hay commit lên Git.** Dùng biến môi trường, Docker secret, hoặc file `.my.cnf` mount riêng.
> - **Endpoint `/metrics` không có auth mặc định.** Ai vào được cổng 9104 là đọc được toàn bộ metric DB (số kết nối, tên bảng qua một số exporter…). Trong production, chặn firewall để chỉ Prometheus truy cập được.

> **💡 Vì sao rủi ro này đáng lo?** Exporter là "cầu nối" giữa vùng monitoring và vùng dữ liệu. Nếu bị lộ DSN, kẻ tấn công có credential vào thẳng DB. Monitoring không được phép trở thành lỗ hổng bảo mật — nguyên tắc "least privilege + không lộ secret" là bắt buộc, không phải tuỳ chọn.

---

## Kiểm tra `Status → Targets` — nơi bạn nhìn "sự thật"

Sau khi chạy, mở `http://localhost:9090` → menu **Status → Targets**. Đây là màn hình bạn sẽ mở đầu tiên mỗi khi nghi ngờ có gì đó sai.

Với mỗi target, Prometheus cho biết:

- **State**: `UP` (xanh) hoặc `DOWN` (đỏ).
- **Last Scrape**: lần scrape gần nhất cách đây bao lâu.
- **Scrape Duration**: lần scrape đó tốn bao nhiêu mili giây.
- **Error**: nếu DOWN, thông báo lỗi cụ thể (connection refused, timeout, 404…).

> 📷 **Ảnh đề xuất:** Ảnh chụp màn hình trang Status → Targets của Prometheus với vài target UP (xanh) và một target DOWN (đỏ) kèm dòng lỗi · từ khoá tìm: "prometheus status targets page up down"

### Metric `up` — người bạn thân của SRE

Mỗi lần scrape, Prometheus tự sinh một metric đặc biệt:

```promql
up                    # 1 = scrape thành công, 0 = thất bại
up == 0               # liệt kê mọi target đang chết
up{job="mysql"}       # chỉ xét job mysql
```

`up` là metric đầu tiên bạn nên query để "điểm danh" toàn hệ thống. Alert `up == 0` là alert cơ bản nhất mà mọi hệ thống nên có.

Ngoài ra còn `scrape_duration_seconds` — thời gian mỗi lần scrape. Nếu con số này leo cao dần, có thể exporter đang quá tải hoặc target trả về quá nhiều metric.

### TẠI SAO một target lại DOWN?

Đây chính là "mồi" dẫn sang Bài 4 (Troubleshooting). Khi thấy đỏ, đọc dòng **Error** và suy luận:

| Thông báo lỗi | Nguyên nhân thường gặp | Cách kiểm chứng |
|---|---|---|
| `connection refused` | Exporter chưa chạy / chết / sai cổng | `docker ps`, `docker logs <exporter>` |
| `context deadline exceeded` | Timeout — target quá chậm hoặc nghẽn mạng | `curl` thử `/metrics`, xem có treo không |
| `no such host` | Sai hostname (dùng `localhost` thay vì service name) | Kiểm tra tên trong `targets` khớp Compose |
| `server returned HTTP 404` | Sai `metrics_path` | Kiểm tra đường dẫn `/metrics` đúng chưa |
| `connection reset` | Firewall chặn, hoặc scheme sai (http vs https) | Kiểm tra network policy, `scheme` |

Quy trình debug 3 bước khi target DOWN:

1. **Từ trong container Prometheus, tự tay scrape thử.** Đây là bài kiểm tra vàng:
   ```bash
   docker exec -it prometheus wget -qO- http://node-exporter:9100/metrics | head
   ```
   Nếu lệnh này ra metric → Prometheus *có thể* thấy target, lỗi nằm ở config. Nếu lệnh này cũng lỗi → vấn đề ở mạng/exporter, không phải Prometheus.
2. **Kiểm tra exporter còn sống không:** `docker ps` và `docker logs <exporter>`.
3. **Đối chiếu hostname & port** trong `prometheus.yml` với tên service trong `docker-compose.yml`.

> **🧠 Mẹo:** 80% ca target DOWN của người mới là do **dùng `localhost` bên trong container Prometheus**. Nhớ: `localhost` trong container Prometheus trỏ về *chính container đó*, không phải máy host hay container khác. Luôn dùng **service name** của Compose.

> **⚠️ Lưu ý:** Sau khi sửa `prometheus.yml`, phải nạp lại config. Hoặc `docker restart prometheus`, hoặc (nếu chạy với cờ `--web.enable-lifecycle`) gọi `curl -X POST http://localhost:9090/-/reload`. Sửa file mà quên reload → tưởng config sai, thực ra Prometheus vẫn đọc bản cũ.

---

## Best practice: labels nhất quán & tránh high-cardinality

Đây là phần **quyết định Prometheus của bạn sống hay chết về lâu dài**. Nghe hàn lâm nhưng cực kỳ thực tế.

### Cardinality là gì?

Mỗi tổ hợp **tên metric + tập label** tạo ra một **time series** riêng, và Prometheus lưu mỗi series như một luồng dữ liệu độc lập trong bộ nhớ. **Cardinality** = số lượng time series khác nhau.

Ví dụ metric `http_requests_total`:
- Thêm label `method` (5 giá trị) × `status` (6 giá trị) = 30 series. Ổn.
- Thêm label `user_id` (1 triệu user) = **1 triệu series**. Thảm hoạ.

### TẠI SAO high-cardinality làm nổ TSDB

Prometheus giữ **chỉ mục của mọi active series trong RAM**. Mỗi series tốn bộ nhớ, tốn disk, làm chậm query. Khi cardinality bùng nổ:

- RAM tăng vọt → Prometheus **OOMKilled** (chết vì hết bộ nhớ — bạn sẽ gặp lại thuật ngữ này ở Bài 4).
- Query chậm dần → dashboard Grafana quay vòng vòng.
- Disk phình to → hết chỗ lưu.

> **⚠️ Lưu ý:** Nguyên nhân high-cardinality kinh điển là **đưa giá trị vô hạn/không giới hạn vào label**: `user_id`, `email`, `request_id`, `session_id`, `full_url` có query string, timestamp, IP người dùng… Mỗi giá trị mới = một series mới vĩnh viễn. Đây là cách nhanh nhất để giết một Prometheus.

Nguyên tắc chọn label:

| Nên làm label | KHÔNG nên làm label |
|---|---|
| `env`, `region`, `datacenter` | `user_id`, `email`, `order_id` |
| `job`, `instance`, `service` | `request_id`, `trace_id`, `session_id` |
| `method`, `status_code`, `endpoint` (đã gom nhóm) | `url` đầy đủ có query string |
| Giá trị **có giới hạn, đếm được** | Giá trị **vô hạn hoặc tăng không kiểm soát** |

> **💡 Vì sao "endpoint đã gom nhóm" mới đúng?** Đừng để label `path=/users/12345`, `/users/67890`… (mỗi ID một series). Hãy gom thành `path=/users/:id` — một series duy nhất cho cả triệu user. Chi tiết từng user thuộc về **logs/traces** (Bài 4), không phải metrics. Metrics là để nhìn *xu hướng tổng thể*, không phải tra cứu từng cá thể.

Và giữ label **nhất quán** giữa các job: đừng chỗ thì `env`, chỗ thì `environment`, chỗ thì `stage`. Không nhất quán → PromQL `sum by(env)` bỏ sót dữ liệu, dashboard sai âm thầm.

> **🧠 Mẹo:** Kiểm tra sức khoẻ cardinality bằng chính Prometheus:
> ```promql
> topk(10, count by(__name__)({__name__=~".+"}))
> ```
> Câu này liệt kê 10 metric có nhiều series nhất — thủ phạm high-cardinality thường lộ diện ngay ở đây.

---

## Tóm tắt

- **Prometheus dùng mô hình pull**: chủ động scrape `/metrics` qua HTTP. Ưu điểm là biết chính xác target sống/chết (metric `up` miễn phí); nhược điểm là không hợp job ngắn hạn (cần Pushgateway).
- **Cài bằng Docker/Compose**, mount `prometheus.yml` từ ngoài vào để sửa nhanh; dùng named volume để giữ TSDB; dùng **service name** làm hostname giữa các container.
- **`prometheus.yml`** gồm `global` (mặc định) và `scrape_configs` (các job, target, label). `scrape_interval` là đánh đổi **độ chi tiết ↔ tải/dung lượng**, và phải đủ nhỏ để `rate()` có ≥4 mẫu.
- **Exporter là phiên dịch viên** dịch dữ liệu nguồn sang định dạng Prometheus — cần thiết vì Prometheus chỉ đọc được một "ngôn ngữ" duy nhất. Node Exporter cho OS, DB exporter cho database.
- **Counter chỉ tăng, phải bọc `rate()`**; gauge dùng trực tiếp. Đây là gốc rễ của mọi PromQL đúng.
- **DB exporter cần DSN/quyền** → áp dụng least privilege, không lộ secret, chặn firewall endpoint.
- **Status → Targets** là nơi nhìn sự thật: `UP/DOWN`, `up` metric, `scrape_duration`. Target DOWN thường do sai hostname/port, exporter chết, hoặc timeout — dẫn thẳng sang Bài 4.
- **Tránh high-cardinality**: không đưa giá trị vô hạn (`user_id`, `request_id`…) vào label, kẻo TSDB nổ RAM và Prometheus bị OOMKilled.

Giờ là lúc tự tay làm. Qua **[Lab 1 & 2](/bai-giai/lab-01-02-prometheus)** để dựng Node Exporter + DB Exporter, cấu hình Prometheus scrape chúng, và xác nhận tất cả target UP.

## Câu hỏi tự kiểm tra

1. Vì sao Prometheus chọn mô hình **pull** thay vì push? Nêu một tình huống mà pull *không* phù hợp và cách xử lý.
2. Bạn đặt `scrape_interval: 60s` nhưng viết `rate(node_cpu_seconds_total[1m])` và query trả về rỗng. Giải thích nguyên nhân và cách sửa.
3. Phân biệt **counter** và **gauge**. Tại sao `node_cpu_seconds_total` bắt buộc phải dùng `rate()` mới có ý nghĩa?
4. Một target hiện `DOWN` với lỗi `connection refused`. Liệt kê 3 bước bạn sẽ làm để chẩn đoán, theo thứ tự.
5. Giải thích **high-cardinality** làm hỏng Prometheus như thế nào. Cho một ví dụ label "độc" và cách thay thế cho đúng.
