---
title: "Lab 5 — Selenium, JUnit & pytest trong Jenkins"
lab: "5"
session: 5
description: "Lời giải chi tiết: repo mẫu 3 loại test và Jenkinsfile tích hợp, kèm xử lý khi test fail."
order: 4
---

## Mục tiêu của lời giải

Sau khi hoàn thành lab này, bạn sẽ có một repo mẫu chạy được ba loại test và một `Jenkinsfile` tích hợp trọn vẹn:

- **JUnit** — unit test cho code Java (ví dụ `Calculator`).
- **pytest** — unit test cho code Python.
- **Selenium (POM)** — E2E test cho trang Login, chạy trên trình duyệt thật trong Docker.

Pipeline Jenkins sẽ chạy tuần tự `Build → Unit → Py → E2E`, thu thập report JUnit, lưu screenshot khi lỗi, và **gửi thông báo** khi có test fail. Cuối cùng ta cố tình làm gãy 1 test để trải nghiệm đủ vòng đời: fail → nhận thông báo → sửa → chạy lại pass.

> **💡 Vì sao lại là 3 loại test?**
> Đây chính là "kim tự tháp test" trong thực tế. Unit test (JUnit/pytest) nhanh, nhiều, chạy trước để bắt lỗi logic sớm (shift-left). E2E test (Selenium) chậm, ít, chạy sau để kiểm tra hành vi thật trên UI. Xếp theo thứ tự này giúp pipeline **fail nhanh** ở tầng rẻ tiền, tiết kiệm thời gian và tài nguyên.

> 📷 **Ảnh đề xuất:** Sơ đồ kim tự tháp test (Unit ở đáy — rộng, Integration ở giữa, E2E ở đỉnh — hẹp), mũi tên "chạy trước → chạy sau" và "rẻ/nhanh → đắt/chậm".

---

## 1. Cấu trúc repo mẫu

Ta gom cả ba loại test vào **một repo** để Jenkins chỉ cần checkout một lần. Cấu trúc như sau:

```text
demo-ci-tests/
├── java/                       # Module Java + JUnit (build bằng Maven)
│   ├── pom.xml
│   └── src/
│       ├── main/java/com/example/Calculator.java
│       └── test/java/com/example/CalculatorTest.java
│
├── python/                     # Unit test Python (pytest)
│   ├── requirements.txt
│   ├── string_utils.py
│   └── test_string_utils.py
│
├── tests/
│   └── e2e/                    # E2E Selenium (Page Object Model)
│       ├── requirements.txt
│       ├── conftest.py
│       ├── pages/
│       │   └── login_page.py
│       └── test_login.py
│
├── reports/                    # Nơi ghi *.xml + screenshot (Jenkins đọc)
│   └── .gitkeep
│
└── Jenkinsfile                 # Pipeline Declarative
```

> **💡 Vì sao tách `python/` và `tests/e2e/` riêng?**
> Unit test Python chạy được ở bất kỳ đâu, không cần trình duyệt. E2E cần Selenium + Chrome. Tách thư mục giúp mỗi stage trong Jenkins chỉ cài đúng dependency nó cần, và bạn có thể chạy unit test rất nhanh mà không phải khởi động Selenium.

> **🧠 Mẹo:** Thư mục `reports/` nên được commit kèm một file `.gitkeep` rỗng để Git giữ lại thư mục. Nếu không, khi Jenkins ghi report vào thư mục chưa tồn tại có thể lỗi. Cách chắc chắn hơn là tạo thư mục ngay trong pipeline (`mkdir -p reports`) — ta sẽ làm ở phần Jenkinsfile.

---

## 2. Test JUnit đơn giản — `Calculator`

### 2.1. Code cần test

Tạo file `java/src/main/java/com/example/Calculator.java`:

```java
package com.example;

public class Calculator {

    public int add(int a, int b) {
        return a + b;
    }

    public int subtract(int a, int b) {
        return a - b;
    }

    public int divide(int a, int b) {
        if (b == 0) {
            throw new IllegalArgumentException("Không thể chia cho 0");
        }
        return a / b;
    }
}
```

### 2.2. Test case

Tạo file `java/src/test/java/com/example/CalculatorTest.java` (dùng JUnit 5 - Jupiter):

```java
package com.example;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class CalculatorTest {

    private final Calculator calc = new Calculator();

    @Test
    void add_haiSoDuong_traVeTong() {
        assertEquals(5, calc.add(2, 3));
    }

    @Test
    void subtract_traVeHieu() {
        assertEquals(1, calc.subtract(4, 3));
    }

    @Test
    void divide_chiaChoKhong_nemException() {
        // Kỳ vọng ném IllegalArgumentException khi chia cho 0
        assertThrows(IllegalArgumentException.class, () -> calc.divide(10, 0));
    }
}
```

