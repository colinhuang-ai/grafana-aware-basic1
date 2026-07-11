---
title: "Bài 3 — Grafana & PromQL: truy vấn và trực quan hóa"
session: 3
duration: "80 phút"
description: "Viết PromQL từ cơ bản đến thực chiến, hiểu rate vs irate, histogram, và xây dashboard Grafana đúng cách."
order: 3
---

## Tại sao bài này quan trọng

Ở Bài 2 bạn đã có Prometheus chạy và scrape metrics về. Nhưng nếu chỉ dừng ở đó, bạn đang ngồi trên một kho dữ liệu mà không đọc được. Bảng `Status → Targets` cho bạn biết target UP hay DOWN, nhưng nó không trả lời được câu hỏi thực sự quan trọng lúc 2 giờ sáng: "CPU của node nào đang cháy?", "tỉ lệ lỗi 5xx có đang tăng không?", "p95 latency của API checkout là bao nhiêu?".

PromQL là ngôn ngữ để hỏi những câu đó, và Grafana là nơi biến câu trả lời thành hình ảnh mà cả team nhìn vào là hiểu ngay. Đây là kỹ năng phân biệt một người "có cài Prometheus" với một người "thực sự giám sát được hệ thống".

Điều làm nhiều người mới nản là PromQL không giống SQL. Nó xây quanh khái niệm **time series** và **vector**, và nếu không hiểu nền tảng đó, bạn sẽ copy-paste query từ Stack Overflow mà không biết vì sao chúng đúng — cho đến ngày chúng cho ra số sai và bạn không biết tại sao. Bài này tập trung vào chữ **WHY**: vì sao PromQL thiết kế như vậy, và những cái bẫy khiến người mới lấy ra con số sai hoàn toàn.

> 📷 **Ảnh đề xuất:** một Grafana dashboard "Infra Overview" hoàn chỉnh với các panel CPU/RAM/Disk · từ khoá tìm: "grafana node exporter dashboard example"

---

## Grafana và Prometheus: vì sao phải tách đôi

Khi mới nhìn, bạn có thể tự hỏi: Prometheus đã có sẵn tab **Graph** vẽ được đồ thị rồi, sao còn cần Grafana làm gì?

Câu trả lời nằm ở **triết lý phân tách trách nhiệm** (separation of concerns):

| Thành phần | Việc của nó | Việc KHÔNG phải của nó |
|---|---|---|
| **Prometheus** | Scrape, lưu trữ (TSDB), đánh giá PromQL, alert rule | Làm dashboard đẹp, quản lý user, ghép nhiều nguồn dữ liệu |
| **Grafana** | Trực quan hóa, dashboard, biến, cảnh báo qua nhiều kênh | Lưu trữ metrics, scrape |

> **💡 Vì sao:** Prometheus được thiết kế để làm **một việc thật tốt**: thu thập và lưu chuỗi thời gian với chi phí thấp. Nếu nhồi thêm UI phức tạp, quản lý dashboard, phân quyền... vào chính nó, Prometheus sẽ nặng nề và khó vận hành. Grafana thì ngược lại — nó là lớp "đọc", không lưu gì cả, và có thể cắm vào **nhiều** data source cùng lúc (Prometheus, Loki, Elasticsearch, MySQL...). Nhờ đó một dashboard có thể vừa hiển thị metrics vừa hiển thị logs cạnh nhau.

Việc kết nối rất đơn giản. Vào Grafana → **Connections → Data sources → Add data source → Prometheus**, điền URL:

```
http://prometheus:9090
```

> **⚠️ Lưu ý:** URL này là địa chỉ mà **container Grafana** nhìn thấy Prometheus, không phải địa chỉ trình duyệt của bạn. Nếu chạy chung `docker-compose`, dùng tên service (`http://prometheus:9090`), KHÔNG dùng `http://localhost:9090` — vì `localhost` bên trong container Grafana trỏ về chính nó, không phải Prometheus. Đây là lỗi số một của người mới.

> 📷 **Ảnh đề xuất:** màn hình cấu hình data source Prometheus trong Grafana · từ khoá tìm: "grafana add prometheus data source settings"

---

