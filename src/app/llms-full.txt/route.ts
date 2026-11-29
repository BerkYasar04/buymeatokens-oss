import { categoryOf, getAllPosts } from "@/lib/blog";
import { appUrl } from "@/lib/config";
import { accessCopy } from "@/lib/access-copy";
import { ALTERNATIVES, COMPARISON_UPDATED } from "@/lib/alternatives";
import { SITE_SUMMARY, siteFacts } from "@/lib/seo";

// Every blog post as Markdown in one file, for AI assistants that read whole sites (see /llms.txt).

export const dynamic = "force-static";

export function GET() {
  const base = appUrl();
  const posts = getAllPosts();
  const copy = accessCopy();
  const comparisons = ALTERNATIVES.map((alternative) => [
    `# ${alternative.title}`, "",
    `URL: ${base}/alternatives/${alternative.slug}`, `Updated: ${COMPARISON_UPDATED}`, "",
    alternative.answer, "", alternative.context, "",
    ...alternative.rows.map((row) => `- ${row.label}: buymeatokens: ${row.ours}. ${alternative.name}: ${row.theirs}.`),
    "", "## Which fits your project?", "", alternative.chooseOurs, "", alternative.chooseTheirs,
    "", "## Current buymeatokens pricing", "", copy.offer, "", copy.pricing,
    "", "## Try both", "", alternative.migration,
    "", "## Frequently asked questions", "",
    ...alternative.faqs.flatMap((faq) => [`### ${faq.q}`, "", faq.a, ""]),
    "## Sources", "",
    ...alternative.sources.map((source) => `- [${source.label}](${source.url})`),
    `- [buymeatokens pricing and commitments](${base}/about)`,
  ].join("\n"));
  const sections = posts.map((post) =>
    [
      `# ${post.title}`,
      "",
      `URL: ${base}/blog/${post.slug}`,
      `Category: ${categoryOf(post).name}`,
      `Published: ${post.date}${post.updated !== post.date ? ` · Updated: ${post.updated}` : ""}`,
      "",
      `> ${post.description}`,
      ...(post.answer ? ["", `**Short answer:** ${post.answer}`] : []),
      "",
      // Site-relative links become absolute so they still work out of context.
      post.body.replace(/\]\(\//g, `](${base}/`),
    ].join("\n"),
  );
  const text = `# buymeatokens product and guides (full text)

> ${SITE_SUMMARY}

## Key facts

${siteFacts().map((fact) => `- ${fact}`).join("\n")}

${comparisons.join("\n\n---\n\n")}

Source: ${base}/blog · ${posts.length} guides · Written by the buymeatokens team.

---

${sections.join("\n\n---\n\n")}
`;
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
