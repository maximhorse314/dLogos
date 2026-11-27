interface BlogPostContentProps {
  html: string;
}

// Demote h1 → h2 in stored blog content. The page's hero already provides
// the canonical <h1>; nested h1s in stored markup confuse crawlers' heading
// tree and trip the AEO h1Count assertion.
function demoteH1s(html: string): string {
  return html.replace(/<(\/?)h1(\s|>)/gi, "<$1h2$2");
}

export default function BlogPostContent({ html }: BlogPostContentProps) {
  return (
    <div
      className="blog-prose"
      dangerouslySetInnerHTML={{ __html: demoteH1s(html) }}
    />
  );
}
