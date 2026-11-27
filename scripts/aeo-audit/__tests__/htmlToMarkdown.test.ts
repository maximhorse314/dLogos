import { htmlToMarkdown } from "../htmlToMarkdown";

describe("htmlToMarkdown", () => {
  it("extracts title, canonical, and og:description into the header", () => {
    const html = `
      <html>
        <head>
          <title>Hello World</title>
          <link rel="canonical" href="https://example.com/x" />
          <meta property="og:description" content="A test page" />
        </head>
        <body><main><h1>Heading</h1><p>Body text.</p></main></body>
      </html>
    `;
    const md = htmlToMarkdown(html);
    expect(md).toContain("# Hello World");
    expect(md).toContain("**canonical**: https://example.com/x");
    expect(md).toContain("**og:description**: A test page");
    expect(md).toContain("Body text.");
  });

  it("counts JSON-LD blocks", () => {
    const html = "<head><script type=\"application/ld+json\">{\"@type\":\"WebPage\"}</script></head><body></body>";
    const md = htmlToMarkdown(html);
    expect(md).toContain("**JSON-LD blocks**: 1");
    expect(md).toContain("\"@type\": \"WebPage\"");
  });

  it("strips <script> and <style> from body content", () => {
    const html = "<body>Visible<script>alert(1)</script><style>x{}</style>End</body>";
    const md = htmlToMarkdown(html);
    expect(md).not.toContain("alert(1)");
    expect(md).not.toContain("x{}");
    expect(md).toContain("Visible");
    expect(md).toContain("End");
  });
});
