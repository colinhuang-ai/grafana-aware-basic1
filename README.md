# Ebook — Monitoring, Troubleshooting & Test Integration

Ebook tĩnh xây bằng [Astro](https://astro.build), nội dung viết bằng **Markdown**, deploy lên **Cloudflare Pages**.

## Cấu trúc

```
ebook/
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
cd ebook
npm install
npm run dev          # mở http://localhost:4321
```

## Build

```bash
npm run build        # xuất ra thư mục dist/
npm run preview      # xem thử bản build
```

## Deploy lên Cloudflare Pages

**Cách 1 — Kết nối Git (khuyến nghị):**
1. Push repo lên GitHub/GitLab.
2. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Cấu hình build:
   - **Framework preset:** Astro
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - **Root directory:** `ebook` (nếu ebook nằm trong thư mục con)
4. Save & Deploy. Mỗi lần push sẽ tự build lại.

**Cách 2 — CLI Wrangler:**
```bash
npm run build
npx wrangler pages deploy dist            # lần đầu sẽ hỏi login + tên project
```

## Thêm / sửa nội dung

Xem hướng dẫn chi tiết trong `../skill.md`. Tóm tắt:

- **Thêm bài học:** tạo `src/content/lessons/06-ten-bai.md` với frontmatter `title, session, duration, description, order`.
- **Thêm bài giải:** tạo `src/content/solutions/lab-06-ten.md` với `title, lab, session, description, order`.
- **Thêm reference:** sửa file trong `src/content/references/` hoặc tạo file mới.

## Ảnh

Không gen ảnh. Bài viết dùng callout `> 📷 **Ảnh đề xuất:** ... · từ khoá tìm: "..."` để bạn tự tìm ảnh trên mạng và dán link vào cú pháp Markdown `![alt](https://...)`, hoặc để ảnh vào `public/img/` rồi dùng `![alt](/img/ten.png)`.
