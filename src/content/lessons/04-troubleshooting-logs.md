---
title: "Bài 4 — Troubleshooting, đọc logs & fix cơ bản"
session: 4
duration: "90 phút"
description: "Quy trình chẩn đoán 5 bước, cách kết hợp metrics và logs, xử lý các lỗi k8s/infra phổ biến và fix an toàn."
order: 4
---

## Tại sao bài này quan trọng

Ba bài trước bạn đã dựng được "giác quan" cho hệ thống: Prometheus thu thập metrics, Grafana vẽ dashboard, PromQL trả lời câu hỏi. Nhưng giám sát không phải là mục tiêu cuối cùng — nó chỉ là công cụ. **Mục tiêu cuối cùng là: khi hệ thống hỏng, bạn khôi phục được nó nhanh, đúng, và không làm hỏng thêm.** Đó chính là troubleshooting, và đây là bài quan trọng nhất của cả khóa.

Vì sao quan trọng nhất? Bởi vì đây là lúc mọi thứ bạn học "va vào thực tế". Lúc 2 giờ sáng có alert nổ, khách hàng phàn nàn, sếp nhắn tin — áp lực rất lớn. Người mới thường phản ứng theo bản năng: thấy pod đỏ thì restart, thấy lỗi thì Google copy-paste lệnh đầu tiên tìm được. Đôi khi may mắn hết lỗi, nhưng bạn **không hiểu tại sao**, nên lần sau nó lại xảy ra và bạn lại loay hoay. Tệ hơn, một "fix mù" có thể xoá mất bằng chứng hoặc gây sự cố lớn hơn.

Bài này dạy bạn một thứ khác: **tư duy chẩn đoán có hệ thống**. Giống như bác sĩ không kê đơn ngay khi bệnh nhân vừa bước vào cửa, mà hỏi triệu chứng, khám, xét nghiệm rồi mới chẩn đoán. Khi bạn có quy trình, bạn bình tĩnh hơn, nhanh hơn, và quan trọng nhất: bạn **học được** từ mỗi sự cố.

> 📷 **Ảnh đề xuất:** sơ đồ vòng đời một sự cố từ lúc alert nổ đến lúc post-mortem · từ khoá tìm: "incident lifecycle diagram devops"

---

## Tư duy nền: quy trình chẩn đoán 5 bước

Trước khi học lệnh, hãy học **quy trình**. Lệnh là công cụ; quy trình là cách bạn dùng công cụ đúng lúc, đúng chỗ.

| Bước | Tên | Câu hỏi cần trả lời | Đầu ra |
|---|---|---|---|
| 1 | Nhận diện triệu chứng | Cái gì đang sai? Ai/cái gì bị ảnh hưởng? | Mô tả rõ ràng của lỗi |
| 2 | Khoanh vùng | Lỗi ở tầng nào: app / container / node / network / DB? | Thu hẹp phạm vi |
| 3 | Thu thập bằng chứng | Metrics nói gì? Logs nói gì? Events nói gì? | Dữ liệu khách quan |
| 4 | Giả thuyết & kiểm chứng | Nguyên nhân gốc khả dĩ là gì? Có đúng không? | Nguyên nhân được xác nhận |
| 5 | Fix → xác nhận → ghi lại | Sửa thế nào an toàn? Đã hết chưa? Học được gì? | Hệ thống ổn + bài học |

> **💡 Vì sao đừng nhảy vào fix ngay:** Khi bạn fix mà chưa hiểu nguyên nhân, bạn đang "đoán mò có hành động". Ba rủi ro lớn: (1) **Xoá mất bằng chứng** — restart pod làm mất log và trạng thái, sau này không tài nào biết vì sao nó chết. (2) **Fix nhầm triệu chứng thay vì gốc rễ** — tăng RAM cho pod OOM trong khi thật ra app rò rỉ bộ nhớ, vài giờ sau lại chết. (3) **Gây sự cố dây chuyền** — sửa config vội trên production có thể làm sập thêm service khác. Ba mươi giây bình tĩnh khoanh vùng thường tiết kiệm ba mươi phút chữa cháy sau đó.

