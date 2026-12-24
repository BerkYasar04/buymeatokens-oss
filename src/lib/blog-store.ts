import { cache } from "react";
import { BLOG_SLUG_RE, readBundledPosts, withPostMetrics, type CategorySlug, type Post, type PostContent } from "./blog";
import { query, type Row } from "./db";

const IMPORT_ID = "blog-markdown-import-v1";
const UTC_TODAY = "(now() AT TIME ZONE 'UTC')::date";
const COLUMNS = `slug, title, description, answer, published_on, updated_on, category, keywords, featured, draft, body`;
const SELECT_POST = `SELECT ${COLUMNS}, published_on::text AS date,
  COALESCE(updated_on, published_on)::text AS updated FROM blog_posts`;

function toRecord(post: PostContent) {
  return {
    slug: post.slug,
    title: post.title,
    description: post.description,
    answer: post.answer,
    published_on: post.date,
    updated_on: post.updated === post.date ? null : post.updated,
    category: post.category,
    keywords: post.keywords.join(", "),
    featured: post.featured,
    draft: post.draft,
    body: post.body,
  };
}

function fromRow(row: Row): Post {
  return withPostMetrics({
    slug: String(row.slug),
    title: String(row.title),
    description: String(row.description),
    answer: String(row.answer),
    date: String(row.date),
    updated: String(row.updated),
    category: row.category as CategorySlug,
    keywords: String(row.keywords).split(",").map((value) => value.trim()).filter(Boolean),
    featured: row.featured === true,
    draft: row.draft === true,
    body: String(row.body),
  });
}

let importPromise: Promise<void> | undefined;

function ensureBlogImported(): Promise<void> {
  if (!importPromise) {
    importPromise = (async () => {
      const imported = await query("SELECT 1 FROM schema_migrations WHERE id = ?", [IMPORT_ID]);
      if (imported.rows.length) return;

      const posts = readBundledPosts().map(toRecord);
      if (!posts.length) throw new Error("The bundled blog import is empty");
      // The ledger and the import commit together. An editor's existing row wins on a slug collision.
      await query(`WITH first_run AS (
        INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)
        ON CONFLICT (id) DO NOTHING RETURNING id
      )
      INSERT INTO blog_posts (${COLUMNS})
      SELECT ${COLUMNS}
      FROM jsonb_to_recordset(?::text::jsonb) AS posts (
        slug text, title text, description text, answer text, published_on date, updated_on date,
        category text, keywords text, featured boolean, draft boolean, body text
      )
      WHERE EXISTS (SELECT 1 FROM first_run)
      ON CONFLICT (slug) DO NOTHING`, [IMPORT_ID, Date.now(), JSON.stringify(posts)]);
    })().catch((error) => {
      importPromise = undefined;
      throw error;
    });
  }
  return importPromise;
}

export const getPublishedPosts = cache(async (): Promise<Post[]> => {
  await ensureBlogImported();
  const { rows } = await query(`${SELECT_POST} WHERE NOT draft AND published_on <= ${UTC_TODAY}
    ORDER BY published_on DESC, featured DESC, title, slug`);
  return rows.map(fromRow);
});

export const getPublishedPost = cache(async (slug: string): Promise<Post | undefined> => {
  if (!BLOG_SLUG_RE.test(slug)) return undefined;
  await ensureBlogImported();
  const { rows } = await query(`${SELECT_POST} WHERE slug = ? AND NOT draft AND published_on <= ${UTC_TODAY}`, [slug]);
  return rows[0] && fromRow(rows[0]);
});

/** Insert only. A repeated identical request succeeds without replacing an editor's changes. */
export async function publishBlogPost(post: PostContent): Promise<"created" | "exists" | "conflict"> {
  await ensureBlogImported();
  const record = toRecord(post);
  const inserted = await query(`INSERT INTO blog_posts (${COLUMNS})
    VALUES (?, ?, ?, ?, ?::text::date, ?::text::date, ?, ?, ?::text::boolean, ?::text::boolean, ?)
    ON CONFLICT (slug) DO NOTHING RETURNING slug`, [record.slug, record.title, record.description, record.answer,
    record.published_on, record.updated_on, record.category, record.keywords, String(record.featured), String(record.draft), record.body]);
  if (inserted.rows.length) return "created";

  const { rows } = await query(`${SELECT_POST} WHERE slug = ?`, [post.slug]);
  return rows[0] && JSON.stringify(toRecord(fromRow(rows[0]))) === JSON.stringify(record) ? "exists" : "conflict";
}