## PromQL nền tảng: instant vector vs range vector

Đây là khái niệm quan trọng nhất trong cả bài. Hiểu sai chỗ này thì mọi query sau đều sai.

Prometheus lưu dữ liệu dưới dạng **time series**: mỗi chuỗi là một dãy các cặp `(timestamp, value)`, được định danh bằng tên metric cộng với các label. Khi bạn viết một biểu thức PromQL, kết quả trả về là một trong hai kiểu:

- **Instant vector** — tập hợp các time series, mỗi series **một giá trị duy nhất** tại một mốc thời gian. Ví dụ: `node_memory_MemAvailable_bytes` trả về giá trị RAM còn trống *ngay lúc này* cho mỗi instance.
- **Range vector** — tập hợp các time series, mỗi series là **một dãy giá trị** trong một khoảng thời gian. Bạn tạo range vector bằng cú pháp `[khoảng]`, ví dụ `node_cpu_seconds_total[5m]` trả về *tất cả* các điểm dữ liệu trong 5 phút vừa qua.

> **💡 Vì sao phân biệt quan trọng:** Bạn **không thể vẽ trực tiếp một range vector**. Grafana chỉ vẽ được instant vector (mỗi thời điểm một giá trị). Range vector chỉ tồn tại để làm **đầu vào cho các hàm** như `rate()`, `increase()`, `avg_over_time()` — những hàm cần nhiều điểm dữ liệu để tính ra một con số. Nếu bạn gõ `node_cpu_seconds_total[5m]` vào panel, Grafana sẽ báo lỗi kiểu "range vector không hiển thị được". Quy tắc vàng: **range vector luôn phải được "bọc" trong một hàm** biến nó thành instant vector.

### Selector và label matching

Để chọn đúng series bạn quan tâm, PromQL dùng **label matcher** trong dấu `{}`:

```promql
# Chỉ lấy CPU ở mode idle
node_cpu_seconds_total{mode="idle"}

# Loại bỏ mode idle (mọi mode KHÁC idle)
node_cpu_seconds_total{mode!="idle"}

# Regex: lấy các mode bắt đầu bằng "s" (system, softirq, steal...)
node_cpu_seconds_total{mode=~"s.*"}

# Regex phủ định: loại các filesystem tạm
node_filesystem_avail_bytes{fstype!~"tmpfs|overlay"}
```

| Toán tử | Ý nghĩa |
|---|---|
| `=` | Bằng chính xác |
| `!=` | Khác |
| `=~` | Khớp regex |
| `!~` | Không khớp regex |

> **🧠 Mẹo:** Regex trong PromQL là **fully anchored** — tức là tự động có `^...$` ở hai đầu. `mode=~"s"` sẽ KHÔNG khớp "system", vì nó đòi hỏi toàn bộ giá trị đúng bằng "s". Muốn khớp "chứa s", phải viết `mode=~".*s.*"`. Đây là cái bẫy khiến nhiều query trả về rỗng mà không rõ lý do.

---

## Kiểu metric: counter, gauge, histogram, summary

Trước khi dùng hàm, bạn phải biết mình đang xử lý loại metric nào — vì mỗi loại có cách đọc khác nhau.

| Kiểu | Bản chất | Ví dụ | Cách đọc |
|---|---|---|---|
| **Counter** | Chỉ tăng, reset về 0 khi restart | `http_requests_total`, `node_cpu_seconds_total` | Luôn dùng `rate()`/`increase()`, KHÔNG đọc giá trị thô |
| **Gauge** | Lên xuống tự do | `node_memory_MemAvailable_bytes`, nhiệt độ | Đọc thẳng giá trị |
| **Histogram** | Đếm phân bố theo bucket | `http_request_duration_seconds` | Dùng `histogram_quantile()` |
| **Summary** | Tính quantile ngay tại client | `..._summary{quantile="0.9"}` | Đọc quantile có sẵn |

