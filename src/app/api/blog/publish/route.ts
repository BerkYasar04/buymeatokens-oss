import { parsePost, type Post } from "@/lib/blog";
import { publishBlogPost } from "@/lib/blog-store";
import { safeEqual } from "@/lib/crypto";

const MAX_MARKDOWN_BYTES = 64_000;
const response = (data: object, status: number) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const secret = process.env.BLOG_PUBLISH_TOKEN;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) {
    return response({ error: "Unauthorized" }, 401);
  }
  if (Number(request.headers.get("content-length") ?? 0) > MAX_MARKDOWN_BYTES + 4096) {
    return response({ error: "Request too large" }, 413);
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return response({ error: "Invalid JSON" }, 400);
  }
  if (!input || typeof input !== "object" || !("slug" in input) || !("markdown" in input)
      || typeof input.slug !== "string" || typeof input.markdown !== "string") {
    return response({ error: "Supply a slug and Markdown with blog frontmatter" }, 400);
  }
  if (Buffer.byteLength(input.markdown) > MAX_MARKDOWN_BYTES) return response({ error: "Markdown too large" }, 413);
  if (input.slug.length > 90 || input.slug === "buy-me-a-coffee-alternatives-developers") {
    return response({ error: "Invalid blog slug" }, 400);
  }

  let post: Post;
  try {
    post = parsePost(input.slug, input.markdown);
  } catch (error) {
    return response({ error: error instanceof Error ? error.message : "Invalid blog Markdown" }, 400);
  }
  if (!post.body || post.draft || post.date > new Date().toISOString().slice(0, 10)) {
    return response({ error: "Supply a nonempty published article dated today or earlier" }, 400);
  }

  const result = await publishBlogPost(post);
  if (result === "conflict") return response({ error: "This slug already has different content" }, 409);
  return response({ path: `/blog/${post.slug}` }, result === "created" ? 201 : 200);
}
