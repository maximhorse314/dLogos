import { validateBlogHtml } from "../htmlAllowlist";

it("allows an inline <img> with src + alt", () => {
  const html = "<p>Intro</p><img src=\"https://example.supabase.co/storage/v1/object/public/blog-images/foo.png\" alt=\"A chart\">";
  const result = validateBlogHtml(html);
  expect(result.ok).toBe(true);
  expect(result.issues).toEqual([]);
});

it("allows a <figcaption> following an inline image", () => {
  const html = "<img src=\"https://example.com/foo.png\" alt=\"Chart\"><figcaption>Source: internal data</figcaption>";
  const result = validateBlogHtml(html);
  expect(result.ok).toBe(true);
});

it("still rejects <table> in favor of the compare-table pattern", () => {
  const result = validateBlogHtml("<table><tr><td>x</td></tr></table>");
  expect(result.ok).toBe(false);
  expect(result.issues[0].code).toBe("tag-forbidden");
});

it("still rejects <script>", () => {
  const result = validateBlogHtml("<script>alert(1)</script>");
  expect(result.ok).toBe(false);
  expect(result.issues.some((i) => i.value === "script")).toBe(true);
});

it("still rejects inline style attributes on an otherwise-allowed tag", () => {
  const result = validateBlogHtml("<p style=\"color:red\">hi</p>");
  expect(result.ok).toBe(false);
  expect(result.issues.some((i) => i.code === "inline-style")).toBe(true);
});

it("rejects event-handler attributes, which the server-side sanitizer cannot strip", () => {
  for (const html of ["<p onclick=\"x()\">hi</p>", "<img src=\"a.png\" alt=\"a\" onerror=\"x()\">", "<a href=\"/x\" ONMOUSEOVER = \"x()\">x</a>"]) {
    const result = validateBlogHtml(html);
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.code === "attr-not-allowed")).toBe(true);
  }
  expect(validateBlogHtml("<p>one of us is online</p>").ok).toBe(true);
});