> **💡 Vì sao KHÔNG đọc giá trị counter thô:** Một counter như `http_requests_total` có thể đang ở giá trị `48.293.001`. Con số này gần như vô nghĩa — nó là tổng tích lũy từ lúc process khởi động. Điều bạn thực sự muốn biết là "bao nhiêu request **mỗi giây**", tức là **độ dốc** của đường counter. Đó chính xác là việc của `rate()`. Ngoài ra, counter reset về 0 khi service restart; nếu bạn lấy hiệu thủ công `giá_trị_bây_giờ - giá_trị_trước`, một lần restart sẽ cho ra số âm khổng lồ. `rate()` được thiết kế để **tự xử lý counter reset**, đó là lý do bạn phải dùng nó thay vì tự trừ tay.

### Summary vs Histogram — vì sao thường chọn histogram

Cả hai đo phân bố (ví dụ latency), nhưng khác nhau về nơi tính toán. **Summary** tính quantile ngay tại ứng dụng và không thể cộng gộp giữa nhiều instance (trung bình của p95 hai node KHÔNG phải p95 toàn hệ thống). **Histogram** chỉ lưu số đếm theo bucket và để Prometheus tính quantile lúc query — nhờ đó bạn có thể cộng gộp nhiều instance rồi mới tính. Trong thực chiến k8s, **histogram gần như luôn là lựa chọn tốt hơn**.

---

## rate() vs irate(): sự khác biệt cốt lõi

Đây là câu hỏi phỏng vấn kinh điển, và cũng là nơi người mới hay dùng sai.

- **`rate(v[khoảng])`** tính tốc độ tăng **trung bình mỗi giây** trên **toàn bộ khoảng** thời gian. Nó lấy điểm đầu và điểm cuối của cửa sổ (có bù trừ counter reset) rồi chia cho số giây. Kết quả **mượt**, đã được làm phẳng.
- **`irate(v[khoảng])`** chỉ dùng **hai điểm dữ liệu cuối cùng** trong khoảng để tính tốc độ tức thời. Kết quả **rất nhạy**, phản ứng nhanh với thay đổi đột ngột, nhưng cũng **nhiễu** (gai lên xuống liên tục).

```promql
# rate: đường mượt, phù hợp dashboard & alert
rate(http_requests_total[5m])

# irate: nhạy, thấy được spike ngắn nhưng nhiễu
irate(http_requests_total[1m])
```

> **💡 Vì sao có hai hàm:** Chúng phục vụ hai mục đích trái ngược. Với **dashboard tổng quan và alert**, bạn muốn xu hướng ổn định — một gai nhiễu 1 giây không nên bắn cảnh báo. Đó là lúc dùng `rate()`. Với **điều tra sự cố cần độ phân giải cao** — ví dụ tìm đúng khoảnh khắc CPU nhảy vọt — thì `irate()` cho bạn thấy chi tiết mà `rate()` đã làm phẳng mất. Quy tắc thực dụng: **mặc định dùng `rate()`; chỉ dùng `irate()` khi debug và cần độ nhạy.**

> **⚠️ Lưu ý — quy tắc "4x scrape interval":** Khoảng thời gian trong `[]` phải chứa **ít nhất 4 điểm dữ liệu** để `rate()` chịu được việc mất mẫu. Nếu `scrape_interval` là 15s, dùng tối thiểu `[1m]` (4 điểm). Nếu bạn viết `rate(x[15s])` mà scrape 15s, bạn chỉ có 1 điểm — `rate()` trả về rỗng và panel trống trơn. Đây là nguyên nhân số một khiến "query đúng mà không ra gì".

### increase() — họ hàng gần

`increase(v[khoảng])` cho biết counter đã **tăng bao nhiêu** trong khoảng đó (không chia cho giây). Về bản chất `increase(x[5m])` ≈ `rate(x[5m]) * 300`. Dùng khi bạn muốn con số kiểu "có bao nhiêu lỗi trong 1 giờ qua" thay vì "lỗi mỗi giây".

---

## Tổng hợp: sum, avg và by / without

Sau khi có instant vector, bạn thường cần **gộp** nhiều series lại. `sum()`, `avg()`, `max()`, `min()`, `count()` làm việc đó. Điểm mấu chốt là mệnh đề `by` và `without` quyết định **giữ lại label nào**.

