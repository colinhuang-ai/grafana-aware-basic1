---
title: "Bài 1 — Tổng quan Monitoring & Observability"
session: 1
duration: "60 phút"
description: "Hiểu bức tranh tổng thể observability, 3 trụ cột Metrics–Logs–Traces, bản đồ công cụ và tại sao Prometheus chọn mô hình pull."
order: 1
---

## Tại sao bài này quan trọng

Hãy tưởng tượng bạn vừa nhận được tin nhắn lúc 2 giờ sáng: "Website chậm, khách phàn nàn không đặt hàng được." Bạn mở máy tính lên, và... nhìn vào đâu bây giờ? CPU của server nào? Log của service nào? Request nào đang chậm? Nếu bạn không có câu trả lời rõ ràng cho câu hỏi "nhìn vào đâu trước", thì bạn không có hệ thống giám sát — bạn chỉ có may mắn.

Trong một hệ thống đơn giản kiểu "một server chạy một app", việc troubleshoot khá dễ: SSH vào máy, xem `top`, đọc log, xong. Nhưng hệ thống hiện đại chạy trên Kubernetes lại hoàn toàn khác. Một request đi qua Ingress → 5 microservice → 2 database → 1 message queue, tất cả chạy trên hàng chục pod nằm rải rác trên nhiều node, và các pod này **sinh ra rồi chết đi liên tục**. Cái pod gây lỗi lúc 2 giờ sáng có thể đã bị xóa lúc 2 giờ 5 phút. Bạn không thể SSH vào một thứ đã biến mất.

> **💡 Vì sao:** Kubernetes làm cho hạ tầng trở nên "phù du" (ephemeral) và động (dynamic). Chính đặc tính này khiến cách giám sát truyền thống thất bại, và là lý do cả một ngành observability ra đời. Hiểu được điều này, bạn sẽ hiểu vì sao mọi công cụ trong bài (Prometheus, Loki, Jaeger...) đều được thiết kế theo cách của chúng.

Bài học này đặt nền móng tư duy cho toàn bộ khóa học. Trước khi bạn học cách *cài* Prometheus hay *viết* PromQL, bạn cần một bản đồ tinh thần: có những loại dữ liệu quan sát nào, mỗi loại trả lời câu hỏi gì, công cụ nào giải quyết vấn đề nào, và quan trọng nhất — **tại sao** mọi thứ được thiết kế như vậy. Có bản đồ rồi, việc học các công cụ cụ thể sẽ trở thành "điền chi tiết vào chỗ đã hiểu", chứ không phải học vẹt từng lệnh.

## Monitoring vs Observability: khác biệt cốt lõi

Hai từ này thường bị dùng lẫn lộn, nhưng phân biệt được chúng sẽ thay đổi cách bạn thiết kế hệ thống.

**Monitoring (giám sát)** là việc theo dõi những thứ bạn **đã biết trước** là cần theo dõi. Bạn định nghĩa sẵn: "CPU vượt 80% thì báo động", "HTTP 5xx tăng thì cảnh báo". Monitoring trả lời tốt các câu hỏi mà bạn đã lường trước — các "known-unknowns" (những điều bạn biết rằng mình chưa biết, nhưng biết cần đo).

**Observability (khả năng quan sát)** là thuộc tính của hệ thống cho phép bạn **suy ra trạng thái bên trong từ dữ liệu output**, kể cả với những câu hỏi bạn chưa từng nghĩ tới lúc thiết kế. Nó xử lý các "unknown-unknowns" — những sự cố kiểu chưa từng xảy ra bao giờ.

> **💡 Vì sao:** Sự khác biệt không nằm ở công cụ mà ở **loại câu hỏi**. Monitoring giống bảng đồng hồ ô tô: tốc độ, xăng, nhiệt độ — vài chỉ số cố định. Observability giống việc có thể mở nắp capo và đo bất kỳ điểm nào của động cơ khi có tiếng kêu lạ mà bảng đồng hồ không phản ánh.

