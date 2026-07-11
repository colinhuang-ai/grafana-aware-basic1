---
title: "Bài 5 — Tích hợp Test tự động vào Jenkins"
session: 5
duration: "90 phút"
description: "Vì sao cần test trong CI/CD, kim tự tháp test, và tích hợp Selenium/JUnit/pytest vào pipeline Jenkins đúng cách."
order: 5
---

## Tại sao bài này quan trọng

Hãy tưởng tượng một buổi chiều thứ Sáu. Một bạn dev merge nhánh `feature/login-v2` vào `main`, deploy lên production, rồi tắt máy về nhà. Đến 21h, tổng đài chăm sóc khách hàng cháy máy: không ai đăng nhập được. Team ứng cứu mất 3 tiếng để phát hiện ra một `if` bị đảo điều kiện — một lỗi mà **một unit test 5 dòng** đã có thể chặn lại ngay lúc code còn nằm trên máy dev.

Đó chính là lý do bài này tồn tại. Trong toàn bộ khoá học, bạn đã học cách **nhìn thấy** hệ thống đang sống hay chết (Prometheus, Grafana) và cách **chữa** khi nó ốm (troubleshooting). Bài 5 là mảnh ghép cuối: **ngăn bệnh trước khi nó ra tới production**. Monitoring cho bạn biết "có gì đó hỏng" sau khi deploy; test tự động trong CI/CD cho bạn biết "cái này sẽ hỏng" *trước khi* deploy. Cả hai bổ trợ nhau, nhưng phòng bệnh luôn rẻ hơn chữa bệnh.

Điều quan trọng nhất bài này muốn bạn mang về không phải là cú pháp `Jenkinsfile` (bạn có thể tra cứu bất cứ lúc nào), mà là **tư duy đằng sau**: tại sao đặt quality gate ở đâu, tại sao viết nhiều loại test này mà ít loại test kia, và tại sao một test "chập chờn" (flaky) lại nguy hiểm hơn cả không có test.

> 📷 **Ảnh đề xuất:** sơ đồ CI/CD pipeline có các cổng test giữa Build và Deploy · từ khoá tìm: "ci cd pipeline quality gate testing stages"

---

## Vì sao cần testing trong CI/CD

### Chi phí của một lỗi tăng theo thời gian phát hiện

Có một quy luật kinh điển trong kỹ thuật phần mềm: **chi phí sửa một lỗi tăng theo cấp số nhân theo thời điểm phát hiện**. Một lỗi bắt được lúc đang gõ code chỉ tốn vài phút. Cũng lỗi đó lọt tới review tốn vài chục phút. Lọt tới QA tốn hàng giờ. Lọt ra production, nó tốn: thời gian điều tra sự cố + downtime + mất niềm tin khách hàng + hotfix gấp lúc nửa đêm.

| Lỗi bị phát hiện ở đâu | Chi phí tương đối | Ai chịu trận |
|---|---|---|
| Lúc gõ code (IDE) | 1x | Chính dev đó, ngay lập tức |
| Khi push (CI unit test) | ~5x | Dev, trong vài phút |
| Trong QA/staging | ~15x | Tester + dev |
| Trên production | ~100x | Cả team + khách hàng |

> **💡 Vì sao:** Con số "100x" không phải để doạ. Trên production, lỗi không chỉ là dòng code sai — nó kéo theo dữ liệu bẩn đã ghi vào DB, khách hàng đã thấy màn hình lỗi, và áp lực tâm lý khi cả team phải fix trong lúc hệ thống đang chảy máu. CI/CD kéo điểm phát hiện lỗi về **càng sớm càng tốt**, nơi chi phí gần bằng 0.

### Shift-left: đẩy chất lượng về phía trái

"Shift-left" nghĩa là dịch các hoạt động kiểm thử về **phía đầu** của dòng thời gian phát triển (bên trái sơ đồ pipeline), thay vì dồn hết vào cuối. Thay vì "code xong rồi mới test", ta để test **chạy tự động mỗi lần có commit**. Máy móc kiểm tra thay con người, liên tục, không mệt mỏi, không bỏ sót vì "chắc chỗ này không sao đâu".