```promql
# Tổng request rate toàn hệ thống (gộp tất cả, mất hết label)
sum(rate(http_requests_total[5m]))

# Tổng request rate, GIỮ label instance (mỗi instance một dòng)
sum by(instance) (rate(http_requests_total[5m]))

# Tương đương: gộp mọi thứ TRỪ instance
sum without(job, method, code) (rate(http_requests_total[5m]))
```

> **💡 Vì sao `by` quan trọng:** Nếu không có `by`, `sum()` gộp *tất cả* series thành một con số duy nhất — bạn mất khả năng phân biệt node nào, endpoint nào. `by(instance)` nói với Prometheus: "gộp lại, nhưng chia nhóm theo instance". Hãy nghĩ về nó giống `GROUP BY` trong SQL. Chọn nhầm nhóm là lý do dashboard hiển thị "một đường" trong khi bạn mong đợi "một đường mỗi host".

---

## histogram_quantile() và cơ chế bucket

Histogram lưu dữ liệu dưới dạng nhiều series `..._bucket{le="..."}`, mỗi cái đếm số quan sát **nhỏ hơn hoặc bằng** (`le` = less-or-equal) một ngưỡng. Ví dụ latency có thể có các bucket `le="0.1"`, `le="0.5"`, `le="1"`, `le="+Inf"`. Các bucket này **tích lũy** (cumulative): bucket `le="1"` chứa cả những quan sát dưới 0.5.

Để lấy p95 latency:

```promql
histogram_quantile(
  0.95,
  sum by(le) (rate(http_request_duration_seconds_bucket[5m]))
)
```

Đọc từ trong ra ngoài:
1. `rate(..._bucket[5m])` — tốc độ tăng của từng bucket.
2. `sum by(le)` — gộp các instance lại nhưng **giữ label `le`** (bắt buộc, vì `histogram_quantile` cần các bucket để nội suy).
3. `histogram_quantile(0.95, ...)` — nội suy tuyến tính để ước lượng giá trị mà 95% quan sát nằm dưới.

> **💡 Vì sao đây chỉ là ước lượng:** `histogram_quantile` **không** biết giá trị chính xác của từng request. Nó chỉ biết "có bao nhiêu request rơi vào mỗi khoảng bucket" rồi nội suy tuyến tính bên trong bucket chứa mốc 95%. Vì thế độ chính xác phụ thuộc hoàn toàn vào việc bucket được định nghĩa tốt hay không. Nếu p95 thật rơi vào bucket `[1s, +Inf]`, kết quả sẽ vô nghĩa. Bài học: **thiết kế bucket phủ đúng vùng latency bạn quan tâm.**

> **⚠️ Lưu ý:** Quên `by(le)` là lỗi kinh điển — nếu bạn `sum` mà bỏ mất `le`, hàm không còn bucket nào để nội suy và trả về `NaN`.

---

## Bộ query thực chiến, giải thích từng phần

### CPU sử dụng (%)

```promql
100 - (avg by(instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100)
```

Node Exporter không có metric "CPU %" trực tiếp; nó chỉ có counter đếm số giây CPU ở mỗi mode. Mẹo ở đây: đo **thời gian CPU rảnh** (`mode="idle"`) rồi lấy 100 trừ đi. `rate(...[5m])` cho ra tỉ lệ giây-idle-mỗi-giây (giá trị 0→1), `avg by(instance)` gộp trung bình các core của một host, nhân 100 ra phần trăm. `100 -` đảo ngược thành phần trăm **bận**.

### RAM đã dùng (%)

```promql
(1 - (node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)) * 100
```

Đây là gauge nên đọc thẳng, không cần `rate()`. Chú ý dùng `MemAvailable` (RAM thực sự có thể cấp phát) chứ không phải `MemFree` — vì Linux dùng RAM trống làm cache, `MemFree` luôn thấp một cách gây hiểu lầm.

### Disk đã dùng (%)

```promql
100 - (node_filesystem_avail_bytes{mountpoint="/",fstype!~"tmpfs|overlay"}
       / node_filesystem_size_bytes{mountpoint="/"} * 100)
```

Lọc `fstype!~"tmpfs|overlay"` để bỏ các filesystem ảo/tạm, tránh nhiễu số liệu.