Vì sao monitoring truyền thống **không đủ** cho hệ phân tán? Hãy xét một ví dụ cụ thể:

- **Hệ monolith cũ:** một app. Nếu chậm, chỉ có một chỗ để nhìn. Dashboard "CPU + RAM + số request" là gần như đủ.
- **Hệ microservice trên k8s:** một request chậm có thể do bất kỳ mắt xích nào trong 10 service. CPU tổng của cluster vẫn bình thường (vì chỉ 1 service nghẽn), dashboard tổng quan xanh lè, nhưng khách vẫn không đặt được hàng. Bạn cần đặt câu hỏi *ad-hoc* mà không ai chuẩn bị dashboard trước: "Trong số các request lỗi, có bao nhiêu % đi qua phiên bản v2 của service checkout, trên node nào, gọi tới database nào?"

Monitoring truyền thống không trả lời được câu hỏi cuối cùng vì nó chỉ thu thập các số liệu tổng hợp đã định trước. Observability trả lời được vì nó giữ đủ **chiều dữ liệu (dimensions/labels)** để bạn "cắt lát" theo bất kỳ góc nào lúc điều tra.

> **⚠️ Lưu ý:** Đừng hiểu nhầm rằng "observability thay thế monitoring". Monitoring là một *tập con* của observability. Bạn vẫn cần alert cố định cho các vấn đề đã biết (đó là monitoring), đồng thời cần khả năng điều tra tự do cho các vấn đề chưa biết (đó là observability). Hai thứ bổ trợ nhau.

## 3 trụ cột: Metrics, Logs, Traces

Observability trong thực tế được xây trên ba loại dữ liệu (telemetry). Cách nhớ hiệu quả nhất là gắn mỗi loại với **câu hỏi nó trả lời tốt nhất**.

| Trụ cột | Bản chất | Trả lời câu hỏi | Ví dụ |
|---|---|---|---|
| **Metrics** | Số đo tổng hợp theo thời gian | **Ở đâu / Khi nào?** Có gì bất thường? | CPU 92%, tỉ lệ 5xx = 4%, p99 latency = 800ms |
| **Logs** | Bản ghi sự kiện rời rạc, có nội dung | **Tại sao?** Điều gì thực sự xảy ra? | `ERROR: connection refused to db:5432` |
| **Traces** | Hành trình 1 request qua nhiều service | **Ở đâu chậm?** Nghẽn ở mắt xích nào? | Request mất 800ms: 700ms nằm ở gọi payment-service |

Cách ba trụ cột phối hợp trong một cuộc điều tra thực tế diễn ra như một quy trình thu hẹp dần:

1. **Metrics báo động trước:** "p99 latency của checkout tăng vọt lúc 2:03." → Bạn biết *có vấn đề* và *khi nào, ở service nào*.
2. **Traces khoanh vùng:** mở một request chậm mẫu, thấy 90% thời gian nằm ở lời gọi tới `payment-service`. → Bạn biết *chậm ở đâu*.
3. **Logs chỉ ra nguyên nhân:** đọc log của `payment-service` đúng thời điểm đó, thấy `timeout waiting for connection from pool`. → Bạn biết *tại sao*.

> **🧠 Mẹo:** Ghi nhớ mạch "Metrics → Traces → Logs" như đi từ xa đến gần: metrics là bản đồ vệ tinh (thấy toàn cảnh, biết chỗ nào cháy), traces là bản đồ đường phố (biết đi vào ngõ nào), logs là bước xuống xe đọc biển số nhà (biết chính xác chuyện gì). Bắt đầu điều tra từ metrics gần như luôn đúng.

### Tại sao cần cả ba? Chi phí và trade-off

Câu hỏi tự nhiên: "Sao không chỉ dùng logs cho tất cả? Log có đầy đủ chi tiết mà." Câu trả lời nằm ở **chi phí lưu trữ và tốc độ truy vấn**.