> **⚠️ Lưu ý:** Bước 5 không kết thúc ở chữ "Fix". Rất nhiều người sửa xong là bỏ đi, không **xác nhận lại** bằng dashboard/log và không **ghi lại**. Xác nhận để chắc lỗi thật sự hết (chứ không phải tạm ẩn); ghi lại (post-mortem nhẹ: triệu chứng → nguyên nhân → cách fix) để lần sau bạn hoặc đồng đội xử lý trong 5 phút thay vì 5 tiếng.

---

## Nguyên tắc vàng: metrics cho biết Ở ĐÂU/KHI NÀO, logs cho biết TẠI SAO

Đây là câu quan trọng nhất bài. Hãy khắc cốt ghi tâm:

- **Metrics** là những con số theo thời gian: CPU, RAM, số request/giây, latency. Chúng cho bạn thấy **"ở đâu"** (host nào, service nào) và **"khi nào"** (spike lúc 14:32). Metrics giỏi phát hiện *có gì đó bất thường* nhưng không nói *vì sao*.
- **Logs** là dòng sự kiện dạng text app ghi ra: "Connection refused", "NullPointerException tại dòng 42", "OOM". Chúng cho bạn biết **"tại sao"** — nguyên nhân cụ thể.

> **💡 Vì sao phải kết hợp cả hai:** Nếu chỉ nhìn metrics, bạn thấy "latency tăng vọt lúc 14:32" nhưng không biết vì sao → chỉ đoán. Nếu chỉ đọc logs, bạn chìm trong hàng triệu dòng, không biết đoạn nào liên quan → mò kim đáy bể. Sức mạnh nằm ở **tương quan thời gian**: dùng metrics để tìm ra *đúng thời điểm và đúng nơi* sự cố xảy ra (14:32 trên node-3), rồi mở logs *đúng khoảng thời gian đó, đúng nơi đó* để đọc "tại sao". Metrics thu hẹp không gian tìm kiếm; logs giải thích nguyên nhân. Đó là lý do Bài 2–3 (metrics) và Bài 4 (logs) phải đi cùng nhau.

Quy trình kết hợp thực tế:

1. Dashboard báo đỏ → xác định **khi nào** spike bắt đầu (ví dụ 14:32) và **ở đâu** (pod X, node Y).
2. Nhảy vào logs của đúng pod X, lọc quanh mốc 14:32.
3. Tìm dòng lỗi đầu tiên ngay trước spike — đó thường là nguyên nhân gốc, phần còn lại chỉ là hệ quả dây chuyền.

> 📷 **Ảnh đề xuất:** hai biểu đồ đặt cạnh nhau — một dashboard metric có spike và một cửa sổ log với dòng lỗi cùng timestamp · từ khoá tìm: "correlate metrics logs timeline observability"

---

## Bộ lệnh kubectl cần thuộc lòng

Đây là "bộ đồ nghề" tối thiểu. Với mỗi lệnh, hiểu **nó cho ta cái gì** quan trọng hơn học thuộc cú pháp.

```bash
# 1. Nhìn tổng thể: pod nào đang chạy, ở node nào, IP gì, restart mấy lần
kubectl get pods -o wide

# 2. "Bệnh án" chi tiết của 1 pod — đọc phần Events ở cuối là quan trọng nhất
kubectl describe pod <pod>

# 3. Đọc log của container trong pod
kubectl logs <pod>
kubectl logs <pod> -c <container>     # pod nhiều container thì chỉ định container
kubectl logs <pod> --previous         # log của LẦN CHẠY TRƯỚC (trước khi crash)

# 4. Xem tiêu thụ tài nguyên thực tế (cần Metrics Server)
kubectl top pod
kubectl top node

# 5. Xem toàn bộ sự kiện cluster, sắp xếp theo thời gian
kubectl get events --sort-by=.lastTimestamp
```

**Từng lệnh cho ta gì:**

- `get pods -o wide`: bức tranh toàn cảnh. Cột `STATUS` (Running/CrashLoopBackOff/Pending...), `RESTARTS` (restart nhiều = có vấn đề lặp lại), `NODE` (lỗi có tập trung ở 1 node không?). Đây luôn là lệnh **đầu tiên**.
- `describe pod`: đọc phần **Events** ở cuối output — đây là nơi Kubernetes kể lại "chuyện gì đã xảy ra": kéo image thất bại, probe fail, bị OOMKilled, không schedule được... 80% câu trả lời nằm ở đây.
- `logs`: đọc "tiếng nói" của chính ứng dụng.
- `logs --previous`: **cực kỳ quan trọng với CrashLoopBackOff.** Khi pod chết và restart, log hiện tại là của lần chạy mới (thường trống). Nguyên nhân chết nằm ở log **lần trước** → phải có cờ `--previous`.
- `top`: metrics tức thời để đối chiếu — pod này có thật sự ăn hết RAM không?
- `get events --sort-by`: dòng thời gian sự kiện toàn cluster, hữu ích khi nghi vấn đề ở tầng node/scheduler chứ không riêng 1 pod.