### Quality gate: cổng chất lượng trước deploy

Ý tưởng cốt lõi của CI/CD là biến pipeline thành một **dây chuyền có các cổng kiểm tra**. Code chỉ được đi qua cổng tiếp theo nếu vượt qua cổng hiện tại. Test fail → pipeline đỏ → **không deploy**. Đây là một hợp đồng máy móc, không cảm tính: không ai có thể "thôi lần này cho qua đi" khi deadline gần kề, vì chính cái máy sẽ chặn.

> **⚠️ Lưu ý:** Quality gate chỉ có giá trị khi nó **thực sự chặn**. Nếu team có thói quen "test đỏ nhưng cứ deploy tay cho nhanh", thì toàn bộ hệ thống test trở thành đồ trang trí. Kỷ luật "đỏ là dừng" quan trọng hơn số lượng test.

---

## Kim tự tháp test: vì sao nhiều unit, ít E2E

### Ba tầng test

Không phải test nào cũng như nhau. Ta phân loại theo **phạm vi** mà test bao phủ:

- **Unit test** — kiểm tra một đơn vị nhỏ nhất (một hàm, một class) một cách cô lập. Công cụ: **JUnit** (Java), **pytest** (Python). Chạy trong mili-giây, không cần DB, không cần mạng.
- **Integration test** — kiểm tra vài thành phần *ghép* với nhau: hàm gọi DB thật, service gọi API thật. Công cụ: **pytest** với DB test. Chậm hơn vì có I/O.
- **E2E (End-to-End) test** — giả lập người dùng thật click chuột trên giao diện, đi xuyên toàn bộ hệ thống từ browser → backend → DB. Công cụ: **Selenium**. Chậm nhất, giòn nhất.

> 📷 **Ảnh đề xuất:** kim tự tháp test 3 tầng (unit đáy rộng, integration giữa, E2E đỉnh nhỏ) · từ khoá tìm: "testing pyramid unit integration e2e"

### Vì sao là hình kim tự tháp chứ không phải hình vuông

Kim tự tháp có đáy rộng (nhiều unit test) và đỉnh nhọn (ít E2E test). Đây là tỷ lệ được khuyến nghị vì ba trade-off cốt lõi:

| Tiêu chí | Unit | Integration | E2E |
|---|---|---|---|
| Tốc độ | Mili-giây | Giây | Chục giây → phút |
| Độ giòn (flaky) | Rất thấp | Trung bình | Cao |
| Chi phí bảo trì | Thấp | Trung bình | Cao |
| Độ tin cậy "giống thật" | Thấp | Trung bình | Cao |
| Định vị lỗi khi fail | Chính xác đến hàm | Đến module | Mơ hồ ("đâu đó") |

> **💡 Vì sao nhiều unit test:** Chúng nhanh và **chỉ đúng chỗ**. Khi một unit test đỏ, bạn biết ngay hàm nào sai. Một suite 2000 unit test có thể chạy xong trong 30 giây, nghĩa là dev nhận phản hồi gần như tức thì sau mỗi lần lưu — vòng lặp phản hồi ngắn là thứ giữ cho developer làm việc năng suất.

> **💡 Vì sao ít E2E test:** Một E2E test có giá trị rất cao (nó chứng minh cả hệ thống thực sự hoạt động dưới góc nhìn người dùng), nhưng **cực kỳ đắt**. Nó chậm, dễ gãy khi UI đổi một chút, và khi fail thì bạn phải điều tra: lỗi ở frontend? backend? DB? mạng? Selenium timeout? Vì thế ta chỉ dùng E2E cho những **luồng nghiệp vụ quan trọng nhất** (đăng nhập, thanh toán, đặt hàng), không phải cho mọi ngóc ngách.

### Cái bẫy "kem ốc quế" (ice cream cone)

Nhiều team rơi vào phản mẫu (anti-pattern) gọi là **ice cream cone**: đảo ngược kim tự tháp — rất nhiều E2E, ít unit. Lý do thường là "test qua UI mới giống thật". Kết quả: pipeline chạy 40 phút, đỏ liên tục vì lý do vớ vẩn, và không ai tin vào kết quả test nữa. Đây là con đường nhanh nhất để giết chết văn hoá test của một team.