- **Metrics rất rẻ và rất nhanh.** Một metric là một chuỗi số (timestamp, value) nén cực tốt. Bạn có thể lưu hàng năm dữ liệu metrics với chi phí nhỏ, và truy vấn "CPU trung bình 6 tháng qua" trả về trong mili-giây. Nhưng metrics **mất thông tin chi tiết** — nó nói "4% request lỗi" chứ không nói *request nào* lỗi vì sao.
- **Logs giàu thông tin nhưng đắt.** Mỗi dòng log là văn bản, có thể vài KB. Một hệ thống lớn sinh ra hàng terabyte log mỗi ngày. Lưu trữ và tìm kiếm trong khối văn bản đó tốn kém, chậm, và nếu không kỷ luật thì hóa đơn cloud sẽ làm bạn giật mình.
- **Traces đắt nhất theo request** nên gần như luôn phải **lấy mẫu (sampling)** — chỉ giữ lại, ví dụ, 1% số request. Nếu giữ 100% trace trong hệ thống lưu lượng cao, chi phí lưu trữ và overhead lên ứng dụng sẽ không chịu nổi.

> **💡 Vì sao:** Ba trụ cột tồn tại vì **không có một loại dữ liệu nào vừa rẻ, vừa nhanh, vừa chi tiết**. Đó là một tam giác trade-off. Metrics hy sinh chi tiết để lấy tốc độ và giá rẻ; logs hy sinh giá để lấy chi tiết; traces hy sinh độ phủ (qua sampling) để lấy cái nhìn xuyên suốt request. Dùng cả ba là cách "lấy đúng loại dữ liệu cho đúng câu hỏi", tối ưu chi phí tổng.

> **⚠️ Lưu ý:** Sai lầm phổ biến của người mới là log *mọi thứ ở mức DEBUG* trên production "cho chắc". Kết quả: hóa đơn log tăng gấp 10 lần, và khi cần tìm thì bị ngập trong nhiễu. Hãy log có chủ đích: metrics cho cái đo được, log cho sự kiện đáng chú ý, và bật chi tiết sâu chỉ khi điều tra.

## Bản đồ công cụ: khi nào chọn cái nào

Đây là "hệ sinh thái" bạn sẽ gặp. Đừng cố nhớ hết — hãy nhớ **vai trò và tiêu chí chọn**.

### Metrics

| Công cụ | Khi nào dùng |
|---|---|
| **Prometheus** | Mặc định của thế giới k8s. Chọn khi bạn cần giải pháp metrics tiêu chuẩn, cộng đồng lớn, tích hợp sẵn. Điểm yếu: lưu trữ dài hạn và mở rộng quy mô lớn. |
| **VictoriaMetrics** | Khi Prometheus "hụt hơi" vì lượng metrics khổng lồ. Tương thích PromQL, tốn ít RAM/disk hơn, lưu dài hạn tốt hơn. Chọn khi tối ưu chi phí ở quy mô lớn. |
| **Thanos** | Khi bạn có nhiều cluster Prometheus và cần một "cửa sổ toàn cục" (global view) + lưu trữ lâu dài trên object storage (S3). Chọn khi cần gộp nhiều Prometheus lại. |

### Logs

| Công cụ | Khi nào dùng |
|---|---|
| **Loki** | "Prometheus cho log". Chỉ đánh index nhãn (label), không index toàn văn → rẻ hơn nhiều. Chọn khi bạn đã dùng Grafana và muốn log rẻ, đủ dùng. |
| **ELK / EFK** (Elasticsearch + Logstash/Fluentd + Kibana) | Khi cần **tìm kiếm toàn văn mạnh mẽ**, phân tích log phức tạp. Mạnh nhưng nặng, tốn tài nguyên và công vận hành. Chọn khi log là trung tâm và bạn cần khả năng search sâu. |

