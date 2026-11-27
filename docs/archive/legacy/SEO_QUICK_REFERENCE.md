# SEO Quick Reference Guide

A quick reference for developers working on SEO-related features in dLogos.

## 🚀 Quick Checklist for New Pages

When creating new pages that should rank well in search:

### Meta Tags (Required)
```tsx
<Head>
  <title>Primary Keyword | dLogos</title>
  <meta name="description" content="Compelling description with keywords" />
  <meta name="keywords" content="keyword1, keyword2, keyword3" />
  <meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large" />
  <link rel="canonical" href={canonicalUrl} />
</Head>
```

### Open Graph (Recommended)
```tsx
<meta property="og:title" content="Page Title" />
<meta property="og:description" content="Description for social sharing" />
<meta property="og:image" content="Image URL" />
<meta property="og:url" content="Page URL" />
<meta property="og:type" content="website" />
```

### JSON-LD Structured Data (High Impact)
```tsx
<script
  type="application/ld+json"
  dangerouslySetInnerHTML={{
    __html: JSON.stringify({
      "@context": "https://schema.org",
      "@type": "WebPage",
      "name": "Page Name",
      "description": "Page Description",
      "url": "Page URL"
    })
  }}
/>
```

## 📁 File Locations

| SEO Element | File Location |
|-------------|---------------|
| Robots.txt | `public/robots.txt` |
| Main Sitemap | `pages/api/sitemap.xml.ts` |
| Podcast Sitemap | `pages/api/sitemap-podcasts.xml.ts` |
| Static Sitemap | `pages/api/sitemap-static.xml.ts` |

## 🎯 Target Keywords by Page Type

### Podcast Pages
- `[Podcast Name] vote`
- `[Podcast Name] nominations`
- `nominate [Podcast Name] guests`
- `who should be on [Podcast Name]`

### Petition Pages
- `[Topic] petition`
- `sign [Topic] petition`
- `support [Topic]`

### Profile Pages
- `[Person Name] dLogos`
- `[Person Name] petitions`
- `[Person Name] profile`

## 🤖 AI Crawler Configuration

Current AI crawlers we support in `robots.txt`:
- GPTBot (ChatGPT)
- Claude-Web (Anthropic)
- ChatGPT-User
- CCBot
- anthropic-ai

To add new AI crawlers:
```
User-agent: NewAIBot
Allow: /
Crawl-delay: 0
```

## 📊 Schema.org Types We Use

| Schema Type | Used For | Example |
|-------------|----------|---------|
| PodcastSeries | Podcast pages | `/podcasts/[slug]` |
| Person | Nominee profiles | Nominee data |
| WebPage | All pages | General page info |
| BreadcrumbList | Navigation | Page hierarchy |
| ItemList | Lists of items | Nominee lists |
| VoteAction | Voting features | Voting buttons |
| InteractAction | Interactive elements | Nomination forms |

## 🔧 Common Code Patterns

### Dynamic Title Generation
```tsx
const pageTitle = specificData 
  ? `${specificData.name} - Action | Platform Name`
  : "Default Title | Platform Name";
```

### SEO-Friendly Descriptions
```tsx
const pageDescription = data?.description
  ? `Action-oriented description with ${data.stats}. ${data.description.substring(0, 100)}...`
  : "Default description with clear value proposition.";
```

### Keyword Generation
```tsx
const keywords = [
  primaryKeyword,
  `${primaryKeyword} variations`,
  ...relatedTerms,
  ...dynamicData.map(item => `${item.name} ${primaryKeyword}`)
].filter(Boolean).join(', ');
```

## 🚨 Common Mistakes to Avoid

### ❌ Don't Do This
```tsx
// Keyword stuffing
<meta name="keywords" content="vote vote vote podcast vote voting vote" />

// Generic titles
<title>Page</title>

// Missing canonical URLs
// No canonical link

// Duplicate meta descriptions
<meta name="description" content="Welcome to our site" />
```

### ✅ Do This Instead
```tsx
// Natural keyword usage
<meta name="keywords" content="podcast voting, guest nominations, community polls" />

// Descriptive titles
<title>Vote for Joe Rogan Podcast Guests | dLogos Community</title>

// Always include canonical
<link rel="canonical" href={absoluteUrl} />

// Unique, descriptive meta descriptions
<meta name="description" content="Vote for your favorite guests to appear on Joe Rogan's podcast. See current nominees and join 1,247 voters deciding the next guest." />
```

## 📈 Performance Monitoring

### Key Metrics to Track
1. **Core Web Vitals**
   - LCP: < 2.5s
   - FID: < 100ms
   - CLS: < 0.1

2. **SEO Metrics**
   - Click-through rates
   - Average position
   - Impressions
   - Rich result appearances

### Tools to Use
- Google Search Console
- PageSpeed Insights
- Schema Markup Validator
- Rich Results Test

## 🔄 When to Update SEO

### Automatic Updates (Built-in)
- Vote counts in descriptions
- New nominees in keywords
- Real-time statistics

### Manual Updates Needed
- New page types
- Major feature changes
- Keyword strategy changes
- Schema markup updates

## 🆘 Troubleshooting

### Page Not Indexing?
1. Check `robots.txt` allows the path
2. Verify sitemap includes the URL
3. Check for canonical issues
4. Validate schema markup

### Poor Rankings?
1. Analyze keyword competition
2. Improve page load speed
3. Add more relevant content
4. Build internal links

### Rich Results Not Showing?
1. Validate JSON-LD structure
2. Check schema.org compliance
3. Monitor Search Console for errors
4. Test with Rich Results Tool

## 📞 Need Help?

- Full documentation: [SEO Implementation Guide](SEO_IMPLEMENTATION.md)
- Podcast-specific: [Podcast SEO Guide](features/PODCAST_SEO.md)
- General architecture: [Architecture Guide](ARCHITECTURE.md)