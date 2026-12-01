/** Retired editorial URLs stay crawlable so search engines can observe their removal. */
export function retiredPage() {
  return new Response("This page has been retired. Learn about buymeatokens at /about.\n", {
    status: 410,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Robots-Tag": "noindex",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