> **💡 Vì sao Loki rẻ hơn ELK:** Elasticsearch đánh index toàn bộ nội dung mỗi dòng log để tìm kiếm nhanh bất kỳ từ nào — index này thường *lớn hơn cả dữ liệu gốc*. Loki chỉ index vài nhãn (như `app`, `namespace`) và lưu phần nội dung ở dạng nén. Đổi lại, tìm kiếm toàn văn trong Loki chậm hơn. Đây chính là trade-off "chi phí index đổi lấy tốc độ search" — bạn chọn theo việc log của bạn thiên về "lọc theo nhãn" hay "search tự do".

### Traces

| Công cụ | Khi nào dùng |
|---|---|
| **Jaeger** | Hệ thống tracing lâu đời, phổ biến, giao diện điều tra tốt. Chọn khi cần một backend tracing độc lập, trưởng thành. |
| **Tempo** | Backend trace của Grafana, rẻ (lưu trên object storage), tích hợp mượt với Loki + Prometheus. Chọn khi đã dùng "stack Grafana". |
| **OpenTelemetry (OTel)** | **Không phải backend** — là *chuẩn* thu thập và định dạng telemetry. Chọn OTel làm lớp instrument để không bị khóa vào một nhà cung cấp; sau đó gửi dữ liệu tới Jaeger/Tempo tùy ý. |

> **🧠 Mẹo:** Với dự án mới hôm nay, hãy instrument bằng **OpenTelemetry** ngay từ đầu. Nó tách phần "sinh dữ liệu" (trong code app) khỏi phần "lưu và xem" (backend). Sau này muốn đổi từ Jaeger sang Tempo, bạn chỉ đổi cấu hình đích đến, không phải viết lại code.

### Alerting

- **Alertmanager:** đi kèm Prometheus, lo việc gom nhóm (grouping), chống trùng lặp (dedup), làm im tạm thời (silence) và định tuyến cảnh báo tới đúng người.
- **Grafana Alerting:** đánh giá luật cảnh báo ngay trong Grafana, tiện khi bạn muốn quản lý alert cạnh dashboard.
- **PagerDuty / Opsgenie:** lớp *on-call* — quản lý lịch trực, leo thang (escalation) khi người đầu tiên không phản hồi. Chọn khi đội đã đủ lớn để cần quy trình trực chuyên nghiệp.

### K8s-native

Trước khi dựng cả một hệ thống, hãy biết những công cụ có sẵn ngay trong Kubernetes:

- **`kubectl top`** — xem nhanh CPU/RAM của pod/node. Nhưng chỉ cho số *hiện tại*, không có lịch sử.
- **Metrics Server** — thành phần cấp số liệu resource cho `kubectl top` và cho **autoscaling (HPA)**. Nó **không** phải hệ giám sát; nó chỉ giữ số liệu tức thời trong bộ nhớ. Đừng nhầm nó với Prometheus.
- **kube-state-metrics** — biến *trạng thái các đối tượng k8s* (số pod mong muốn vs thực tế, deployment, số lần restart...) thành metrics để Prometheus scrape. Đây là nguồn để biết "có 3 pod nên chạy nhưng chỉ 1 pod Ready".
- **cAdvisor** — nhúng sẵn trong kubelet, cấp metrics tài nguyên *ở mức container* (CPU/RAM/mạng của từng container).

> **⚠️ Lưu ý:** Rất nhiều người mới nhầm **Metrics Server** với một giải pháp monitoring. Nó không phải. Nếu bạn `kubectl top` thấy số nhưng lại không có dashboard lịch sử hay alert, đó chính là vì Metrics Server chỉ giữ ảnh chụp tức thời. Muốn có lịch sử và cảnh báo, bạn cần Prometheus scrape từ cAdvisor + kube-state-metrics.

## Kiến trúc Prometheus: vì sao chọn PULL

Prometheus là công cụ trung tâm của khóa học, nên hãy hiểu kỹ cách nó hoạt động — đặc biệt là quyết định thiết kế gây tranh cãi nhất: **mô hình pull**.

