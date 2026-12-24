import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/blog/publish/route";
import { GET as rss } from "@/app/blog/rss.xml/route";
import sitemap from "@/app/sitemap";
import { getBundledPublishedPosts } from "@/lib/blog";
import { getPublishedPost, getPublishedPosts } from "@/lib/blog-store";
import { SCHEMA } from "@/lib/db";

const mocks = vi.hoisted(() => ({ db: null as PGlite | null }));
vi.mock("@/lib/db", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/db")>();
  return {
    ...original,
    query: async (sql: string, args: unknown[] = []) => {
      let index = 0;
      const result = await mocks.db!.query(sql.replace(/\?/g, () => `$${++index}`), args);
      return { rows: result.rows, rowsAffected: result.affectedRows ?? result.rows.length };
    },
  };
});

const slug = "blog-publishing-integration";
const token = "local-blog-test-token";
const today = new Date().toISOString().slice(0, 10);
const markdown = `---
title: "A new database guide"
description: "A description of the guide."
date: ${today}
category: api-costs
---

## A new guide

Some useful content.`;

function publish(authorization?: string, body = markdown) {
  return POST(new Request("http://localhost/api/blog/publish", {
    method: "POST",
    headers: { ...(authorization ? { Authorization: authorization } : {}), "Content-Type": "application/json" },
    body: JSON.stringify({ slug, markdown: body }),
  }));
}

beforeAll(async () => {
  mocks.db = new PGlite();
  await mocks.db.exec(SCHEMA);
  await mocks.db.exec(SCHEMA);
  await mocks.db.query(`INSERT INTO blog_posts (slug, title, description, category, body, draft, published_on)
    VALUES ('grok-for-builders', 'Title already edited', 'Description already edited', 'open-source', 'Original edit', false, '2026-12-05')`);
});

afterAll(async () => { await mocks.db?.close(); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("database-backed blog", () => {
  it("imports the bundled slugs once under concurrent reads and preserves an existing edit", async () => {
    const [index, edited] = await Promise.all([getPublishedPosts(), getPublishedPost("grok-for-builders")]);
    expect(index.map((post) => post.slug).sort()).toEqual(getBundledPublishedPosts().map((post) => post.slug).sort());
    expect(edited?.title).toBe("Title already edited");
    const importStatus = await mocks.db!.query("SELECT id FROM schema_migrations WHERE id = 'blog-markdown-import-v1'");
    expect(importStatus.rows).toHaveLength(1);
  });

  it("authenticates publication, handles retries, and surfaces direct edits in all live content reads", async () => {
    vi.stubEnv("BLOG_PUBLISH_TOKEN", token);
    expect((await publish()).status).toBe(401);
    expect((await publish("Bearer wrong")).status).toBe(401);
    expect((await publish(`Bearer ${token}`, markdown.replace(today, "2026-02-30"))).status).toBe(400);
    expect(await getPublishedPost(slug)).toBeUndefined();

    const initial = await publish(`Bearer ${token}`);
    expect(initial.status).toBe(201);
    expect(await initial.json()).toEqual({ path: `/blog/${slug}` });
    expect((await publish(`Bearer ${token}`)).status).toBe(200);

    await mocks.db!.query("UPDATE blog_posts SET title = 'Title updated in Supabase' WHERE slug = $1", [slug]);
    expect((await publish(`Bearer ${token}`)).status).toBe(409);
    expect((await getPublishedPost(slug))?.title).toBe("Title updated in Supabase");
    expect(await (await rss()).text()).toContain("Title updated in Supabase");
    expect((await sitemap()).some((entry) => entry.url.endsWith(`/blog/${slug}`))).toBe(true);

    await mocks.db!.query("UPDATE blog_posts SET draft = true WHERE slug = $1", [slug]);
    expect(await getPublishedPost(slug)).toBeUndefined();
    expect(await (await rss()).text()).not.toContain(slug);
    expect((await sitemap()).some((entry) => entry.url.endsWith(`/blog/${slug}`))).toBe(false);
    await mocks.db!.query("UPDATE blog_posts SET draft = false, published_on = '2999-01-01' WHERE slug = $1", [slug]);
    expect(await getPublishedPost(slug)).toBeUndefined();
  });
});
