import { NextApiRequest, NextApiResponse } from "next";

/**
 * Proxy endpoint for Reddit oEmbed to avoid CORS issues
 * GET /api/v2/oembed/reddit?url=<reddit_post_url>
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { url } = req.query;

  if (!url || typeof url !== "string") {
    return res.status(400).json({ error: "URL parameter is required" });
  }

  // Validate it's a Reddit URL
  if (!url.includes("reddit.com") && !url.includes("redd.it")) {
    return res.status(400).json({ error: "Invalid Reddit URL" });
  }

  try {
    const oembedUrl = `https://www.reddit.com/oembed?url=${encodeURIComponent(url)}`;

    const response = await fetch(oembedUrl, {
      headers: {
        "User-Agent": "dLogos/1.0",
      },
    });

    if (!response.ok) {
      return res.status(response.status).json({ error: "Failed to fetch Reddit embed" });
    }

    const data = await response.json();

    // Cache for 1 hour
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=7200");

    return res.status(200).json(data);
  } catch (error) {
    console.error("Reddit oEmbed error:", error);
    return res.status(500).json({ error: "Failed to fetch Reddit embed" });
  }
}