> **🧠 Mẹo:** Khi vào một sự cố lạ, gõ theo thứ tự: `get pods -o wide` → thấy pod nghi ngờ → `describe pod` (đọc Events) → `logs --previous`. Ba lệnh này giải quyết phần lớn ca bệnh trước khi bạn cần đến bất cứ thứ gì phức tạp hơn.

Ngoài k8s, hai lệnh infra cần biết:

```bash
# Log của container Docker thuần
docker logs <container> --tail 100 -f

# Log của service systemd trên node (Linux)
journalctl -u <service> -n 200 --no-pager
journalctl -u kubelet --since "10 min ago"    # lọc theo thời gian
```

> **💡 Vì sao dùng `journalctl`:** Khi vấn đề nằm dưới k8s — kubelet trên node lỗi, Docker daemon treo, disk đầy — thì `kubectl` có thể chính nó cũng không phản hồi. Lúc đó bạn phải SSH vào node và đọc log hệ thống bằng `journalctl`. Nó là lớp phòng thủ cuối khi cả cluster "câm".

---

## Các lỗi phổ biến: dấu hiệu → nguyên nhân gốc → chẩn đoán → fix

Đây là phần "cẩm nang bệnh học". Với mỗi lỗi, hiểu **nguyên nhân gốc** để không fix mù.

### CrashLoopBackOff

- **Dấu hiệu:** `STATUS = CrashLoopBackOff`, `RESTARTS` tăng liên tục. "BackOff" nghĩa là k8s cố restart nhưng thất bại nhiều lần nên **giãn dần** thời gian chờ giữa các lần (10s, 20s, 40s...).
- **Nguyên nhân gốc:** container khởi động rồi **chết ngay**. Thường do: (1) lỗi trong code lúc start, (2) thiếu biến môi trường/config/secret, (3) không kết nối được dependency (DB, API) lúc khởi động, (4) command/entrypoint sai.
- **Chẩn đoán:**
  ```bash
  kubectl describe pod <pod>            # xem Exit Code, Reason trong Last State
  kubectl logs <pod> --previous         # đọc log lần chết trước — CHÌA KHÓA
  ```
  Chú ý **Exit Code**: `0` là bình thường; `1` là lỗi app chung; `137` là bị kill (thường OOM); `139` là segfault.
- **Fix:** tuỳ nguyên nhân — sửa config/env thiếu, sửa bug code rồi deploy image mới, đảm bảo dependency sẵn sàng (thêm init container hoặc retry). **Không** chỉ restart, vì nó sẽ lại chết.

> 📷 **Ảnh đề xuất:** output `kubectl get pods` có một pod trạng thái CrashLoopBackOff với cột RESTARTS cao · từ khoá tìm: "kubectl CrashLoopBackOff terminal output"

### ImagePullBackOff / ErrImagePull

- **Dấu hiệu:** `STATUS = ImagePullBackOff`. Pod kẹt ở đây, chưa từng chạy.
- **Nguyên nhân gốc:** k8s **không kéo được image**. Thường do: sai tên image/tag (typo, tag không tồn tại), registry private thiếu `imagePullSecret`, hoặc mạng tới registry hỏng.
- **Chẩn đoán:** `kubectl describe pod <pod>` → đọc Events, sẽ thấy rõ `Failed to pull image ... not found` hoặc `unauthorized`.
- **Fix:** sửa lại tên/tag image cho đúng; nếu registry private thì tạo và gắn `imagePullSecret`; kiểm tra kết nối mạng tới registry.

> **💡 Vì sao lỗi này "dễ" hơn CrashLoop:** Nó xảy ra *trước khi* container chạy, nên nguyên nhân luôn nằm gọn trong Events của `describe` — hầu như không cần đọc log app. Chỉ cần đọc đúng dòng Event là ra.