---

## Vì sao flaky test nguy hiểm hơn không có test

Flaky test là test **lúc pass lúc fail dù code không đổi**. Nghe có vẻ chỉ phiền, nhưng thực ra nó độc hại một cách âm thầm.

Hãy nghĩ về cơ chế tâm lý. Khi một test đôi khi đỏ vì lý do vu vơ (mạng chậm, timing, thứ tự chạy), dev học được một phản xạ nguy hiểm: **"đỏ à? bấm chạy lại đi, chắc lại flaky thôi"**. Một khi phản xạ này hình thành, nó áp dụng cho *mọi* test đỏ — kể cả những lần test đỏ vì **lỗi thật**. Flaky test không chỉ làm phiền; nó **phá huỷ lòng tin** vào toàn bộ hệ thống test. Một suite test mà không ai tin thì tệ hơn không có suite nào, vì nó vừa tốn thời gian chạy vừa cho cảm giác an toàn giả.

> **⚠️ Lưu ý:** Nguyên tắc vàng — **flaky test phải được xử lý như bug ưu tiên cao**, không phải để đó "khi nào rảnh sửa". Hoặc sửa cho ổn định, hoặc cách ly (quarantine) khỏi cổng chính, nhưng không bao giờ để nó âm thầm bào mòn lòng tin của team.

Nguyên nhân flaky phổ biến: chờ cứng bằng `sleep()` thay vì chờ có điều kiện, test phụ thuộc thứ tự chạy, dùng chung dữ liệu, selector UI dựa vào text/vị trí dễ đổi. Ta sẽ thấy cách phòng ở các phần sau.

---

## Thêm bước test vào pipeline Jenkins

Giờ đến phần thực hành. Jenkins dùng **Declarative Pipeline** — một `Jenkinsfile` mô tả pipeline dưới dạng các `stage` tuần tự. Đây là ví dụ đầy đủ, có chú giải từng phần:

```groovy
pipeline {
  agent any

  options {
    timeout(time: 30, unit: 'MINUTES')   // pipeline treo quá 30' thì tự huỷ
    disableConcurrentBuilds()            // không chạy 2 build cùng lúc trên 1 job
  }

  stages {
    stage('Build') {
      steps {
        sh 'mvn -B -DskipTests clean compile'
      }
    }

    stage('Unit Test (JUnit)') {
      steps {
        sh 'mvn -B test'
      }
      post {
        always {
          junit 'target/surefire-reports/*.xml'   // luôn nạp report dù pass/fail
        }
      }
    }

    stage('Unit/Integration (pytest)') {
      steps {
        sh '''
          python -m venv .venv
          . .venv/bin/activate
          pip install -r requirements.txt
          pytest tests/unit tests/integration --junitxml=reports/pytest.xml
        '''
      }
      post {
        always { junit 'reports/pytest.xml' }
      }
    }

    stage('E2E (Selenium)') {
      steps {
        sh '''
          . .venv/bin/activate
          pytest tests/e2e --junitxml=reports/e2e.xml
        '''
      }
      post {
        always {
          junit 'reports/e2e.xml'
          // lưu screenshot chụp lúc test fail làm bằng chứng
          archiveArtifacts artifacts: 'reports/screenshots/*.png',
                           allowEmptyArchive: true
        }
      }
    }
  }

  post {
    success  { echo '✅ Tất cả test pass — sẵn sàng deploy' }
    unstable { echo '⚠️ Có test fail — build UNSTABLE, không deploy' }
    failure  { echo '❌ Pipeline hỏng — notify team' }   // gắn Slack/Email ở đây
    always   { cleanWs() }                               // dọn workspace
  }
}
```

### Vì sao `post { always { junit ... } }`

