# Ebook — Monitoring, Troubleshooting & Test Integration

Ebook tĩnh xây bằng [Astro](https://astro.build), nội dung viết bằng **Markdown**, deploy lên **Cloudflare Pages**.

## Cấu trúc

Toàn bộ project nằm ngay ở thư mục gốc của repo.

```
./
├─ src/
│  ├─ content/
│  │  ├─ config.ts            # schema các collection (lessons / solutions / references)
│  │  ├─ lessons/             # NỘI DUNG — 5 bài học (.md)
│  │  ├─ solutions/           # BÀI GIẢI — lời giải lab (.md)
│  │  └─ references/          # REFERENCE — link ebook/video (.md)
│  ├─ components/Nav.astro    # menu trên cùng: Nội dung · Bài giải · Reference
│  ├─ layouts/                # BaseLayout + PostLayout
│  ├─ pages/                  # routes: /, /noi-dung, /bai-giai, /reference
│  └─ styles/global.css       # toàn bộ CSS
├─ public/                    # ảnh tĩnh, favicon
├─ astro.config.mjs
└─ package.json
```

## Chạy local

```bash
npm install
npm run dev          # mở http://localhost:4321
```

## Build

```bash
npm run build        # xuất ra thư mục dist/
npm run preview      # xem thử bản build
```

## Deploy lên Cloudflare

> ⚠️ **Yêu cầu wrangler v4** (`package.json` đã ghim `^4`). Nếu môi trường build còn dùng wrangler v3
> sẽ báo *"Missing entry-point..."*. Chạy `npm install` để cài đúng phiên bản trước khi deploy.

Project đã có sẵn `wrangler.jsonc` trỏ tới thư mục `dist` (Workers Static Assets), nên `wrangler deploy`
hiểu đây là site tĩnh — không cần Worker script.

**Cách 1 — CLI Wrangler (đơn giản nhất):**
```bash
npm install                 # đảm bảo wrangler v4
npm run build               # xuất dist/
npx wrangler deploy         # deploy (lần đầu hỏi login)
```
Hoặc gộp: `npm run deploy`.

**Cách 2 — Kết nối Git (Workers Builds):**
1. Push repo lên GitHub/GitLab.
2. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Import a repository**.
3. Cấu hình build:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
   - **Root directory:** `/` (project ở gốc repo)
4. Save & Deploy. Mỗi lần push sẽ tự build lại. URL: `https://monitoring-ebook.<account>.workers.dev`.

**Muốn dùng Cloudflare Pages (pages.dev) thay vì Workers?**
Xoá `wrangler.jsonc` và deploy bằng `npx wrangler pages deploy dist`, hoặc trong Dashboard tạo
**Pages → Connect to Git** với Build output directory = `dist`.

## Thêm / sửa nội dung

Xem hướng dẫn chi tiết trong `skill.md`. Tóm tắt:

- **Thêm bài học:** tạo `src/content/lessons/06-ten-bai.md` với frontmatter `title, session, duration, description, order`.
- **Thêm bài giải:** tạo `src/content/solutions/lab-06-ten.md` với `title, lab, session, description, order`.
- **Thêm reference:** sửa file trong `src/content/references/` hoặc tạo file mới.

## Ảnh

Không gen ảnh. Bài viết dùng callout `> 📷 **Ảnh đề xuất:** ... · từ khoá tìm: "..."` để bạn tự tìm ảnh trên mạng và dán link vào cú pháp Markdown `![alt](https://...)`, hoặc để ảnh vào `public/img/` rồi dùng `![alt](/img/ten.png)`.