### OOMKilled

- **Dấu hiệu:** trong `describe`, phần Last State ghi `Reason: OOMKilled`; Exit Code `137`. Pod có thể restart lặp hoặc vào CrashLoop.
- **Nguyên nhân gốc:** container dùng RAM **vượt `limits.memory`** → kernel giết nó. Do (1) limit đặt quá thấp so với nhu cầu thật, hoặc (2) app **rò rỉ bộ nhớ** (memory leak).
- **Chẩn đoán:**
  ```bash
  kubectl describe pod <pod>     # tìm OOMKilled, Exit Code 137
  kubectl top pod                # xem mức RAM thực tế đang dùng
  ```
  Đối chiếu với dashboard RAM (Bài 3): nếu RAM tăng đều rồi rớt (do bị kill) lặp lại theo hình răng cưa → **rò rỉ**. Nếu RAM ổn định nhưng luôn sát trần → **limit quá thấp**.
- **Fix:** nếu limit thấp thật → tăng `limits.memory`. Nếu rò rỉ → tăng limit chỉ là **tạm thời**, phải sửa app (bug gốc). Đây là ví dụ kinh điển của "fix triệu chứng vs fix gốc".

> **⚠️ Lưu ý:** Đừng phản xạ "OOM thì tăng RAM". Hãy hỏi: *vì sao* nó cần nhiều RAM đến vậy? Nếu là leak mà bạn cứ tăng limit, bạn chỉ trì hoãn cái chết và đốt tiền hạ tầng. Metrics (hình răng cưa trên dashboard) chính là bằng chứng phân biệt hai trường hợp.

### Pending (không schedule được)

- **Dấu hiệu:** `STATUS = Pending` kéo dài, pod chưa được gán node.
- **Nguyên nhân gốc:** scheduler **không tìm được node phù hợp**. Thường do: (1) cụm thiếu tài nguyên (không node nào đủ CPU/RAM cho `requests` của pod), (2) `nodeSelector`/`affinity`/`taints & tolerations` không khớp node nào, (3) PVC chưa được cấp (chờ volume).
- **Chẩn đoán:** `kubectl describe pod <pod>` → Events ghi rõ, ví dụ `0/3 nodes are available: 3 Insufficient cpu`.
- **Fix:** giải phóng/thêm tài nguyên (scale node, giảm `requests`), sửa nodeSelector/toleration cho khớp, hoặc xử lý PVC/StorageClass.

> **💡 Vì sao đọc kỹ Events ở đây là bắt buộc:** Pending có nhiều nguyên nhân trông giống nhau nhưng cách fix hoàn toàn khác. Câu Event của scheduler nói thẳng lý do ("Insufficient cpu" vs "node(s) had taint...") — đọc đúng câu đó là bạn biết đi hướng nào, khỏi mò.

### Liveness / Readiness probe failed

- **Dấu hiệu:** pod restart liên tục (liveness fail) hoặc `READY 0/1` dù đang Running (readiness fail); traffic không vào được service.
- **Phân biệt bản chất:**
  - **Liveness probe** hỏi "app còn *sống* không?" — fail thì k8s **giết và restart** container.
  - **Readiness probe** hỏi "app *sẵn sàng nhận traffic* chưa?" — fail thì k8s **rút pod khỏi Service** (không gửi request nữa) nhưng **không** restart.
- **Nguyên nhân gốc:** endpoint health check trả về lỗi hoặc quá chậm. Do app thật sự hỏng, hoặc **cấu hình probe sai**: `initialDelaySeconds` quá ngắn (app chưa kịp khởi động đã bị kiểm tra), timeout quá gắt, sai đường dẫn/port.
- **Chẩn đoán:** `describe pod` xem Events (`Liveness probe failed: HTTP 500`), kiểm tra cấu hình probe trong manifest, thử `curl` thẳng vào endpoint health từ trong pod.
- **Fix:** sửa app nếu health check đúng mà app hỏng; nới `initialDelaySeconds`/`timeoutSeconds`/`failureThreshold` nếu app khởi động chậm; sửa path/port nếu cấu hình sai.

