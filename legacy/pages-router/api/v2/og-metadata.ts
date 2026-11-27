// DEPRECATED (architecture v2, 2026-10-12): no caller left. Do not use from app/. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";

interface OgMetadata {
  title?: string;
  description?: string;
  image?: string;
  siteName?: string;
  url?: string;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    return res.status(405).json({
      success: false,
      error: "Method not allowed",
      data: null,
    });
  }

  const { url } = req.query;

  if (!url || typeof url !== "string") {
    return res.status(400).json({
      success: false,
      error: "URL parameter is required",
      data: null,
    });
  }

  try {
    // Fetch the HTML content
    const response = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; dLogos/1.0; +https://dlogos.xyz)",
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch URL: ${response.status}`);
    }

    const html = await response.text();

    // Parse OG tags
    const metadata: OgMetadata = {};

    // Extract og:image
    const imageMatch = html.match(/<meta\s+property=["']og:image["']\s+content=["']([^"']+)["']/i);
    if (imageMatch) {
      metadata.image = imageMatch[1];
    }

    // Extract og:title
    const titleMatch = html.match(/<meta\s+property=["']og:title["']\s+content=["']([^"']+)["']/i);
    if (titleMatch) {
      metadata.title = titleMatch[1];
    }

    // Extract og:description
    const descMatch = html.match(/<meta\s+property=["']og:description["']\s+content=["']([^"']+)["']/i);
    if (descMatch) {
      metadata.description = descMatch[1];
    }

    // Extract og:site_name
    const siteMatch = html.match(/<meta\s+property=["']og:site_name["']\s+content=["']([^"']+)["']/i);
    if (siteMatch) {
      metadata.siteName = siteMatch[1];
    }

    // Extract og:url
    const urlMatch = html.match(/<meta\s+property=["']og:url["']\s+content=["']([^"']+)["']/i);
    if (urlMatch) {
      metadata.url = urlMatch[1];
    }

    // Fallback to favicon if no OG image
    if (!metadata.image) {
      const urlObj = new URL(url);
      metadata.image = `https://www.google.com/s2/favicons?domain=${urlObj.hostname}&sz=128`;
    }

    return res.status(200).json({
      success: true,
      error: null,
      data: metadata,
    });
  } catch (error) {
    console.error("Error fetching OG metadata:", error);
    
    // Fallback response with favicon
    const urlObj = new URL(url);
    return res.status(200).json({
      success: true,
      error: null,
      data: {
        image: `https://www.google.com/s2/favicons?domain=${urlObj.hostname}&sz=128`,
        siteName: urlObj.hostname,
      },
    });
  }
}