Đây là chi tiết mà người mới hay làm sai. Mặc định, khi một lệnh `sh 'pytest ...'` trả về mã lỗi khác 0 (có test fail), stage đó **dừng ngay** và nhảy thẳng ra. Nếu bạn đặt lệnh `junit` ở `steps` *sau* lệnh test, nó sẽ **không bao giờ chạy** khi có test fail — và bạn mất luôn báo cáo về đúng cái lúc bạn cần nó nhất.

> **💡 Vì sao dùng `always`:** Khối `post { always { ... } }` được Jenkins đảm bảo chạy **bất kể** stage thành công hay thất bại. Ta để `junit` ở đây để báo cáo test luôn được thu thập — kể cả (đặc biệt là) khi test fail. Không có nó, một build đỏ chỉ hiện "FAILED" trơ trọi mà không cho bạn biết *test nào* fail.

### UNSTABLE vs FAILURE — hai màu đỏ khác nhau

Jenkins phân biệt hai trạng thái "không xanh":

- **FAILURE** (đỏ): pipeline hỏng vì lý do hạ tầng/build — compile lỗi, không pull được image, script sai. Hệ thống không chạy được.
- **UNSTABLE** (vàng): pipeline chạy xong nhưng **có test fail**. Code build được, nhưng không đạt chất lượng.

Bước `junit` tự động đánh dấu build là UNSTABLE khi phát hiện test fail (thay vì FAILURE). Phân biệt này giúp bạn đọc bảng build history mà biết ngay "hôm nay đỏ vì test hay vì môi trường hỏng".

> 📷 **Ảnh đề xuất:** màn hình Stage View của Jenkins với các stage xanh/đỏ và cột thời gian · từ khoá tìm: "jenkins pipeline stage view blue ocean"

---

## Cài & cấu hình môi trường test

Mỗi loại test cần một bộ công cụ. Trong pipeline thật, các công cụ này thường được đóng sẵn trong Docker image của agent để mọi build chạy trên **cùng một môi trường**.

```bash
# --- JUnit: cần JDK + Maven ---
apt-get install -y openjdk-17-jdk maven
mvn -version

# --- pytest: Python + môi trường ảo (venv) ---
python3 -m venv .venv
source .venv/bin/activate
pip install pytest selenium
```

> **💡 Vì sao dùng venv:** `venv` tạo một môi trường Python **cô lập** cho project, không dùng chung thư viện với hệ thống. Nhờ đó phiên bản `selenium==4.x` của project này không xung đột với project khác, và build hôm nay giống hệt build tháng sau. Cô lập môi trường = build tái lập được (reproducible).

Với Selenium, ta cần một trình duyệt thật và WebDriver điều khiển nó. Thay vì cài Chrome lên agent, ta chạy **Selenium bằng Docker**:

```bash
# Selenium standalone Chrome — 1 browser trong 1 container
docker run -d --name selenium -p 4444:4444 --shm-size=2g \
  selenium/standalone-chrome:latest
```

Test Python kết nối tới nó qua Remote WebDriver:

```python
from selenium import webdriver
from selenium.webdriver.chrome.options import Options

opts = Options()
opts.add_argument("--headless=new")   # không cần màn hình
driver = webdriver.Remote(
    command_executor="http://localhost:4444/wd/hub",
    options=opts,
)
```

> **🧠 Mẹo:** Với nhiều E2E test cần chạy song song, dùng **Selenium Grid** (một Hub điều phối nhiều Node browser) để chia tải. `--shm-size=2g` là chi tiết dễ quên: Chrome cần bộ nhớ chia sẻ lớn, thiếu nó browser hay crash giữa chừng và gây flaky.

---

## Selenium + Page Object Model

Viết E2E test kiểu "ngây thơ" là gọi thẳng selector khắp nơi:

```python
# ❌ Cách dễ vỡ: selector rải rác trong mọi test
driver.find_element(By.ID, "username").send_keys("alice")
driver.find_element(By.ID, "password").send_keys("secret")
driver.find_element(By.CSS_SELECTOR, ".btn-primary").click()
```

Khi UI đổi (ví dụ đổi class `.btn-primary` thành `.btn-login`), bạn phải sửa **mọi test** có dùng nút đó. Với 50 test, đó là 50 chỗ sửa và chắc chắn sót.