### 2.3. `pom.xml` với `maven-surefire`

Tạo file `java/pom.xml`. Đây là phần **quan trọng nhất** vì `maven-surefire-plugin` là thứ sinh ra file XML report cho Jenkins đọc:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0
                             http://maven.apache.org/xsd/maven-4.0.0.xsd">
    <modelVersion>4.0.0</modelVersion>

    <groupId>com.example</groupId>
    <artifactId>calculator</artifactId>
    <version>1.0.0</version>
    <packaging>jar</packaging>

    <properties>
        <maven.compiler.source>17</maven.compiler.source>
        <maven.compiler.target>17</maven.compiler.target>
        <project.build.sourceEncoding>UTF-8</project.build.sourceEncoding>
        <junit.version>5.10.2</junit.version>
    </properties>

    <dependencies>
        <dependency>
            <groupId>org.junit.jupiter</groupId>
            <artifactId>junit-jupiter</artifactId>
            <version>${junit.version}</version>
            <scope>test</scope>
        </dependency>
    </dependencies>

    <build>
        <plugins>
            <plugin>
                <groupId>org.apache.maven.plugins</groupId>
                <artifactId>maven-surefire-plugin</artifactId>
                <version>3.2.5</version>
                <configuration>
                    <!-- Không dừng cả pipeline ngay khi có 1 test fail;
                         để Jenkins vẫn thu thập được report rồi mới đánh giá -->
                    <testFailureIgnore>false</testFailureIgnore>
                    <!-- Nơi surefire ghi report XML (mặc định đã là target/surefire-reports) -->
                    <reportsDirectory>${project.build.directory}/surefire-reports</reportsDirectory>
                </configuration>
            </plugin>
        </plugins>
    </build>
