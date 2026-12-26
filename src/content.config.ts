import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";
import { categoryIds } from "./categories";

const projects = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/projects" }),
  schema: z.object({
    title: z.string(),
    context: z.string(),
    category: z.enum(categoryIds),
    // Position on the category page, lowest first.
    order: z.number(),
    result: z.object({ value: z.string(), label: z.string() }).optional(),
    tools: z.array(z.string()).default([]),
    // Path of a longer write-up, if there is one.
    caseStudy: z.string().startsWith("/").optional(),
    // Interactive demo shown under the write-up.
    demo: z.enum(["caravan"]).optional(),
    links: z.array(z.object({ label: z.string(), url: z.url() })).default([]),
  }),
});

export const collections = { projects };
