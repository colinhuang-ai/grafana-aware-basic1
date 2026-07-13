---
name: ebook-monitoring
description: Bảo trì và mở rộng ebook Astro "Monitoring, Troubleshooting & Test Integration" (project ở gốc repo). Dùng khi cần thêm/sửa bài học, bài giải, reference, chỉnh giao diện, hoặc build & deploy lên Cloudflare Pages.
---

# Skill: Bảo trì ebook Monitoring & Troubleshooting

Ebook là một site **Astro tĩnh** nằm ở **gốc repo**. Nội dung viết bằng **Markdown** qua Astro Content Collections. Menu trên cùng có 3 mục: **Nội dung** (`/noi-dung`), **Bài giải** (`/bai-giai`), **Reference** (`/reference`).

## Bản đồ nhanh

| Việc cần làm | File / thư mục |
|---|---|
| Thêm/sửa bài học | `src/content/lessons/*.md` |
| Thêm/sửa bài giải lab | `src/content/solutions/*.md` |
| Thêm/sửa link tham khảo | `src/content/references/*.md` |
| Đổi schema frontmatter | `src/content/config.ts` |
| Đổi menu / thương hiệu | `src/components/Nav.astro` |
| Đổi giao diện / màu | `src/styles/global.css` |
| Bố cục trang bài viết | `src/layouts/PostLayout.astro` |

## Quy ước viết bài (bám phong cách hiện tại)

- **Tiếng Việt**, giọng giảng dạy thực chiến, **thiên về WHY**: luôn giải thích *tại sao*, trade-off, khi nào không nên dùng.
- **Không dùng H1 (`#`)** trong thân bài — layout tự render tiêu đề từ frontmatter. Bắt đầu từ `##`.
- Dùng callout dạng blockquote (đã có CSS): `> **💡 Vì sao:** ...`, `> **⚠️ Lưu ý:** ...`, `> **🧠 Mẹo:** ...`.
- Code block luôn ghi ngôn ngữ: ` ```bash `, ` ```yaml `, ` ```promql `, ` ```groovy `, ` ```python `.
- Kết bài nên có `## Tóm tắt` và `## Câu hỏi tự kiểm tra`.

## Thêm một BÀI HỌC mới

Tạo `src/content/lessons/06-ten-bai.md`:

```markdown
---
title: "Bài 6 — Tiêu đề"
session: 6
duration: "60 phút"
description: "Mô tả ngắn 1–2 câu, hiển thị ở thẻ và phần lead."
order: 6
---

## Tại sao bài này quan trọng
...
```

- `order` quyết định thứ tự trong sidebar và điều hướng prev/next.
- URL tự sinh theo tên file: `06-ten-bai.md` → `/noi-dung/06-ten-bai`.

## Thêm một BÀI GIẢI mới

Tạo `src/content/solutions/lab-06-ten.md`:

```markdown
---
title: "Lab 6 — Tiêu đề"
lab: "6"
session: 6
description: "Mô tả ngắn."
order: 5
---

## Mục tiêu
...
```

## Thêm REFERENCE (ebook / video)

Sửa file có sẵn trong `src/content/references/` (ví dụ `01-monitoring.md`) và thêm dòng:

```markdown
- [Tên hiển thị](https://link) — mô tả ngắn
```

Hoặc tạo nhóm mới `04-chu-de.md` với frontmatter `title` và `order`.

## Ảnh (KHÔNG gen ảnh)

- Ưu tiên tìm ảnh trên mạng rồi chèn: `![mô tả](https://link-anh)`.
- Hoặc tải ảnh về `public/img/` và dùng `![mô tả](/img/ten.png)`.
- Trong bài, chỗ cần ảnh mà chưa có link để nguyên callout `> 📷 **Ảnh đề xuất:** ... · từ khoá tìm: "..."`.
- Ảnh kiến trúc Prometheus thật đang dùng: `https://prometheus.io/assets/architecture.png`.

## Build & Deploy

```bash
npm install           # lần đầu — CẦN wrangler v4 (đã ghim ^4 trong package.json)
npm run dev           # xem tại http://localhost:4321
npm run build         # xuất dist/
npx wrangler deploy   # deploy (dùng wrangler.jsonc → assets ./dist)
```

Deploy dùng **Workers Static Assets**: file `wrangler.jsonc` ở gốc repo trỏ `assets.directory = ./dist`.
Vì vậy `wrangler deploy` phục vụ site tĩnh, không cần Worker script.

- Nếu build báo *"Missing entry-point..."* → môi trường đang dùng **wrangler v3**; chạy `npm install` để lấy v4.
- Qua Git (Workers Builds): Build command `npm run build`, Deploy command `npx wrangler deploy`, root `/`.
- Muốn dùng Cloudflare **Pages** (pages.dev): xoá `wrangler.jsonc` rồi `npx wrangler pages deploy dist`.

## Kiểm tra sau khi sửa

- Chạy `npm run build` — nếu frontmatter sai schema, Astro sẽ báo lỗi rõ file nào.
- Kiểm tra link nội bộ (`/noi-dung/...`, `/bai-giai/...`) khớp tên file.