> **⚠️ Lưu ý:** Một pod app lành nhưng khởi động chậm + `initialDelaySeconds` quá ngắn = vòng lặp chết oan: liveness fail → bị kill → restart → lại chưa kịp start → lại fail. Nhìn bề ngoài giống hệt CrashLoopBackOff nhưng nguyên nhân là **cấu hình probe**, không phải bug app. Đây là lý do phải đọc Events để phân biệt.

---

## Các lỗi ở tầng infra/node

Không phải lỗi nào cũng nằm trong pod. Nhiều sự cố gốc ở node hoặc dịch vụ nền.

| Lỗi | Dấu hiệu | Chẩn đoán nhanh | Fix cơ bản |
|---|---|---|---|
| **Disk full** | Pod bị evict, node `DiskPressure`, ghi file lỗi | `df -h`, `du -sh /*` tìm thư mục phình | Dọn log/image cũ (`docker system prune`), mở rộng disk, xoay log |
| **High load** | Latency cao, `top`/`uptime` load average lớn | `top`, `htop`, `uptime`, đối chiếu metric CPU | Tìm process ngốn CPU, scale, giới hạn tài nguyên |
| **DNS lỗi** | App báo "unknown host", timeout kết nối service | `nslookup <svc>`, kiểm tra CoreDNS pod | Restart/kiểm tra CoreDNS, sửa config DNS |
| **Port bị chiếm** | Service không start, "address already in use" | `ss -ltnp` / `netstat -tulpn \| grep <port>` | Tắt process chiếm port hoặc đổi port |
| **DB connection cạn** | App log "too many connections", 5xx tăng | Log app + metric DB exporter (số connection) | Chỉnh connection pool, tăng `max_connections`, tìm connection leak |

> **💡 Vì sao DB connection cạn hay bị chẩn đoán nhầm:** Triệu chứng xuất hiện ở **app** (5xx, timeout), nên người ta lao vào sửa app. Nhưng nguyên nhân gốc ở **DB** (hết slot connection). Chỉ khi bạn đối chiếu log app ("too many connections") với **metric số connection từ DB exporter** (Bài 2) — thấy nó chạm trần `max_connections` — bạn mới nhìn ra đúng gốc. Lại một minh chứng: logs (tại sao) + metrics (ở đâu/khi nào) cùng nhau mới ra sự thật.

> 📷 **Ảnh đề xuất:** biểu đồ số lượng DB connection tăng dần chạm ngưỡng trần rồi app bắt đầu báo lỗi · từ khoá tìm: "database connection pool exhausted graph"

---

## Cách đọc log hiệu quả

Log có thể hàng triệu dòng. Đọc bừa là tự làm khó mình. Vài kỹ thuật cốt lõi:

**1. Lọc theo log level.** Đa số app ghi kèm mức: `DEBUG`, `INFO`, `WARN`, `ERROR`, `FATAL`. Khi cháy nhà, bắt đầu từ `ERROR`/`FATAL`:

```bash
kubectl logs <pod> | grep -iE "error|fatal|exception|panic"
```

**2. Tìm stack trace — và đọc dòng ĐẦU.** Khi app lỗi (nhất là Java/Python), nó in ra stack trace dài. Dòng **đầu tiên** của trace mới là lỗi thật (ví dụ `NullPointerException`); các dòng sau chỉ là đường đi của lời gọi hàm. Đừng bị hàng chục dòng "at com.xxx..." làm rối.

**3. Tương quan timestamp với metric spike.** Đây là bước nối metrics ↔ logs. Từ dashboard bạn biết spike lúc 14:32:15 → lọc log quanh đúng mốc đó:

```bash
kubectl logs <pod> --since=10m | grep "14:32"
docker logs <container> --since 10m 2>&1 | grep -iE "error"
```

Dòng lỗi **sớm nhất** ngay trước spike thường là nguyên nhân gốc; những lỗi sau đó thường chỉ là hệ quả dây chuyền.

**4. Dùng grep thông minh.** Lọc theo request ID/trace ID để lần theo một request xuyên nhiều service; dùng `-A`/`-B` (after/before) để lấy ngữ cảnh quanh dòng lỗi:

```bash
kubectl logs <pod> | grep -B2 -A5 "OutOfMemory"
```