### Request rate và Error ratio

```promql
# Request mỗi giây theo endpoint
sum by(route) (rate(http_requests_total[5m]))

# Tỉ lệ lỗi 5xx (0→1)
sum(rate(http_requests_total{status=~"5.."}[5m]))
  /
sum(rate(http_requests_total[5m]))
```

Error ratio là **tỉ lệ**, không phải số tuyệt đối — chia số request lỗi cho tổng request. Cả tử và mẫu đều bọc trong `rate()` để chịu được counter reset. Đây chính là chữ "Errors" trong phương pháp RED.

### p95 latency

Đã trình bày ở phần histogram phía trên — nhớ giữ `by(le)`.

---

## Xây dashboard đúng cách

### Chọn đúng loại panel

| Loại panel | Dùng khi | Ví dụ |
|---|---|---|
| **Time series** | Muốn thấy xu hướng theo thời gian | CPU %, request rate, latency |
| **Gauge** | Một giá trị hiện tại so với ngưỡng | Disk % (đỏ khi > 85%) |
| **Stat** | Một con số lớn, gọn | Tổng số pod, uptime |
| **Table** | So sánh nhiều đối tượng theo hàng | Top 10 pod ăn RAM |

> **💡 Vì sao chọn panel đúng quan trọng:** Panel là ngôn ngữ hình ảnh. Một xu hướng biến đổi theo thời gian mà nhét vào Stat thì mất hết ngữ cảnh; ngược lại "disk đầy 90%" mà vẽ time series thì người xem phải căng mắt đọc trục thay vì thấy ngay màu đỏ. Chọn panel theo **câu hỏi** người xem cần trả lời, không theo cái nào trông đẹp.

### Variables ($instance)

Thêm biến để dashboard tái sử dụng cho mọi host. Vào **Dashboard settings → Variables → Add variable**, kiểu *Query*:

```promql
label_values(node_uname_info, instance)
```

Sau đó trong panel dùng `{instance="$instance"}`. Grafana sẽ render một dropdown cho phép chọn host, panel tự cập nhật.

> **🧠 Mẹo:** Bật tùy chọn *Include All* cho biến `$instance` và dùng matcher `=~"$instance"` (regex) thay cho `="$instance"`. Khi đó chọn "All" sẽ khớp mọi host, còn dashboard vẫn hoạt động khi chọn một host cụ thể.

### Threshold và Legend

- **Threshold:** đặt ngưỡng màu (xanh/vàng/đỏ) để mắt bắt vấn đề trong một giây. Disk > 85% chuyển đỏ chẳng hạn.
- **Legend:** đặt tên có nghĩa, ví dụ `{{instance}}` thay vì cả chuỗi label dài ngoằng.

### Nguyên tắc thiết kế: đừng nhồi quá nhiều

> **⚠️ Lưu ý:** Một sai lầm phổ biến là nhồi 30 panel vào một dashboard cho "đầy đủ". Kết quả là **không ai đọc nổi**. Dashboard tốt trả lời **một câu hỏi** và tuân theo nguyên tắc thứ tự: quan trọng nhất ở trên cùng, chi tiết ở dưới. Hãy tách "Infra Overview" (sức khỏe tổng thể) khỏi "Service Deep-dive" (chi tiết một service). Nếu phải cuộn nhiều màn hình mới thấy hết, bạn cần chia nhỏ.

> 📷 **Ảnh đề xuất:** cửa sổ query editor của Grafana với PromQL và legend format · từ khoá tìm: "grafana query editor promql panel"

---

## Giới thiệu nhanh: Alert rule

Dashboard là để **nhìn**, alert là để hệ thống **gọi bạn** khi bạn không nhìn. Trong Grafana Alerting, một rule về bản chất là "chạy PromQL định kỳ, nếu kết quả vượt ngưỡng trong X phút thì bắn cảnh báo".

```promql
# Điều kiện: CPU > 90% liên tục
100 - (avg by(instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])) * 100) > 90
```

