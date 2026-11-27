import { substitute } from "../substitute";
import type { Binding } from "../types";

const textBinding: Binding = { token: "guestName", label: "Guest", type: "text", source: "manual" };
const numberBinding: Binding = { token: "voteCount", label: "Votes", type: "number", source: "manual" };
const imageBinding: Binding = { token: "guestImageUrl", label: "Photo", type: "image", source: "manual" };
const htmlBinding: Binding = { token: "block", label: "Block", type: "html", source: "manual" };
const colorBinding: Binding = { token: "accent", label: "Accent", type: "color", source: "manual" };

describe("substitute", () => {
  it("replaces {{token}} in text nodes (escaped)", () => {
    const out = substitute(
      "<html><body><h1>Get {{guestName}} on the show</h1></body></html>",
      [textBinding],
      { guestName: "Michael <Saylor>" }
    );
    expect(out).toContain("Michael &lt;Saylor&gt;");
    expect(out).not.toContain("{{guestName}}");
  });

  it("locale-formats numbers", () => {
    const out = substitute(
      "<html><body><span>{{voteCount}}</span></body></html>",
      [numberBinding],
      { voteCount: 12847 }
    );
    expect(out).toContain("12,847");
  });

  it("swaps img src on data-bind, routed through the same-origin image proxy (CORS-safe for canvas capture)", () => {
    const out = substitute(
      "<html><body><img data-bind=\"guestImageUrl\" src=\"placeholder.png\"></body></html>",
      [imageBinding],
      { guestImageUrl: "https://e/x.png" }
    );
    expect(out).toContain(`src="/api/v2/image-proxy?url=${encodeURIComponent("https://e/x.png")}"`);
  });

  it("leaves data: image URIs unproxied (they don't taint canvas)", () => {
    const out = substitute(
      "<html><body><img data-bind=\"guestImageUrl\" src=\"placeholder.png\"></body></html>",
      [imageBinding],
      { guestImageUrl: "data:image/png;base64,iVBORw0KGgo=" }
    );
    expect(out).toContain("src=\"data:image/png;base64,iVBORw0KGgo=\"");
  });

  it("leaves absolute-path image URLs unproxied (already same-origin)", () => {
    const out = substitute(
      "<html><body><img data-bind=\"guestImageUrl\" src=\"placeholder.png\"></body></html>",
      [imageBinding],
      { guestImageUrl: "/images/podcast_banner.png" }
    );
    expect(out).toContain("src=\"/images/podcast_banner.png\"");
  });

  it("rejects javascript: URLs at substitute time for image bindings", () => {
    expect(() => substitute(
      "<html><body><img data-bind=\"guestImageUrl\" src=\"placeholder.png\"></body></html>",
      [imageBinding],
      { guestImageUrl: "javascript:alert(1)" }
    )).toThrow(/invalid url/i);
  });

  it("substitutes {{{token}}} as raw HTML when binding type=html", () => {
    const out = substitute(
      "<html><body><div>{{{block}}}</div></body></html>",
      [htmlBinding],
      { block: "<em>hi</em>" }
    );
    expect(out).toMatch(/<em>hi<\/em>/);
  });

  it("re-sanitizes html-binding values before insertion (blocks <script>)", () => {
    const out = substitute(
      "<html><body><div>{{{block}}}</div></body></html>",
      [htmlBinding],
      { block: "<em>hi</em><script>alert(1)</script>" }
    );
    expect(out).toMatch(/<em>hi<\/em>/);
    expect(out).not.toMatch(/<script/i);
  });

  it("re-sanitizes html-binding values to strip on* handlers", () => {
    const out = substitute(
      "<html><body><div>{{{block}}}</div></body></html>",
      [htmlBinding],
      { block: "<img src=\"x\" onerror=\"alert(1)\">" }
    );
    expect(out).not.toMatch(/onerror/i);
  });

  it("escapes triple-brace value when binding type is not html", () => {
    const out = substitute(
      "<html><body><div>{{{block}}}</div></body></html>",
      [{ ...htmlBinding, type: "text" }],
      { block: "<em>hi</em>" }
    );
    expect(out).toContain("&lt;em&gt;hi&lt;/em&gt;");
  });

  it("sets style property on data-bind-style", () => {
    const out = substitute(
      "<html><body><div data-bind-style=\"accent:background-color\"></div></body></html>",
      [colorBinding],
      { accent: "#FFCC5F" }
    );
    expect(out).toMatch(/style="[^"]*background-color:\s*#FFCC5F/i);
  });

  it("renders missing tokens as empty string (not literal {{token}})", () => {
    const out = substitute(
      "<html><body><span>[{{guestName}}]</span></body></html>",
      [textBinding],
      {}
    );
    expect(out).toContain("[]");
  });

  it("strips all data-bind* attributes from the output", () => {
    const out = substitute(
      "<html><body><img data-bind=\"guestImageUrl\" data-bind-type=\"image\" data-bind-default=\"x.png\" src=\"x\"></body></html>",
      [imageBinding],
      { guestImageUrl: "/local.png" }
    );
    expect(out).not.toMatch(/data-bind/);
  });

  it("truncates text values per binding maxLength", () => {
    const out = substitute(
      "<html><body><span>{{guestName}}</span></body></html>",
      [{ ...textBinding, maxLength: 5 }],
      { guestName: "Michael Saylor" }
    );
    expect(out).toMatch(/<span[^>]*>Micha<\/span>/);
  });
});