**Page Object Model (POM)** giải quyết bằng cách gói mỗi trang thành một class, tập trung mọi selector vào một chỗ:

```python
# login_page.py — Page Object cho trang Login
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC

class LoginPage:
    URL = "http://app.test/login"

    # Selector tập trung tại một nơi duy nhất
    USERNAME = (By.CSS_SELECTOR, '[data-testid="login-username"]')
    PASSWORD = (By.CSS_SELECTOR, '[data-testid="login-password"]')
    SUBMIT   = (By.CSS_SELECTOR, '[data-testid="login-submit"]')
    ERROR    = (By.CSS_SELECTOR, '[data-testid="login-error"]')

    def __init__(self, driver):
        self.driver = driver
        self.wait = WebDriverWait(driver, 10)

    def open(self):
        self.driver.get(self.URL)
        return self

    def login(self, username, password):
        self.wait.until(EC.visibility_of_element_located(self.USERNAME)).send_keys(username)
        self.driver.find_element(*self.PASSWORD).send_keys(password)
        self.driver.find_element(*self.SUBMIT).click()
        return self

    def error_message(self):
        return self.wait.until(EC.visibility_of_element_located(self.ERROR)).text
```

Test giờ đọc như tiếng người, không chứa selector nào:

```python
def test_login_success(driver):
    LoginPage(driver).open().login("alice", "correct-password")
    assert "/dashboard" in driver.current_url

def test_login_wrong_password(driver):
    page = LoginPage(driver).open().login("alice", "wrong")
    assert "Sai tên đăng nhập hoặc mật khẩu" in page.error_message()
```