> **🧠 Mẹo:** Luôn đặt **"for" duration** (ví dụ 5 phút) cho alert. Một gai CPU 10 giây không đáng gọi điện lúc nửa đêm. `for: 5m` nghĩa là điều kiện phải đúng liên tục 5 phút mới báo — giảm mạnh cảnh báo giả (alert fatigue). Chúng ta sẽ đi sâu về alert ở các buổi nâng cao.

---

## Dùng AI để giải thích PromQL phức tạp

Khi gặp một query dài của người khác, AI là công cụ giải mã cực nhanh — nhưng bạn phải hỏi đúng cách để nhận giải thích *có kiểm chứng* thay vì đoán mò.

> **Prompt mẫu (giải thích):** "Giải thích câu PromQL sau **theo từng thành phần, từ trong ra ngoài**, và cho biết vì sao mỗi phần cần thiết: `histogram_quantile(0.95, sum by(le)(rate(http_request_duration_seconds_bucket[5m])))`. Nêu rõ điều gì sẽ sai nếu bỏ `by(le)`."

> **Prompt mẫu (chọn hàm):** "Tôi muốn cảnh báo khi tỉ lệ lỗi 5xx vượt 2% trong 5 phút. Nên dùng `rate` hay `irate`, và vì sao? Viết giúp câu PromQL kèm giải thích lựa chọn khoảng thời gian `[]`."

> **⚠️ Lưu ý:** AI thỉnh thoảng **bịa tên metric** không tồn tại trong hệ thống của bạn (ví dụ đề xuất `node_cpu_usage_percent` — vốn không có trong Node Exporter). Luôn kiểm chứng metric bằng cách gõ tên đó vào tab Graph của Prometheus; nếu autocomplete không gợi ý, metric đó không tồn tại. Dùng AI để **hiểu logic**, dùng Prometheus để **xác nhận tên**.

Bây giờ hãy thực hành: xây một dashboard "Infra Overview" hoàn chỉnh với biến `$instance` và bốn panel cốt lõi trong [Lab 3](/bai-giai/lab-03-grafana).

---

## Tóm tắt

- **Grafana tách khỏi Prometheus** theo nguyên tắc separation of concerns: Prometheus lo lưu trữ và tính toán, Grafana lo trực quan hóa và có thể ghép nhiều nguồn.
- **Instant vector vs range vector** là nền tảng: range vector (`[5m]`) không vẽ trực tiếp được, luôn phải bọc trong một hàm như `rate()`.
- **Counter phải đọc qua `rate()`/`increase()`**, không bao giờ lấy giá trị thô; `rate()` còn tự xử lý counter reset.
- **`rate()` mượt cho dashboard/alert; `irate()` nhạy cho debug.** Nhớ quy tắc khoảng `[]` chứa ≥ 4 điểm scrape.
- **Aggregation với `by()`** hoạt động như `GROUP BY`; chọn nhóm sai làm dashboard hiển thị sai.
- **Histogram + `histogram_quantile()`** ước lượng percentile qua bucket — nhớ giữ `by(le)` và thiết kế bucket hợp lý.
- **Chọn panel theo câu hỏi**, dùng variables để tái sử dụng, đặt threshold để bắt vấn đề nhanh, và đừng nhồi quá nhiều panel.

## Câu hỏi tự kiểm tra

1. Vì sao không thể đưa trực tiếp `node_cpu_seconds_total[5m]` vào một panel Grafana để vẽ?
2. Bạn có counter `http_requests_total`. Vì sao đọc giá trị thô của nó gần như vô nghĩa, và hàm nào giải quyết điều này?
3. Khác biệt cốt lõi giữa `rate()` và `irate()` là gì? Cho một tình huống nên dùng mỗi loại.
4. Trong `histogram_quantile(0.95, sum by(le)(rate(...bucket[5m])))`, điều gì xảy ra nếu bỏ `by(le)`? Vì sao?
5. `sum(rate(x[5m]))` và `sum by(instance)(rate(x[5m]))` khác nhau ra sao về kết quả hiển thị?
6. Regex `mode=~"s"` có khớp giá trị "system" không? Giải thích tại sao và cách sửa.
7. Khi thiết kế một dashboard mới, bạn dựa vào tiêu chí nào để chọn giữa Time series, Gauge, Stat và Table?
