// DEPRECATED (architecture v2, 2026-10-12), retired 2026-10-14: unserved; /api/v2/image-proxy 404s. It fetched any URL it was given (no host allowlist: SSRF) and echoed raw error text. next/image renders every https host through remotePatterns; stored /api/v2/image-proxy?url= values are unwrapped on read (unwrapProxiedImage, lib/images/renderable.ts). Never serve it again as it is. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { createHash } from "crypto";

const CACHE_DURATION = 60 * 60 * 24 * 30; // 30 days in seconds
const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB - podcast images can be large

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { url } = req.query;

  if (!url || typeof url !== "string") {
    return res.status(400).json({ error: "URL parameter is required" });
  }

  try {
    // Parse and validate URL
    const imageUrl = new URL(url);
    
    // Optional: Check if domain is in whitelist (if you want to be restrictive)
    // if (ALLOWED_DOMAINS.length > 0 && !ALLOWED_DOMAINS.includes(imageUrl.hostname)) {
    //   return res.status(403).json({ error: "Domain not allowed" });
    // }

    // Generate cache key
    const cacheKey = createHash("md5").update(url).digest("hex");

    // Fetch image from source
    const imageResponse = await fetch(url, {
      headers: {
        // UA includes contact URL so upstream hosts that require it
        // (e.g. upload.wikimedia.org under Wikimedia's UA policy) accept us.
        "User-Agent": "dLogos/1.0 (+https://dlogos.xyz)",
      },
      signal: AbortSignal.timeout(10000), // 10 second timeout
    });

    if (!imageResponse.ok) {
      console.error(`Failed to fetch image: ${url}, status: ${imageResponse.status}`);
      return res.status(imageResponse.status).json({ 
        error: `Failed to fetch image: ${imageResponse.statusText}` 
      });
    }

    // Check content type
    const contentType = imageResponse.headers.get("content-type");
    if (!contentType?.startsWith("image/")) {
      return res.status(400).json({ error: "URL does not point to an image" });
    }

    // Check size
    const contentLength = imageResponse.headers.get("content-length");
    if (contentLength && parseInt(contentLength) > MAX_IMAGE_SIZE) {
      const sizeMB = (parseInt(contentLength) / (1024 * 1024)).toFixed(2);
      const maxSizeMB = (MAX_IMAGE_SIZE / (1024 * 1024)).toFixed(0);
      console.error(`Image too large: ${sizeMB}MB (max: ${maxSizeMB}MB) - ${url}`);
      return res.status(413).json({ 
        error: `Image too large: ${sizeMB}MB (maximum allowed: ${maxSizeMB}MB)` 
      });
    }

    // Get image buffer
    const imageBuffer = await imageResponse.arrayBuffer();

    // Set cache and CORS headers
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", `public, max-age=${CACHE_DURATION}, immutable`);
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("X-Cache-Key", cacheKey);
    
    // Optional: Add CDN caching headers
    res.setHeader("CDN-Cache-Control", `public, max-age=${CACHE_DURATION}`);
    res.setHeader("Cloudflare-CDN-Cache-Control", `public, max-age=${CACHE_DURATION}`);

    // Send image
    return res.send(Buffer.from(imageBuffer));

  } catch (error) {
    console.error("Image proxy error:", error);
    
    if (error instanceof TypeError && error.message.includes("Invalid URL")) {
      return res.status(400).json({ error: "Invalid URL format" });
    }
    
    return res.status(500).json({ 
      error: "Failed to proxy image",
      details: error instanceof Error ? error.message : "Unknown error"
    });
  }
}

export const config = {
  api: {
    responseLimit: "15mb", // Allow some overhead for large podcast images
  },
}; 

