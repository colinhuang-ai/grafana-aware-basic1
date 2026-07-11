import { defineConfig } from 'astro/config';

// Ebook tĩnh (static) — deploy thẳng lên Cloudflare Pages (thư mục dist).
// Không cần adapter vì toàn bộ là trang tĩnh.
export default defineConfig({
  site: 'https://monitoring-ebook.pages.dev',
  markdown: {
    shikiConfig: {
      theme: 'github-dark',
      wrap: true,
      // Shiki chưa có grammar 'promql' nên các khối ```promql sẽ render dạng
      // plaintext (không tô màu). Đây chỉ là cảnh báo lúc build, không ảnh hưởng trang.
    },
  },
});