> **💡 Vì sao POM giảm bảo trì:** Khi UI đổi, bạn chỉ sửa **một dòng** trong `LoginPage` — mọi test dùng nó tự động đúng theo. Selector là chi tiết dễ thay đổi nhất của UI; POM nhốt sự thay đổi đó vào một chỗ. Đây chính là nguyên tắc DRY (Don't Repeat Yourself) áp dụng cho test.

### Selector ổn định: dùng `data-testid`

Chú ý các selector ở trên đều là `[data-testid="..."]`, không phải class CSS hay text. Đây là chủ đích:

> **⚠️ Lưu ý:** Selector dựa vào **class CSS** gãy khi designer đổi style; dựa vào **text hiển thị** gãy khi đổi ngôn ngữ hoặc sửa chính tả; dựa vào **vị trí** (`nth-child`) gãy khi thêm một phần tử. Thuộc tính `data-testid` do dev chủ động gắn *riêng cho test* — nó không đổi vì lý do thẩm mỹ hay nội dung. Đây là vũ khí số một để chống flaky trong E2E.

Đề nghị team frontend gắn `data-testid` vào các phần tử quan trọng ngay khi build UI — đó là khoản đầu tư nhỏ đổi lấy E2E test ổn định lâu dài.

---

## Quản lý test data: vì sao test phải độc lập & idempotent

Một trong những nguồn flaky lớn nhất là **dữ liệu test dùng chung**. Hãy hình dung:

- Test A tạo user `alice`, kiểm tra đăng nhập.
- Test B cũng cần `alice`, và nó xoá `alice` sau khi chạy.

Nếu B chạy trước A → A đỏ vì `alice` đã bị xoá. Nếu chạy song song → cả hai giẫm chân nhau. Kết quả: test đỏ *tuỳ theo thứ tự và thời điểm* — flaky kinh điển.

Lời giải là hai nguyên tắc:

- **Độc lập (independent):** mỗi test tự chuẩn bị dữ liệu nó cần, không giả định test khác đã tạo gì.
- **Idempotent:** chạy test 10 lần liên tiếp phải cho cùng kết quả; test tự dọn sạch dấu vết sau khi chạy.

Trong pytest, **fixture** là công cụ để làm việc này gọn gàng:

```python
import pytest

@pytest.fixture
def seeded_user(db):
    # SETUP: tạo dữ liệu tươi cho riêng test này
    user = db.create_user(username="alice", password="correct-password")
    yield user
    # TEARDOWN: dọn sạch — chạy kể cả khi test fail
    db.delete_user(user.id)

def test_login_success(driver, seeded_user):
    LoginPage(driver).open().login(seeded_user.username, "correct-password")
    assert "/dashboard" in driver.current_url
```

> **💡 Vì sao phải độc lập & idempotent:** CI thường chạy test **song song** để tiết kiệm thời gian, và thứ tự chạy có thể ngẫu nhiên. Một test giả định "dữ liệu từ test trước còn đó" sẽ đỏ ngẫu nhiên trong môi trường song song. Test độc lập là điều kiện *bắt buộc* để có thể chạy nhanh mà vẫn đáng tin. Phần `yield` + teardown đảm bảo dữ liệu được dọn ngay cả khi assertion fail giữa chừng.

> **🧠 Mẹo:** Với integration test cần nhiều dữ liệu, dùng **seed script** đưa DB về một trạng thái gốc đã biết trước mỗi lần chạy, và **transaction rollback** sau mỗi test — mọi thay đổi bị huỷ tự động, DB luôn sạch mà không cần viết code xoá thủ công.

---

## Môi trường test tách biệt bằng Docker/K8s (ephemeral)

Câu hỏi hay gặp: "chạy test trên đâu?". Câu trả lời tệ nhất là "trên một server test dùng chung, tồn tại vĩnh viễn". Vì sao tệ? Server dùng chung tích tụ rác qua thời gian: dữ liệu cũ, config bị chỉnh tay, cache lạ. Dần dần nó trở thành **"snowflake"** — một môi trường độc nhất không ai tái tạo được, và test bắt đầu "chỉ đỏ trên CI, máy em chạy vẫn xanh".

Lời giải là **môi trường phù du (ephemeral)**: mỗi lần chạy pipeline, spin-up một bộ service + DB **hoàn toàn mới** bằng Docker Compose (hoặc một namespace K8s tạm), chạy test, rồi **xoá sạch**.

```groovy
stage('E2E (Selenium)') {
  steps {
    sh 'docker compose -f docker-compose.test.yml up -d'   // dựng app + db + selenium
    sh '''
      . .venv/bin/activate
      pytest tests/e2e --junitxml=reports/e2e.xml
    '''
  }
  post {
    always {
      sh 'docker compose -f docker-compose.test.yml down -v'  // teardown, xoá cả volume
    }
  }
}
```

> **💡 Vì sao ephemeral:** Môi trường tạo mới mỗi lần thì **không thể tích tụ rác**. Build hôm nay chạy trên môi trường giống hệt build tháng sau — đây là nền tảng của tính tái lập. Và vì `down -v` nằm trong `post { always }`, môi trường được dọn kể cả khi test fail, tránh việc container "mồ côi" ăn hết tài nguyên agent theo thời gian.

---

## Xử lý khi test fail

Test fail không phải điều xấu — đó là lúc test làm đúng việc của nó. Điều quan trọng là **fail một cách hữu ích**: cung cấp đủ bằng chứng để chẩn đoán nhanh (đúng tinh thần troubleshooting ở Bài 4).

### Đọc báo cáo JUnit

Định dạng JUnit XML là ngôn ngữ chung mà cả JUnit, pytest và Selenium đều xuất ra. Jenkins đọc nó và hiển thị bảng "Test Result" đẹp mắt: bao nhiêu pass/fail, test nào chậm nhất, stack trace của mỗi lỗi, và **xu hướng** theo thời gian (test này bắt đầu đỏ từ build nào).

### Chụp screenshot khi Selenium fail

Với E2E, dòng chữ "element not found" gần như vô dụng. Cái bạn cần là **nhìn thấy màn hình lúc lỗi**. Dùng hook của pytest để tự chụp:

```python
import pytest

@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item, call):
    outcome = yield
    report = outcome.get_result()
    if report.when == "call" and report.failed:
        driver = item.funcargs.get("driver")
        if driver:
            driver.save_screenshot(f"reports/screenshots/{item.name}.png")
```

Kết hợp với `archiveArtifacts` trong Jenkinsfile (đã có ở trên), mỗi lần E2E đỏ bạn có ngay ảnh chụp màn hình để xem "app đang hiện gì lúc test ngã".

> **💡 Vì sao chụp screenshot:** E2E fail vì hàng chục lý do — app thật lỗi, dữ liệu chưa sẵn sàng, một popup che nút bấm, layout vỡ. Text log không phân biệt được. Một tấm ảnh nói thay nghìn dòng log và thường cho bạn câu trả lời trong 2 giây.

### Thông báo cho team (Slack/Email)

Pipeline đỏ mà không ai biết thì vô nghĩa. Gắn thông báo vào `post`:

```groovy
post {
  failure {
    slackSend channel: '#ci-alerts',
              color: 'danger',
              message: "❌ ${env.JOB_NAME} #${env.BUILD_NUMBER} FAILED — <${env.BUILD_URL}|xem log>"
  }
  unstable {
    slackSend channel: '#ci-alerts',
              color: 'warning',
              message: "⚠️ ${env.JOB_NAME} #${env.BUILD_NUMBER} có test fail"
  }
}
```

> **🧠 Mẹo:** Đừng spam. Thông báo mọi build (kể cả xanh) khiến team bịt tai lại — đúng kiểu "alert fatigue" của Session 4. Chỉ báo khi **chuyển trạng thái** (xanh → đỏ, đỏ → xanh lại), và luôn kèm link tới log. Thông báo hữu ích là thông báo giúp người ta hành động ngay.

### Retry test flaky — con dao hai lưỡi

Jenkins có `retry(2)` để chạy lại một stage khi fail. Với E2E, retry giúp lọc bớt các lỗi thoáng qua thật (mạng chớp tắt):

```groovy
stage('E2E (Selenium)') {
  steps {
    retry(2) {
      sh 'pytest tests/e2e --junitxml=reports/e2e.xml'
    }
  }
}
```

> **⚠️ Lưu ý:** Retry là **thuốc giảm đau, không phải thuốc chữa**. Nó che giấu flaky chứ không sửa. Dùng retry để hệ thống bớt nhiễu tạm thời, nhưng vẫn phải **ghi lại test nào cần retry** và truy nguyên nhân gốc. Một test cần retry đều đặn là một test đang nói với bạn rằng nó có bug — đừng bịt miệng nó rồi quên đi.

---

## Dùng AI để sinh test case Selenium

Viết E2E test tốn thời gian và nhàm chán — đúng loại việc AI hỗ trợ tốt. Nhưng chất lượng đầu ra phụ thuộc chất lượng prompt. Prompt tốt phải nêu rõ: **ngữ cảnh** (app gì, trang nào), **ràng buộc kỹ thuật** (framework, pattern), và **các case cần bao phủ**.

> **Prompt mẫu:**
>
> "Bạn là kỹ sư QA. Hãy viết bộ test Selenium bằng **Python + pytest** cho **trang Login của một ứng dụng React**. Yêu cầu:
> 1. Dùng **Page Object Model** — tách class `LoginPage` riêng khỏi file test.
> 2. Selector dùng thuộc tính **`data-testid`** (ví dụ `login-username`, `login-password`, `login-submit`, `login-error`), KHÔNG dùng class CSS hay text.
> 3. Dùng **explicit wait** (`WebDriverWait`), tuyệt đối không dùng `time.sleep()`.
> 4. Bao phủ 3 case: (a) đăng nhập **thành công** → chuyển sang `/dashboard`; (b) **sai mật khẩu** → hiện thông báo lỗi; (c) **để trống** username hoặc password → nút submit disabled hoặc hiện lỗi validation.
> 5. Kết nối tới **Remote WebDriver** ở `http://localhost:4444/wd/hub`, chế độ headless.
> 6. Dùng **fixture** pytest để khởi tạo/đóng driver và tự chụp screenshot khi test fail.
>
> Giải thích ngắn tại sao mỗi lựa chọn giúp giảm flaky."

> **🧠 Mẹo:** Khi AI trả code, đừng dán thẳng vào pipeline. Ba việc phải làm: (1) **đọc hiểu từng dòng** — bạn sẽ là người bảo trì nó; (2) **kiểm tra selector có thật khớp** với `data-testid` trong app của bạn không (AI đoán tên, không thấy DOM thật); (3) **chạy thử vài lần** để chắc nó không flaky. AI tăng tốc bản nháp, nhưng trách nhiệm chất lượng vẫn là của bạn.

> **⚠️ Lưu ý:** AI không biết ứng dụng thật của bạn — nó sinh test dựa trên *giả định* về cấu trúc trang. Test do AI viết mà pass ngay lần đầu đôi khi là dấu hiệu nó đang test một cái app tưởng tượng chứ không phải app của bạn. Luôn xác minh test *thực sự chạy* qua giao diện thật.

---

## Tóm tắt

- **Test trong CI/CD = phòng bệnh.** Chi phí sửa lỗi tăng ~100x từ IDE ra production; shift-left kéo điểm phát hiện lỗi về sớm nhất, nơi rẻ nhất. Quality gate chỉ có giá trị khi nó **thực sự chặn** deploy.
- **Kim tự tháp test:** nhiều unit (nhanh, chính xác, rẻ) → ít E2E (giống thật nhưng chậm, giòn, đắt). Tránh phản mẫu "ice cream cone".
- **Flaky test nguy hiểm hơn không có test** vì nó phá huỷ lòng tin vào toàn bộ suite. Xử lý flaky như bug ưu tiên cao.
- **Jenkinsfile:** đặt `junit` trong `post { always { ... } }` để báo cáo luôn được thu thập kể cả khi fail; phân biệt UNSTABLE (test fail) với FAILURE (build hỏng).
- **POM + `data-testid`** là bộ đôi chống flaky cho E2E: gom selector về một chỗ, dùng thuộc tính không đổi vì lý do thẩm mỹ.
- **Test data phải độc lập & idempotent**; dùng fixture setup/teardown; chạy trên **môi trường ephemeral** (Docker/K8s) tạo mới rồi xoá sạch mỗi lần.
- **Fail cho hữu ích:** đọc JUnit report, chụp screenshot Selenium, thông báo Slack/Email khi chuyển trạng thái, dùng retry một cách có ý thức.
- **AI** tăng tốc viết test nhưng bạn phải xác minh selector thật và chạy thử — trách nhiệm chất lượng vẫn là của bạn.

Bắt tay vào thực hành để thấy pipeline chạy đủ 3 tầng test và xử lý một ca fail: [Lab 5](/bai-giai/lab-05-jenkins).

## Câu hỏi tự kiểm tra

1. Vì sao chi phí sửa một lỗi lại tăng mạnh khi nó được phát hiện càng muộn? Cho một ví dụ thực tế.
2. Giải thích trade-off giữa unit test và E2E test theo ba tiêu chí: tốc độ, độ giòn, chi phí bảo trì. Từ đó suy ra vì sao kim tự tháp có đáy rộng đỉnh nhọn.
3. Vì sao một flaky test lại được coi là nguy hiểm hơn việc không có test đó? Cơ chế tâm lý nào khiến nó độc hại?
4. Trong Jenkinsfile, tại sao lệnh `junit` phải nằm trong `post { always { ... } }` chứ không phải trong `steps`? Điều gì xảy ra nếu đặt sai?
5. Phân biệt hai trạng thái UNSTABLE và FAILURE của một build Jenkins. Khi nào build chuyển sang mỗi trạng thái?
6. POM giúp giảm chi phí bảo trì E2E test bằng cách nào? Vì sao nên dùng `data-testid` thay cho class CSS hay text để làm selector?
7. "Test phải độc lập và idempotent" nghĩa là gì, và vì sao điều này bắt buộc khi CI chạy test song song?
8. Vì sao nên chạy test trên môi trường ephemeral thay vì một server test dùng chung tồn tại lâu dài?
9. Khi một E2E test fail, những artifact nào giúp bạn chẩn đoán nhanh, và vì sao?
10. Retry test flaky giải quyết được vấn đề gì và **không** giải quyết được vấn đề gì?