> **🧠 Mẹo:** Luôn hỏi "**dòng lỗi đầu tiên** là gì?" thay vì "**dòng lỗi cuối cùng** là gì?". Hệ thống hỏng theo hiệu ứng domino: một lỗi gốc kéo theo chuỗi lỗi. Lỗi cuối bạn nhìn thấy thường xa nguyên nhân nhất. Truy ngược về lỗi *đầu tiên* theo thời gian sẽ dẫn bạn tới gốc rễ.

---

## Nguyên tắc fix an toàn

Tìm ra nguyên nhân rồi, đừng vội sửa liều. "An toàn" nghĩa là: có thể **hoàn tác**, không làm hỏng thêm, và **xác nhận được** kết quả.

- **Restart có kiểm soát.** Restart là hợp lệ khi bạn *đã thu thập bằng chứng* (đã `logs --previous`, đã `describe`). Restart để **khôi phục dịch vụ**, không phải để giấu lỗi. Với Deployment, `kubectl rollout restart deployment/<name>` cuốn chiếu từng pod, giữ dịch vụ không gián đoạn.
- **Rollback khi lỗi đến từ bản deploy mới.** Nếu sự cố bắt đầu ngay sau một lần deploy, khả năng cao là bản mới có vấn đề. `kubectl rollout undo deployment/<name>` đưa về bản trước — thường là cách khôi phục **nhanh và an toàn nhất**, sửa gốc sau khi dịch vụ đã ổn.
- **Tăng resource limit** khi bằng chứng cho thấy limit thật sự thấp (không phải leak).
- **Sửa config** (env, ConfigMap, probe...) khi nguyên nhân là cấu hình. Đổi ít nhất có thể mỗi lần để biết chính xác thay đổi nào có tác dụng.

Và luôn kết bằng **xác nhận**:

> **💡 Vì sao "xác nhận lại" là bắt buộc, không phải tuỳ chọn:** Fix xong mà không kiểm tra thì bạn chỉ *tin* là đã hết, chưa *biết*. Sau mỗi thay đổi hãy quay lại: pod đã `Running` và `READY 1/1` chưa (`kubectl get pods`)? Dashboard đã hết đỏ, metric về bình thường chưa? Log còn phun lỗi không? Đôi khi lỗi chỉ tạm ẩn rồi quay lại sau vài phút — chỉ có quan sát bằng dashboard/log mới bắt được. Đây chính là lúc công sức Bài 2–3 dựng monitoring "trả cổ tức".

```bash
# Rollback nhanh khi bản deploy mới gây lỗi
kubectl rollout undo deployment/<name>

# Restart cuốn chiếu, không gián đoạn dịch vụ
kubectl rollout restart deployment/<name>

# Xác nhận sau khi fix
kubectl get pods -o wide
kubectl rollout status deployment/<name>
```

> **⚠️ Lưu ý:** Trên production, thay đổi từng bước nhỏ và ghi lại mình đã đổi gì. Nếu đổi 5 thứ cùng lúc rồi hết lỗi, bạn không biết thứ nào thật sự chữa được — và không học được gì cho lần sau.

---

## Dùng AI hỗ trợ troubleshoot

AI là "trợ lý chẩn đoán" tốc độ cao — nhưng nó **gợi ý giả thuyết**, còn **kiểm chứng và quyết định vẫn là bạn**. Nó không thấy cluster của bạn; nó chỉ đọc thứ bạn dán vào.

Cách dùng hiệu quả: cung cấp cho AI đúng những gì bạn thu thập ở bước 3 (bằng chứng) — log + describe — và yêu cầu nó liệt kê nguyên nhân khả dĩ *kèm cách kiểm chứng*, chứ không xin nó "fix hộ".

> **Prompt mẫu:**
> "Đây là log lỗi của pod: `<paste 30–50 dòng log, gồm cả stack trace>`.
> Đây là mô tả pod: `<paste kubectl describe pod, nhất là phần Events và Last State>`.
> Hãy nêu **3 nguyên nhân khả dĩ nhất** xếp theo xác suất, và với mỗi nguyên nhân cho tôi **lệnh cụ thể để kiểm chứng**. Chưa cần đưa cách fix vội."

> **🧠 Mẹo:** Dán kèm cả **metrics** ("dashboard cho thấy RAM tăng răng cưa rồi rớt, lặp mỗi ~8 phút") sẽ giúp AI phân biệt được leak vs limit thấp — đúng nguyên tắc vàng "metrics + logs". Càng nhiều ngữ cảnh khách quan, gợi ý càng trúng.