![Kiến trúc Prometheus](https://prometheus.io/assets/architecture.png)

Trong Prometheus, **server chủ động đi "hút" (pull/scrape) metrics** từ các mục tiêu (targets) theo chu kỳ (ví dụ mỗi 15 giây), bằng cách gọi HTTP tới endpoint `/metrics` của chúng. Điều này ngược với mô hình **push**, nơi mỗi ứng dụng tự "đẩy" số liệu của mình tới một server tập trung.

Hãy so sánh trực diện:

| Tiêu chí | PULL (Prometheus) | PUSH |
|---|---|---|
| **Ai chủ động** | Server đi lấy | App tự gửi |
| **Biết target sống hay chết** | Dễ — scrape fail là biết ngay (metric `up=0`) | Khó — app im lặng: chết hay chỉ đang rảnh? |
| **Kiểm soát tải** | Server tự điều tiết nhịp lấy | App có thể "dội bom" server |
| **Phát hiện target động (k8s)** | Qua service discovery, rất hợp | Cần app tự biết địa chỉ server |
| **Hợp với** | Service chạy lâu, có endpoint | Job ngắn (batch, cron) chạy xong là chết |

> **💡 Vì sao Prometheus chọn pull:** Lý do quan trọng nhất là **phát hiện lỗi**. Với pull, nếu Prometheus gọi `/metrics` mà không được, nó lập tức ghi nhận target `up=0` — bạn biết ngay dịch vụ chết. Với push, một service ngừng gửi có thể do nó chết, do mạng đứt, *hoặc* đơn giản là nó đang rảnh không có gì để báo — bạn không phân biệt được. Trong môi trường k8s nơi pod sinh-diệt liên tục, khả năng "biết ngay cái gì vừa biến mất" là vô giá. Thêm nữa, pull kết hợp hoàn hảo với **service discovery**: Prometheus hỏi API của Kubernetes "hiện có pod nào cần scrape?", tự động thêm/bớt target khi cluster thay đổi mà không cần cấu hình tay.

**Nhược điểm của pull** và cách khắc phục: với các **job ngắn** (một cron job chạy 3 giây rồi tắt), Prometheus không kịp scrape. Với trường hợp này, Prometheus dùng một thành phần trung gian tên **Pushgateway** — job đẩy kết quả vào đó, và Prometheus pull từ Pushgateway. Việc phải "vá" bằng Pushgateway chính là bằng chứng cho thấy pull không phải lúc nào cũng tối ưu — nó là lựa chọn *đúng cho phần lớn* trường hợp (service chạy lâu), và chấp nhận một giải pháp phụ cho thiểu số.

Các thành phần cốt lõi bạn cần nhớ:

- **Scrape:** hành động gọi HTTP `/metrics` định kỳ để lấy số liệu.
- **Exporter:** một tiến trình "phiên dịch". Nhiều hệ thống (Linux, MySQL, Redis...) không tự nói "ngôn ngữ Prometheus". Exporter đứng cạnh, đọc trạng thái của chúng và phơi bày ra dưới dạng `/metrics` mà Prometheus hiểu. Ví dụ **Node Exporter** phơi metrics của máy Linux; **mysqld_exporter** phơi metrics của MySQL.
- **TSDB (Time Series Database):** cơ sở dữ liệu chuỗi thời gian nhúng trong Prometheus, nơi lưu các điểm (thời điểm, giá trị) một cách nén rất hiệu quả.
- **Service discovery:** cơ chế tự tìm ra danh sách target động (qua Kubernetes API, Consul, DNS...) thay vì khai báo cứng từng địa chỉ.

> **🧠 Mẹo:** Khi debug Prometheus, câu truy vấn đầu tiên bạn nên chạy luôn là `up`. Nó trả về `1` cho mỗi target scrape thành công và `0` cho target chết. Đây là "nhịp tim" của toàn hệ thống giám sát — nếu chính target bạn quan tâm có `up=0`, mọi metric khác của nó đều vô nghĩa vì đơn giản là không có dữ liệu.

## 4 Golden Signals và USE / RED: chọn metric nào cho đúng

Một cạm bẫy chết người của người mới: cố thu thập **mọi metric có thể**. Kết quả là hàng nghìn biểu đồ mà không biết cái nào quan trọng, dashboard rối như tơ vò, và khi sự cố xảy ra thì tê liệt vì quá tải thông tin.

> **💡 Vì sao đừng đo mọi thứ:** Mỗi metric bạn thu thập đều tốn chi phí lưu trữ, chi phí truy vấn, và — quan trọng hơn — **chi phí chú ý của con người**. Một dashboard 80 biểu đồ tệ hơn một dashboard 6 biểu đồ đúng trọng tâm, vì trong khủng hoảng bạn không có thời gian quét 80 ô. Các "phương ppháp luận" dưới đây tồn tại để trả lời câu hỏi: *đo cái gì trước?*

**4 Golden Signals** (do Google đúc kết trong sách SRE) — bốn tín hiệu vàng cho một *dịch vụ hướng người dùng*:

1. **Latency (độ trễ):** request mất bao lâu? *Tách riêng* latency của request thành công và request lỗi — vì lỗi thường trả về nhanh, làm đẹp số trung bình một cách giả tạo.
2. **Traffic (lưu lượng):** hệ thống đang chịu bao nhiêu tải? (request/giây).
3. **Errors (lỗi):** tỉ lệ request thất bại (5xx, timeout...).
4. **Saturation (độ bão hòa):** hệ thống "đầy" đến mức nào? (CPU, RAM, hàng đợi gần giới hạn chưa). Đây là tín hiệu *dự báo* — bão hòa cao báo hiệu sự cố sắp tới.

**RED** — biến thể gọn cho **service** (đặc biệt hợp microservice): **R**ate (lưu lượng), **E**rrors (lỗi), **D**uration (độ trễ). Về bản chất là Golden Signals bỏ đi Saturation.

**USE** — dành cho **tài nguyên** (resource: CPU, disk, memory, network): **U**tilization (mức sử dụng %), **S**aturation (mức chờ/quá tải), **E**rrors (lỗi phần cứng/thiết bị).

> **🧠 Mẹo — dùng cái nào khi nào:** Dùng **RED cho service** (thứ khách hàng gọi tới) và **USE cho resource** (thứ chống đỡ bên dưới). Ví dụ: service `checkout` → đo RED (bao nhiêu request, bao nhiêu lỗi, chậm cỡ nào). Node/máy chủ chạy nó → đo USE (CPU dùng bao nhiêu %, có bị nghẽn I/O không, disk có lỗi không). Kết hợp cả hai, bạn thấy được cả "trải nghiệm người dùng" lẫn "sức khỏe hạ tầng".

> **⚠️ Lưu ý:** Đừng chỉ đo giá trị *trung bình* của latency. Trung bình che giấu thảm họa: nếu 95% request nhanh 50ms nhưng 5% request mất 5 giây, trung bình vẫn "đẹp" (~300ms) trong khi 5% khách đang rất khó chịu. Luôn nhìn **percentile** (p95, p99) — đó là lý do sau này bạn sẽ học hàm `histogram_quantile()` trong PromQL.

## Liên hệ thực tế: khi có sự cố, nhìn vào đâu trước?

Gộp tất cả lại thành một quy trình tinh thần bạn có thể áp dụng ngay từ lần trực đầu tiên:

```text
1. TRIỆU CHỨNG  → Dashboard Golden Signals: latency/errors đang bất thường ở service nào?
        │           (Metrics trả lời: Ở ĐÂU / KHI NÀO)
        ▼
2. KHOANH VÙNG  → Layer nào? App / container / node / network / DB?
        │           Xem 'up' (target sống?), kube-state-metrics (pod restart?), USE của node.
        ▼
3. ĐI SÂU       → Trace một request lỗi mẫu: nghẽn ở mắt xích nào?
        │           (Traces trả lời: Ở ĐÂU CHẬM)
        ▼
4. NGUYÊN NHÂN  → Đọc log của service/thời điểm đó: chính xác điều gì xảy ra?
                    (Logs trả lời: TẠI SAO)
```

Ví dụ đi hết một vòng: Alert báo "tỉ lệ 5xx của `checkout` = 8%" (bước 1, metrics). Bạn kiểm tra `up` → tất cả target UP, không phải service chết. Nhìn USE của các node → một node CPU 98% (bước 2). Trace vài request lỗi → chúng đều rơi vào pod nằm trên node quá tải đó (bước 3). Đọc log pod → `context deadline exceeded` khi gọi DB (bước 4). Kết luận: node quá tải làm request tới DB timeout. Cách xử lý (sẽ học ở Session 4): giãn tải khỏi node đó / tăng resource / kiểm tra vì sao node nghẽn.

> **💡 Vì sao quy trình này hiệu quả:** Nó luôn đi từ **rộng đến hẹp** và từ **rẻ đến đắt**. Bạn bắt đầu bằng metrics (rẻ, nhanh, toàn cảnh) để định vị, rồi mới đào vào traces và logs (đắt, chi tiết) đúng chỗ cần. Người mới hay làm ngược — nhảy thẳng vào đọc log của một pod ngẫu nhiên và lạc lối hàng giờ. Kỷ luật "metrics trước" giúp bạn không lãng phí thời gian ở 2 giờ sáng.

## Tóm tắt

- **Monitoring** theo dõi các vấn đề *đã biết trước* (known-unknowns); **Observability** cho phép điều tra các vấn đề *chưa từng lường tới* (unknown-unknowns). K8s động và phù du khiến monitoring truyền thống không đủ.
- **3 trụ cột:** *Metrics* (ở đâu/khi nào — rẻ, nhanh, ít chi tiết), *Logs* (tại sao — chi tiết, đắt), *Traces* (ở đâu chậm — xuyên suốt request, phải sampling). Cần cả ba vì không loại nào vừa rẻ vừa nhanh vừa chi tiết.
- **Bản đồ công cụ:** Prometheus/VictoriaMetrics/Thanos (metrics), Loki/ELK (logs), Jaeger/Tempo/OpenTelemetry (traces), Alertmanager/Grafana/PagerDuty (alert), và các thành phần k8s-native (Metrics Server, kube-state-metrics, cAdvisor). Chọn theo quy mô, chi phí và stack sẵn có.
- **Prometheus chọn PULL** chủ yếu để *phát hiện lỗi tức thì* (`up=0`) và *hợp với service discovery* của k8s; vá điểm yếu (job ngắn) bằng Pushgateway.
- **Golden Signals (Latency/Traffic/Errors/Saturation)**, **RED cho service**, **USE cho resource** giúp bạn chọn *đúng metric quan trọng* thay vì đo mọi thứ.
- Khi sự cố: đi từ **Metrics → Traces → Logs**, từ rộng đến hẹp, từ rẻ đến đắt.

## Câu hỏi tự kiểm tra

1. Một dashboard tổng CPU của cluster đang xanh (bình thường), nhưng khách vẫn báo checkout lỗi. Vì sao monitoring truyền thống có thể "bỏ sót" tình huống này, và observability giúp gì?
2. Bạn cần biết *chính xác dòng lệnh SQL nào* gây lỗi trong một request thất bại. Trụ cột nào (Metrics/Logs/Traces) trả lời tốt nhất, và vì sao hai trụ cột còn lại không đủ?
3. Giải thích bằng lời của bạn: vì sao mô hình *pull* của Prometheus giúp phát hiện một service chết dễ hơn mô hình *push*?
4. Phân biệt vai trò của **Metrics Server** và **Prometheus** trong Kubernetes. Vì sao `kubectl top` chạy được không có nghĩa là bạn "đã có monitoring"?
5. Cho một service `payment` và node chạy nó. Bạn sẽ áp dụng phương pháp nào (RED hay USE) cho từng đối tượng, và liệt kê các metric cụ thể bạn ưu tiên đo?
