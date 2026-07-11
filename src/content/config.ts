import { defineCollection, z } from 'astro:content';

// ── Nội dung (bài học) ────────────────────────────────────────────
const lessons = defineCollection({
  type: 'content',
  schema: z.object({
    title: z.string(),
    session: z.number(),
    duration: z.string().optional(),
    description: z.string(),
    order: z.number(),
  }),
});

// ── Bài giải (lời giải lab) ───────────────────────────────────────
const solutions = defineCollection({
  type: 'content',
  schema: z.object({
    title: z.string(),
    lab: z.string(),
    session: z.number(),
    description: z.string().optional(),
    order: z.number(),
  }),
});

// ── Reference (tài nguyên: ebook, video, link) ────────────────────
const references = defineCollection({
  type: 'content',
  schema: z.object({
    title: z.string(),
    order: z.number(),
    description: z.string().optional(),
  }),
});

export const collections = { lessons, solutions, references };