> **⚠️ Lưu ý:** Đừng bao giờ chạy lệnh AI đưa ra mà không hiểu nó làm gì, đặc biệt là lệnh có `delete`, `scale`, `apply` trên production. AI có thể "tự tin sai". Luôn qua bước kiểm chứng của chính bạn trước khi tác động vào hệ thống thật. Và không dán thông tin nhạy cảm (secret, token, IP nội bộ) vào công cụ AI bên ngoài.

---

## Thực hành

Áp dụng quy trình 5 bước vào các tình huống lỗi được gieo sẵn (service down, OOM/CPU spike, DB connection cạn) — với mỗi case, trình bày đủ: triệu chứng → bằng chứng (log + metric) → nguyên nhân gốc → cách fix → xác nhận đã hết.

👉 [Lab 4](/bai-giai/lab-04-troubleshooting)

---

## Tóm tắt

- **Quy trình 5 bước** (Nhận diện → Khoanh vùng → Thu thập bằng chứng → Giả thuyết & kiểm chứng → Fix → xác nhận → ghi lại) giúp bạn bình tĩnh, nhanh và học được từ mỗi sự cố. Đừng nhảy vào fix ngay: fix mù xoá bằng chứng, chữa nhầm triệu chứng, và gây sự cố dây chuyền.
- **Nguyên tắc vàng:** metrics cho biết *ở đâu / khi nào*, logs cho biết *tại sao*. Dùng metrics thu hẹp thời điểm và nơi chốn, rồi đọc log đúng chỗ đó để tìm nguyên nhân.
- **Bộ lệnh cốt lõi:** `get pods -o wide` → `describe pod` (đọc Events) → `logs --previous`. Kèm `top`, `get events --sort-by`, và `docker logs` / `journalctl` cho tầng infra.
- **Cẩm nang lỗi:** CrashLoopBackOff (chết ngay khi start), ImagePullBackOff (kéo image lỗi), OOMKilled (vượt RAM limit — phân biệt leak vs limit thấp), Pending (không schedule được), probe failed (liveness kill, readiness rút traffic), cùng nhóm infra: disk full, high load, DNS, port bị chiếm, DB connection cạn.
- **Đọc log:** lọc theo level, đọc dòng đầu của stack trace, tương quan timestamp với metric spike, truy về **lỗi đầu tiên**.
- **Fix an toàn:** restart có kiểm soát, rollback bản deploy mới, tăng limit/sửa config đúng gốc — và **luôn xác nhận lại** bằng dashboard/log.
- **AI** là trợ lý sinh giả thuyết: đưa nó log + describe (+ metrics), xin nguyên nhân *kèm cách kiểm chứng*, nhưng quyết định cuối cùng là của bạn.

## Câu hỏi tự kiểm tra

1. Vì sao không nên restart pod ngay khi thấy nó lỗi, trước khi làm gì khác? Ba rủi ro của "fix mù" là gì?
2. Diễn giải nguyên tắc vàng bằng lời của bạn: metrics và logs mỗi thứ trả lời câu hỏi nào, và vì sao phải kết hợp?
3. Pod đang CrashLoopBackOff. Vì sao `kubectl logs <pod>` thường trống, và bạn phải thêm cờ nào để đọc đúng nguyên nhân?
4. Một pod bị OOMKilled. Làm sao dùng dashboard RAM để phân biệt "limit đặt quá thấp" với "app rò rỉ bộ nhớ"? Cách fix hai trường hợp khác nhau ra sao?
5. Phân biệt liveness probe và readiness probe: mỗi cái khi fail thì Kubernetes làm gì? Vì sao `initialDelaySeconds` quá ngắn có thể gây vòng lặp restart giống CrashLoopBackOff?
6. App báo "too many connections" và 5xx tăng. Vì sao đây là ví dụ điển hình cần cả log lẫn metric để tìm đúng nguyên nhân gốc?
7. Khi đọc một stack trace dài, vì sao bạn nên tập trung vào dòng đầu tiên chứ không phải dòng cuối? Và vì sao "lỗi đầu tiên theo thời gian" quan trọng hơn "lỗi cuối cùng bạn thấy"?
8. Sau khi fix xong, hai việc bắt buộc còn lại là gì và vì sao bỏ chúng đi là sai lầm?