</project>
```

> **💡 Vì sao cần `maven-surefire-plugin`?**
> Khi bạn chạy `mvn test`, Surefire là plugin thực thi test và ghi kết quả ra **`target/surefire-reports/*.xml`** theo định dạng JUnit XML. Jenkins **không đọc console log** để biết pass/fail — nó đọc chính các file XML này. Không có report XML thì bước `junit '...'` trong Jenkins sẽ báo "không tìm thấy report".

Chạy thử local:

```bash
cd java
mvn -B test
# Kết quả: target/surefire-reports/TEST-com.example.CalculatorTest.xml
```

> **⚠️ Lưu ý:** `-B` (batch mode) tắt màu và progress bar — bắt buộc dùng trong CI để log sạch, không bị ký tự điều khiển ANSI làm rối.

---

## 3. Test pytest đơn giản

### 3.1. Code cần test

Tạo `python/string_utils.py`:

```python
def slugify(text: str) -> str:
    """Chuyển chuỗi thành slug: chữ thường, thay khoảng trắng bằng dấu gạch."""
    return text.strip().lower().replace(" ", "-")


def is_palindrome(text: str) -> bool:
    cleaned = text.replace(" ", "").lower()
    return cleaned == cleaned[::-1]
```

### 3.2. Test case

Tạo `python/test_string_utils.py`:

```python
from string_utils import slugify, is_palindrome


def test_slugify_thay_khoang_trang():
    assert slugify("Hello World") == "hello-world"


def test_slugify_cat_khoang_trang_thua():
    assert slugify("  Xin Chao  ") == "xin-chao"


def test_is_palindrome_dung():
    assert is_palindrome("Anna") is True


def test_is_palindrome_sai():
    assert is_palindrome("Claude") is False
```

### 3.3. `requirements.txt` và cấu hình `--junitxml`

Tạo `python/requirements.txt`:

```text
pytest==8.2.0
```

Chạy pytest và **xuất report JUnit XML** bằng cờ `--junitxml`:

```bash
cd python
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt
pytest --junitxml=../reports/pytest.xml
```

> **💡 Vì sao dùng `--junitxml`?**
> pytest mặc định chỉ in kết quả ra màn hình. Cờ `--junitxml=<path>` yêu cầu nó ghi thêm một file XML **cùng định dạng JUnit** — đúng thứ Jenkins hiểu. Nhờ đó unit test Java và Python đều hiển thị thống nhất trong tab "Test Result" của Jenkins.

> **🧠 Mẹo:** Bạn có thể "khóa cứng" cấu hình trong `python/pytest.ini` để khỏi gõ cờ mỗi lần:
> ```ini
> [pytest]
> addopts = --junitxml=../reports/pytest.xml -v
> ```

---

## 4. Test Selenium trang Login (Page Object Model)

Phần này là trọng tâm E2E. Ta viết theo **Page Object Model (POM)**: mỗi trang web là một class Python, giấu chi tiết selector và thao tác vào bên trong, để test case đọc như tiếng người.

> **💡 Vì sao dùng Page Object Model?**
> Nếu rải `driver.find_element(...)` khắp file test, chỉ cần UI đổi 1 selector là bạn phải sửa hàng chục chỗ. Với POM, selector chỉ nằm ở **một nơi** (class Page). Đổi UI → sửa 1 file. Test case chỉ gọi các hành động nghiệp vụ như `login_page.login(user, pass)` — dễ đọc, dễ bảo trì.

### 4.1. Chọn selector ổn định — `data-testid`

Giả sử trang Login (React) render HTML như sau. Điểm mấu chốt: các phần tử có thuộc tính **`data-testid`** riêng cho việc test.

```html
<form data-testid="login-form">
  <input data-testid="username-input" name="username" />
  <input data-testid="password-input" name="password" type="password" />
  <button data-testid="login-submit" type="submit">Đăng nhập</button>
  <div data-testid="error-message" class="error"></div>
  <div data-testid="welcome-banner"></div>
</form>
```

> **💡 Vì sao ưu tiên `data-testid` thay vì class hay XPath dài?**
> Class CSS và cấu trúc DOM thay đổi liên tục khi dev chỉnh giao diện — test sẽ gãy oan. `data-testid` là "móc" dành riêng cho test, không dùng cho styling, nên gần như không bao giờ đổi ngoài ý muốn. Đây là selector **ổn định nhất**. (Nhờ team frontend thêm `data-testid` là một khoản đầu tư đáng giá.)

### 4.2. File Page Object — `pages/login_page.py`

```python
from selenium.webdriver.common.by import By
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC


class LoginPage:
    """Page Object cho trang Login — giấu toàn bộ selector & thao tác."""

    # --- Selector tập trung một chỗ (dùng data-testid cho ổn định) ---
    USERNAME = (By.CSS_SELECTOR, '[data-testid="username-input"]')
    PASSWORD = (By.CSS_SELECTOR, '[data-testid="password-input"]')
    SUBMIT = (By.CSS_SELECTOR, '[data-testid="login-submit"]')
    ERROR = (By.CSS_SELECTOR, '[data-testid="error-message"]')
    WELCOME = (By.CSS_SELECTOR, '[data-testid="welcome-banner"]')

    def __init__(self, driver, base_url, timeout=10):
        self.driver = driver
        self.base_url = base_url
        self.wait = WebDriverWait(driver, timeout)

    def open(self):
        self.driver.get(f"{self.base_url}/login")
        # Chờ form xuất hiện rồi mới thao tác (tránh race condition)
        self.wait.until(EC.presence_of_element_located(self.USERNAME))
        return self

    def enter_username(self, value):
        el = self.wait.until(EC.visibility_of_element_located(self.USERNAME))
        el.clear()
        el.send_keys(value)
        return self

    def enter_password(self, value):
        el = self.wait.until(EC.visibility_of_element_located(self.PASSWORD))
        el.clear()
        el.send_keys(value)
        return self

    def click_submit(self):
        self.wait.until(EC.element_to_be_clickable(self.SUBMIT)).click()
        return self

    def login(self, username, password):
        """Hành động nghiệp vụ đầy đủ: nhập user + pass + bấm đăng nhập."""
        self.enter_username(username)
        self.enter_password(password)
        self.click_submit()
        return self

    # --- Các phương thức đọc trạng thái (dùng để assert) ---

    def get_error_text(self):
        el = self.wait.until(EC.visibility_of_element_located(self.ERROR))
        return el.text.strip()

    def is_logged_in(self):
        try:
            self.wait.until(EC.visibility_of_element_located(self.WELCOME))
            return True
        except Exception:
            return False

    def is_submit_enabled(self):
        return self.driver.find_element(*self.SUBMIT).is_enabled()
```

> **🧠 Mẹo:** Các phương thức trả về `self` (như `enter_username`, `click_submit`) cho phép viết kiểu "chuỗi" — `page.enter_username("a").enter_password("b").click_submit()` — đọc rất tự nhiên.

### 4.3. `conftest.py` — kết nối tới Selenium standalone qua Remote

Ta không cài Chrome trực tiếp trên máy chạy test mà **kết nối tới container Selenium** qua giao thức Remote WebDriver.

```python
import os
import pytest
from selenium import webdriver
from selenium.webdriver.chrome.options import Options


@pytest.fixture
def driver():
    options = Options()
    options.add_argument("--headless=new")
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-dev-shm-usage")
    options.add_argument("--window-size=1280,800")

    # URL của Selenium standalone; lấy từ biến môi trường để dễ đổi trong CI
    grid_url = os.getenv("SELENIUM_REMOTE_URL", "http://localhost:4444/wd/hub")

    drv = webdriver.Remote(command_executor=grid_url, options=options)
    drv.implicitly_wait(0)   # Tắt implicit wait, chỉ dùng explicit wait cho rõ ràng
    yield drv
    drv.quit()               # Luôn đóng session dù test pass hay fail


@pytest.fixture
def base_url():
    # URL ứng dụng cần test, cũng lấy từ env để linh hoạt
    return os.getenv("APP_BASE_URL", "http://localhost:3000")
```

> **💡 Vì sao dùng `webdriver.Remote` thay vì `webdriver.Chrome`?**
> `webdriver.Chrome()` yêu cầu Chrome + chromedriver cài sẵn đúng phiên bản trên chính máy chạy test — rất khổ khi lên CI. `webdriver.Remote()` chỉ gửi lệnh qua HTTP tới một container Selenium đã có sẵn Chrome + driver khớp nhau. Máy Jenkins agent **không cần cài trình duyệt gì cả**. Đây là cách tiêu chuẩn để chạy Selenium trong CI.

> **⚠️ Lưu ý về địa chỉ:** Nếu Jenkins agent và Selenium chạy chung mạng Docker, `localhost` trong container Jenkins **không** trỏ tới container Selenium. Khi đó phải dùng tên service/host của container Selenium (ví dụ `http://selenium:4444/wd/hub`) qua biến `SELENIUM_REMOTE_URL`. Xem thêm mục "Lỗi thường gặp".

### 4.4. `test_login.py` — 3 case

```python
import os
import pytest
from pages.login_page import LoginPage

# Tài khoản demo — trong thực tế nên lấy từ biến môi trường / secret
VALID_USER = os.getenv("TEST_USER", "admin")
VALID_PASS = os.getenv("TEST_PASS", "secret123")


def _screenshot(driver, name):
    """Chụp màn hình vào reports/ để Jenkins archive khi cần điều tra."""
    os.makedirs("reports", exist_ok=True)
    path = os.path.join("reports", f"{name}.png")
    driver.save_screenshot(path)
    return path


def test_dang_nhap_dung(driver, base_url):
    """Case 1: user + pass đúng → vào được (thấy welcome banner)."""
    page = LoginPage(driver, base_url).open()
    page.login(VALID_USER, VALID_PASS)
    try:
        assert page.is_logged_in(), "Đăng nhập đúng nhưng không thấy welcome banner"
    except AssertionError:
        _screenshot(driver, "login_success_FAILED")
        raise


def test_sai_mat_khau(driver, base_url):
    """Case 2: pass sai → hiện thông báo lỗi, KHÔNG đăng nhập được."""
    page = LoginPage(driver, base_url).open()
    page.login(VALID_USER, "wrong-password")
    try:
        error = page.get_error_text()
        assert error != "", "Sai mật khẩu nhưng không hiện thông báo lỗi"
        assert not page.is_logged_in(), "Sai mật khẩu mà vẫn vào được (!)"
    except AssertionError:
        _screenshot(driver, "wrong_password_FAILED")
        raise


def test_de_trong_truong(driver, base_url):
    """Case 3: để trống → nút submit bị vô hiệu hoặc hiện lỗi validate."""
    page = LoginPage(driver, base_url).open()
    # Không nhập gì, thử bấm submit
    if page.is_submit_enabled():
        page.click_submit()
        error = page.get_error_text()
        assert error != "", "Để trống mà không có thông báo validate"
    else:
        # Nút bị disable khi form trống — cũng là hành vi đúng
        assert not page.is_submit_enabled()
    assert not page.is_logged_in()
```

Tạo `tests/e2e/requirements.txt`:

```text
selenium==4.21.0
pytest==8.2.0
```

Chạy thử local (sau khi đã bật container Selenium ở mục 5):

```bash
cd tests/e2e
pip install -r requirements.txt
export APP_BASE_URL="http://host.docker.internal:3000"   # ứng dụng của bạn
export SELENIUM_REMOTE_URL="http://localhost:4444/wd/hub"
pytest --junitxml=../../reports/e2e.xml -v
```

> **💡 Vì sao mỗi test có `try/except` chụp screenshot?**
> E2E test fail thường khó đoán nguyên nhân từ log chữ. Một tấm ảnh chụp đúng khoảnh khắc lỗi (nút ở đâu, có popup gì, text lỗi ra sao) tiết kiệm rất nhiều thời gian điều tra. Ta chỉ chụp khi `AssertionError` để không tạo rác khi pass.

---

## 5. Chạy Selenium bằng Docker

Cách nhanh nhất để có Chrome + driver khớp nhau là dùng image chính thức:

```bash
docker run -d --name selenium-chrome -p 4444:4444 -p 7900:7900 \
  --shm-size=2g selenium/standalone-chrome
```

Giải thích các cổng và tuỳ chọn:

| Tham số | Ý nghĩa |
|---|---|
| `-p 4444:4444` | Cổng WebDriver — nơi test gửi lệnh tới (`/wd/hub`). |
| `-p 7900:7900` | Giao diện **noVNC** để xem trực tiếp trình duyệt đang chạy (mật khẩu mặc định `secret`). Rất hữu ích khi debug. |
| `--shm-size=2g` | Tăng bộ nhớ chia sẻ; Chrome hay crash với `/dev/shm` mặc định 64MB. |

Kiểm tra Selenium đã sẵn sàng:

```bash
curl http://localhost:4444/status
# Kỳ vọng thấy "ready": true
```

> **🧠 Mẹo:** Mở trình duyệt vào `http://localhost:7900` (nhập mật khẩu `secret`) để **xem trực tiếp** Chrome trong container thao tác. Cực kỳ hữu ích khi test fail mà không hiểu vì sao — bạn thấy tận mắt trang web đang ở trạng thái nào.

> **⚠️ Lưu ý:** Nếu quên `--shm-size=2g`, bạn có thể gặp lỗi ngẫu nhiên kiểu `session deleted because of page crash` hoặc `unknown error: session deleted`. Đây là lỗi thiếu bộ nhớ chia sẻ chứ không phải lỗi test của bạn.

---

## 6. `Jenkinsfile` Declarative đầy đủ

Đặt file `Jenkinsfile` ở gốc repo:

```groovy
pipeline {
    agent any

    // Biến môi trường dùng chung cho các stage
    environment {
        // Địa chỉ Selenium: đổi theo môi trường Jenkins của bạn
        SELENIUM_REMOTE_URL = 'http://selenium:4444/wd/hub'
        APP_BASE_URL        = 'http://app-under-test:3000'
    }

    options {
        timestamps()                       // in timestamp cho mỗi dòng log
        timeout(time: 30, unit: 'MINUTES') // tránh treo pipeline vô hạn
    }

    stages {

        stage('Checkout & Prepare') {
            steps {
                checkout scm
                sh 'mkdir -p reports'      // đảm bảo thư mục report tồn tại
            }
        }

        stage('Build') {
            steps {
                dir('java') {
                    sh 'mvn -B clean compile'
                }
            }
        }

        stage('Unit Test (JUnit)') {
            steps {
                dir('java') {
                    sh 'mvn -B test'
                }
            }
            post {
                always {
                    // Thu thập report JUnit của Java
                    junit 'java/target/surefire-reports/*.xml'
                }
            }
        }

        stage('Py Test (pytest)') {
            steps {
                dir('python') {
                    sh '''
                        python3 -m venv .venv
                        . .venv/bin/activate
                        pip install -q -r requirements.txt
                        pytest --junitxml=../reports/pytest.xml -v
                    '''
                }
            }
            post {
                always {
                    junit 'reports/pytest.xml'
                }
            }
        }

        stage('E2E (Selenium)') {
            steps {
                dir('tests/e2e') {
                    sh '''
                        python3 -m venv .venv
                        . .venv/bin/activate
                        pip install -q -r requirements.txt
                        pytest --junitxml=../../reports/e2e.xml -v
                    '''
                }
            }
            post {
                always {
                    junit 'reports/e2e.xml'
                    // Lưu mọi screenshot sinh ra (nếu có) làm bằng chứng
                    archiveArtifacts artifacts: 'reports/*.png',
                                     allowEmptyArchive: true,
                                     fingerprint: true
                }
            }
        }
    }

    post {
        always {
            echo "Kết quả build: ${currentBuild.currentResult}"
        }
        failure {
            // Gửi thông báo khi pipeline FAIL — ví dụ Email
            emailext(
                subject: "❌ FAIL: ${env.JOB_NAME} #${env.BUILD_NUMBER}",
                body: """Pipeline có test fail.
Job: ${env.JOB_NAME}
Build: #${env.BUILD_NUMBER}
Xem chi tiết: ${env.BUILD_URL}
Test Result: ${env.BUILD_URL}testReport/""",
                to: 'team-dev@example.com',
                attachLog: true
            )
            // Nếu dùng Slack (cần plugin Slack Notification):
            // slackSend channel: '#ci-alerts',
            //           color: 'danger',
            //           message: "❌ FAIL: ${env.JOB_NAME} #${env.BUILD_NUMBER} (<${env.BUILD_URL}|log>)"
        }
        success {
            echo '✅ Tất cả test pass.'
            // slackSend channel: '#ci-alerts', color: 'good',
            //           message: "✅ PASS: ${env.JOB_NAME} #${env.BUILD_NUMBER}"
        }
    }
}
```

Giải thích các điểm mấu chốt:

| Thành phần | Vai trò |
|---|---|
| `post { always { junit '...' } }` | Thu thập report **dù stage pass hay fail** — nếu chỉ chạy khi success thì test fail sẽ không có report để xem. |
| `archiveArtifacts` | Đính kèm screenshot vào build để tải về điều tra. `allowEmptyArchive: true` để không lỗi khi không có ảnh nào. |
| `post { failure { ... } }` | Chỉ chạy khi build FAILURE — nơi gửi Email/Slack. |
| `environment { }` | Truyền `SELENIUM_REMOTE_URL`, `APP_BASE_URL` xuống cho test đọc qua `os.getenv`. |

> **💡 Vì sao `junit` nằm trong `post { always }` chứ không phải `steps`?**
> Khi `pytest`/`mvn` phát hiện test fail, chúng trả về exit code khác 0. Trong Jenkins, exit code khác 0 làm **stage dừng ngay** — nếu lệnh `junit` nằm sau đó trong `steps` thì nó sẽ không bao giờ chạy, và bạn mất report của chính lần fail đó. Đặt trong `post { always }` đảm bảo report luôn được thu thập.

> **⚠️ Lưu ý về `sh` vs `bat`:** Jenkinsfile trên dùng `sh` (agent Linux). Nếu Jenkins agent của bạn là **Windows**, đổi `sh '...'` thành `bat '...'` và sửa cú pháp activate venv thành `.venv\\Scripts\\activate`.

---

## 7. Xem Test Result trên Jenkins & cấu hình thông báo

### 7.1. Tạo job Pipeline

1. Jenkins → **New Item** → đặt tên → chọn **Pipeline** → OK.
2. Mục **Pipeline** → **Definition: Pipeline script from SCM** → chọn Git → điền URL repo → **Script Path**: `Jenkinsfile`.
3. **Save** → **Build Now**.

> 📷 **Ảnh đề xuất:** Màn hình cấu hình job Pipeline, khoanh vùng "Pipeline script from SCM" và ô "Script Path: Jenkinsfile".

### 7.2. Xem báo cáo test

Sau khi build xong:

- Trang build → **Test Result**: bảng tổng hợp số test pass/fail/skip, nhóm theo class.
- Click vào một test fail để xem **stack trace / assertion message**.
- **Test Result Trend**: biểu đồ xu hướng qua các lần build (cần chạy vài lần để có đường xu hướng).
- **Status → Artifacts**: tải screenshot `.png` đã archive.

> 📷 **Ảnh đề xuất:** Trang "Test Result" của Jenkins với 1 test màu đỏ (fail) và stack trace bên dưới; sidebar hiển thị "Build Artifacts" chứa file `.png`.

### 7.3. Cấu hình thông báo Email

1. **Manage Jenkins → System** → mục **Extended E-mail Notification**: điền SMTP server, port, credentials.
2. Bấm **Test configuration by sending test e-mail** để kiểm tra.
3. `emailext` trong Jenkinsfile (như mục 6) sẽ tự gửi khi `failure`.

### 7.4. Cấu hình thông báo Slack

1. **Manage Jenkins → Plugins** → cài **Slack Notification**.
2. Trong Slack tạo app/webhook, lấy token, thêm vào **Manage Jenkins → System → Slack**.
3. Bỏ comment các dòng `slackSend` trong Jenkinsfile.

> **🧠 Mẹo:** Nên gắn link `${env.BUILD_URL}testReport/` vào nội dung thông báo. Người nhận bấm một phát là tới thẳng trang kết quả test, không phải mò trong Jenkins.

---

## 8. Kịch bản: cố tình làm fail → thông báo → sửa → pass

Đây là bài tập trọng tâm để trải nghiệm đủ vòng đời xử lý test fail.

### Bước 1 — Gieo lỗi

Sửa `python/test_string_utils.py`, đổi một assertion cho sai:

```python
def test_slugify_thay_khoang_trang():
    assert slugify("Hello World") == "hello_world"   # SAI: dùng "_" thay vì "-"
```

Commit & push:

```bash
git add python/test_string_utils.py
git commit -m "demo: gieo lỗi test slugify"
git push
```

### Bước 2 — Chạy pipeline, quan sát fail

- Jenkins tự build (nếu có webhook) hoặc bấm **Build Now**.
- Stage **Py Test (pytest)** chuyển **đỏ**.
- Toàn build FAILURE → khối `post { failure }` chạy → **Email/Slack thông báo** được gửi.
- Vào **Test Result** thấy: `test_slugify_thay_khoang_trang` — `AssertionError: assert 'hello-world' == 'hello_world'`.

> **💡 Vì sao build là FAILURE chứ không phải UNSTABLE?**
> Mặc định `pytest`/`mvn` trả exit code khác 0 khi có test fail → stage fail → build FAILURE. Nếu muốn build **UNSTABLE** (vàng) thay vì đỏ khi chỉ test fail (build vẫn "chạy được" nhưng chất lượng chưa đạt), bạn có thể để `junit` tự đánh dấu bằng `skipMarkingBuildUnstable: false` và không cho lệnh test làm fail stage. Với lab này ta giữ FAILURE cho đơn giản và rõ ràng.

### Bước 3 — Nhận thông báo

Kiểm tra hộp thư / kênh Slack: có tin nhắn "❌ FAIL" kèm link tới build và test report.

### Bước 4 — Sửa & chạy lại

Sửa lại assertion cho đúng:

```python
def test_slugify_thay_khoang_trang():
    assert slugify("Hello World") == "hello-world"   # ĐÚNG
```

Commit, push, build lại → tất cả stage **xanh** → build SUCCESS → (tuỳ chọn) nhận thông báo "✅ PASS".

> 📷 **Ảnh đề xuất:** Hai ảnh cạnh nhau — bên trái build đỏ FAILURE với test fail, bên phải build xanh SUCCESS sau khi sửa. Minh hoạ vòng lặp fail → fix → pass.

---

## 9. Dùng AI sinh test Selenium

AI giúp bạn phác thảo nhanh bộ test case, sau đó bạn tinh chỉnh selector và assertion cho khớp app thật.

> **Prompt mẫu (E2E Login POM):**
> "Viết bộ test Selenium bằng Python theo Page Object Model cho trang Login của một ứng dụng React. Yêu cầu:
> - Một class `LoginPage` chứa selector dùng `data-testid` (`username-input`, `password-input`, `login-submit`, `error-message`, `welcome-banner`), có phương thức `open()`, `login(user, pass)`, `get_error_text()`, `is_logged_in()`.
> - Dùng `webdriver.Remote` kết nối tới Selenium standalone qua biến môi trường `SELENIUM_REMOTE_URL`.
> - Dùng **explicit wait** (`WebDriverWait` + `expected_conditions`), KHÔNG dùng `time.sleep`.
> - File `test_login.py` có 3 test: đăng nhập đúng, sai mật khẩu, để trống trường; chụp screenshot khi assertion fail.
> - Xuất report JUnit XML."

> **🧠 Mẹo dùng AI hiệu quả:**
> - Dán **HTML thật** của trang cho AI để nó sinh đúng selector.
> - Yêu cầu AI **giải thích từng explicit wait** dùng để làm gì — tránh nó lạm dụng `sleep`.
> - Luôn **tự review**: AI hay bịa selector không tồn tại, hoặc dùng XPath giòn. Đối chiếu với `data-testid` thực tế trong code frontend.

> **⚠️ Lưu ý:** Đừng dán mật khẩu / token thật vào prompt. Dùng placeholder và đọc từ biến môi trường trong code.

---

## 10. Lỗi thường gặp

### 10.1. WebDriver không kết nối được Grid

Triệu chứng: `MaxRetryError`, `Connection refused`, `NewConnectionError` khi khởi tạo `webdriver.Remote`.

Nguyên nhân & cách xử lý:

| Nguyên nhân | Cách kiểm tra / sửa |
|---|---|
| Selenium chưa sẵn sàng | `curl http://localhost:4444/status` phải thấy `"ready": true`. Đợi container khởi động xong. |
| Sai URL (thiếu `/wd/hub`) | Selenium 4 vẫn nhận cả `http://host:4444` và `.../wd/hub`. Nếu lỗi, thử cả hai. |
| `localhost` trong Docker | Container Jenkins gọi `localhost:4444` là gọi **chính nó**, không phải container Selenium. Dùng tên service (`http://selenium:4444/wd/hub`) và đặt hai container **cùng một Docker network**. |
| Firewall/port chưa map | Kiểm tra `docker ps` xem cổng `4444` đã `-p` ra ngoài chưa. |

> **🧠 Mẹo:** Trong `docker-compose`, đặt Jenkins agent và Selenium chung một `network`, rồi tham chiếu nhau bằng **tên service**. Đó là cách bền vững nhất, không phụ thuộc `localhost`.

### 10.2. Chờ element: explicit wait vs `sleep`

Đây là lỗi kinh điển khiến test **flaky** (khi pass khi fail).

```python
# ❌ SAI — chờ cứng, vừa chậm vừa không chắc chắn
import time
time.sleep(3)
driver.find_element(By.CSS_SELECTOR, '[data-testid="welcome-banner"]')

# ✅ ĐÚNG — chờ đúng điều kiện, tối đa timeout, có thì đi tiếp ngay
WebDriverWait(driver, 10).until(
    EC.visibility_of_element_located(
        (By.CSS_SELECTOR, '[data-testid="welcome-banner"]')))
```

> **💡 Vì sao `sleep` là phản mẫu?**
> `sleep(3)` luôn đợi đủ 3 giây kể cả khi trang đã sẵn sàng sau 0.2 giây (lãng phí), và vẫn fail nếu mạng chậm khiến trang cần 3.5 giây (không đủ). Explicit wait đợi **đúng điều kiện** (element hiện ra, click được...) và thoát ngay khi thỏa — vừa nhanh vừa ổn định.

### 10.3. Flaky test (khi pass khi fail)

| Nguyên nhân phổ biến | Cách khắc phục |
|---|---|
| Dùng `sleep` cố định | Thay bằng explicit wait (mục 10.2). |
| Test phụ thuộc thứ tự / dữ liệu để lại | Mỗi test tự tạo & dọn dữ liệu; không dựa vào state của test trước. |
| Selector giòn (class/XPath) | Chuyển sang `data-testid`. |
| Animation/transition chưa xong | Chờ `element_to_be_clickable` thay vì `presence`. |

Với test thực sự flaky do yếu tố ngoài tầm kiểm soát, có thể **retry** trong Jenkins:

```groovy
stage('E2E (Selenium)') {
    steps {
        retry(2) {              // thử lại tối đa 2 lần nếu fail
            dir('tests/e2e') {
                sh '. .venv/bin/activate && pytest --junitxml=../../reports/e2e.xml'
            }
        }
    }
}
```

> **⚠️ Lưu ý:** Retry chỉ nên là "lưới an toàn", **không** dùng để che giấu test viết ẩu. Nếu một test phải retry mới pass thường xuyên, hãy sửa gốc rễ (wait/selector/dữ liệu) thay vì tăng số lần retry.

### 10.4. JUnit path sai — "No test report files were found"

Triệu chứng: Jenkins báo `No test report files were found. Configuration error?`

| Nguyên nhân | Cách sửa |
|---|---|
| Đường dẫn `junit '...'` không khớp nơi test ghi file | Java: `java/target/surefire-reports/*.xml`. pytest: đúng path đã truyền cho `--junitxml`. |
| Dùng `dir('...')` nhưng `junit` lại ở ngoài | `junit` tính path từ **workspace gốc**, không phải thư mục `dir`. Ghi rõ path đầy đủ từ gốc (như trong mục 6). |
| Test crash trước khi kịp ghi report | Kiểm tra log stage — có thể lỗi cài dependency chứ không phải lỗi test. |
| Thư mục `reports/` chưa tồn tại | `mkdir -p reports` ở stage đầu (đã có trong Jenkinsfile). |

> **🧠 Mẹo debug path:** Thêm tạm `sh 'ls -la reports/ java/target/surefire-reports/'` vào pipeline để xem file XML có thực sự được sinh ra và nằm ở đâu.

---

## 11. Checklist nghiệm thu

- [ ] Repo có đủ 3 thư mục: `java/` (JUnit), `python/` (pytest), `tests/e2e/` (Selenium POM).
- [ ] `mvn -B test` chạy được, sinh `target/surefire-reports/*.xml`.
- [ ] `pytest --junitxml=...` chạy được, sinh `reports/pytest.xml`.
- [ ] Container `selenium/standalone-chrome` chạy, `curl .../status` trả `ready: true`.
- [ ] Test Selenium dùng **Page Object Model** + selector `data-testid` + **explicit wait** (không có `sleep`).
- [ ] 3 case Login: đăng nhập đúng, sai mật khẩu, để trống — đều assert đúng.
- [ ] `Jenkinsfile` chạy đủ 4 stage: Build → Unit → Py → E2E.
- [ ] `post { always { junit } }` thu thập report ở **cả 3** loại test.
- [ ] `archiveArtifacts` lưu screenshot khi E2E fail.
- [ ] Jenkins hiển thị **Test Result** với số pass/fail và stack trace test fail.
- [ ] Cấu hình được **Email hoặc Slack**; nhận được thông báo khi build FAILURE.
- [ ] Trải nghiệm đủ vòng: cố tình fail → nhận thông báo → sửa → chạy lại PASS.

> **💡 Tổng kết:** Bạn vừa dựng một **quality gate** hoàn chỉnh: mỗi lần push code, Jenkins tự chạy 3 tầng test, thu thập bằng chứng (report + screenshot), và cảnh báo team ngay khi có vấn đề — đúng tinh thần shift-left, phát hiện lỗi càng sớm càng rẻ.
