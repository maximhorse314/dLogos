import { NextApiRequest, NextApiResponse } from "next";
import { parse } from "node-html-parser";

interface PodcastMetadata {
  name: string;
  description: string;
  image_url: string;
  author_name: string;
  author_email: string;
  website_url: string;
  categories: string[];
  language: string;
  total_episodes_count: number;
  itunes_id: number | null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      error: "Method Not Allowed",
      data: null
    });
  }

  try {
    const { rss_url } = req.body;

    if (!rss_url || typeof rss_url !== "string") {
      return res.status(400).json({
        success: false,
        error: "RSS URL is required",
        data: null
      });
    }

    // Validate URL format
    let url: URL;
    try {
      url = new URL(rss_url);
    } catch {
      return res.status(400).json({
        success: false,
        error: "Invalid RSS URL format",
        data: null
      });
    }

    // Fetch RSS feed with timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout
    
    const response = await fetch(rss_url, {
      headers: {
        "User-Agent": "dLogos-RSS-Parser/1.0",
        "Accept": "application/rss+xml, application/xml, text/xml, application/atom+xml",
      },
      signal: controller.signal,
    });
    
    clearTimeout(timeoutId);

    if (!response.ok) {
      return res.status(400).json({
        success: false,
        error: `Failed to fetch RSS feed: ${response.status} ${response.statusText}`,
        data: null
      });
    }

    const rssContent = await response.text();

    // Parse RSS/XML content
    const root = parse(rssContent, {
      lowerCaseTagName: false,
      parseNoneClosedTags: true,
    });

    // Try to find the channel element (RSS) or feed element (Atom)
    let channel = root.querySelector("channel");
    const isAtom = !channel;
    
    if (isAtom) {
      channel = root.querySelector("feed");
    }

    if (!channel) {
      return res.status(400).json({
        success: false,
        error: "Invalid RSS/Atom feed format",
        data: null
      });
    }

    // Extract metadata based on feed type
    const metadata: Partial<PodcastMetadata> = {};

    if (isAtom) {
      // Atom feed parsing
      metadata.name = channel.querySelector("title")?.text?.trim() || "";
      metadata.description = channel.querySelector("summary")?.text?.trim() || 
                           channel.querySelector("subtitle")?.text?.trim() || "";
      metadata.website_url = channel.querySelector("link[rel=\"alternate\"]")?.getAttribute("href") || 
                           channel.querySelector("link")?.getAttribute("href") || "";
      
      // Author info
      const author = channel.querySelector("author");
      if (author) {
        metadata.author_name = author.querySelector("name")?.text?.trim() || "";
        metadata.author_email = author.querySelector("email")?.text?.trim() || "";
      }

      // Count episodes
      metadata.total_episodes_count = channel.querySelectorAll("entry").length;

    } else {
      // RSS feed parsing
      metadata.name = channel.querySelector("title")?.text?.trim() || "";
      metadata.description = channel.querySelector("description")?.text?.trim() || "";
      metadata.website_url = channel.querySelector("link")?.text?.trim() || "";
      metadata.language = channel.querySelector("language")?.text?.trim() || "";

      // Author info
      metadata.author_name = channel.querySelector("managingEditor")?.text?.trim() || 
                           channel.querySelector("webMaster")?.text?.trim() || "";
      
      // Extract email from managingEditor if it contains one
      const managingEditor = metadata.author_name;
      if (managingEditor && managingEditor.includes("@")) {
        const emailMatch = managingEditor.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
        if (emailMatch) {
          metadata.author_email = emailMatch[1];
          // Remove email from name if it was there
          metadata.author_name = managingEditor.replace(emailMatch[0], "").trim().replace(/[()]/g, "").trim();
        }
      }

      // Count episodes
      metadata.total_episodes_count = channel.querySelectorAll("item").length;
    }

    // Extract image (works for both RSS and Atom)
    let imageUrl = "";
    
    // Try iTunes image first
    const itunesImage = channel.querySelector("itunes\\:image");
    if (itunesImage) {
      imageUrl = itunesImage.getAttribute("href") || "";
    }
    
    // Fallback to regular image tag
    if (!imageUrl) {
      const image = channel.querySelector("image");
      if (image) {
        imageUrl = image.querySelector("url")?.text?.trim() || 
                  image.getAttribute("href") || "";
      }
    }

    // Fallback to media:thumbnail or media:content
    if (!imageUrl) {
      const mediaThumbnail = channel.querySelector("media\\:thumbnail") || 
                           channel.querySelector("thumbnail");
      if (mediaThumbnail) {
        imageUrl = mediaThumbnail.getAttribute("url") || "";
      }
    }

    metadata.image_url = imageUrl;

    // Extract categories
    const categories: string[] = [];
    
    // iTunes categories
    const itunesCategories = channel.querySelectorAll("itunes\\:category");
    itunesCategories.forEach(cat => {
      const text = cat.getAttribute("text");
      if (text) {
        categories.push(text);
        // Also add subcategories
        const subCats = cat.querySelectorAll("itunes\\:category");
        subCats.forEach(subCat => {
          const subText = subCat.getAttribute("text");
          if (subText && !categories.includes(subText)) {
            categories.push(subText);
          }
        });
      }
    });

    // Regular categories
    const regularCategories = channel.querySelectorAll("category");
    regularCategories.forEach(cat => {
      const text = cat.text?.trim();
      if (text && !categories.includes(text)) {
        categories.push(text);
      }
    });

    metadata.categories = categories;

    // Extract iTunes ID from various sources
    let itunesId = null;
    
    // Check for iTunes ID in the RSS feed itself
    const itunesIdElement = channel.querySelector("itunes\\:id");
    if (itunesIdElement) {
      itunesId = parseInt(itunesIdElement.text?.trim() || "");
    }
    
    // If not found, try to extract from iTunes links
    if (!itunesId) {
      const links = [
        metadata.website_url,
        ...channel.querySelectorAll("link").map(link => link.text?.trim() || link.getAttribute("href")),
        ...channel.querySelectorAll("atom\\:link").map(link => link.getAttribute("href")),
      ].filter(Boolean);
      
      for (const link of links) {
        if (link && typeof link === "string") {
          // Match iTunes podcast URLs: https://podcasts.apple.com/us/podcast/podcast-name/id1234567890
          const itunesMatch = link.match(/podcasts\.apple\.com\/[^\/]+\/podcast\/[^\/]+\/id(\d+)/);
          if (itunesMatch) {
            itunesId = parseInt(itunesMatch[1]);
            break;
          }
          
          // Match older iTunes URLs: https://itunes.apple.com/us/podcast/podcast-name/id1234567890
          const oldItunesMatch = link.match(/itunes\.apple\.com\/[^\/]+\/podcast\/[^\/]+\/id(\d+)/);
          if (oldItunesMatch) {
            itunesId = parseInt(oldItunesMatch[1]);
            break;
          }
        }
      }
    }

    // Clean up and validate extracted data
    const cleanMetadata = {
      name: metadata.name || "",
      description: cleanDescription(metadata.description || ""),
      image_url: metadata.image_url || "",
      author_name: metadata.author_name || "",
      author_email: metadata.author_email || "",
      website_url: metadata.website_url || "",
      categories: metadata.categories || [],
      language: metadata.language || "",
      total_episodes_count: metadata.total_episodes_count || 0,
      itunes_id: itunesId,
    };

    return res.status(200).json({
      success: true,
      error: null,
      data: cleanMetadata
    });

  } catch (error) {
    console.error("Error parsing RSS feed:", error);
    
    if (error instanceof Error) {
      // Handle specific error types
      if (error.name === "AbortError") {
        return res.status(408).json({
          success: false,
          error: "Request timeout. The RSS feed took too long to respond.",
          data: null
        });
      }
      
      if (error.message.includes("fetch") || error.message.includes("network")) {
        return res.status(400).json({
          success: false,
          error: "Unable to fetch the RSS feed. Please check the URL and try again.",
          data: null
        });
      }
      
      if (error.message.includes("timeout")) {
        return res.status(408).json({
          success: false,
          error: "Request timeout. The RSS feed took too long to respond.",
          data: null
        });
      }
    }

    return res.status(500).json({
      success: false,
      error: "Failed to parse RSS feed. Please ensure it's a valid podcast RSS feed.",
      data: null
    });
  }
}

// Helper function to clean up description text
function cleanDescription(description: string): string {
  if (!description) return "";
  
  // Remove HTML tags
  const withoutHtml = description.replace(/<[^>]*>/g, "");
  
  // Decode HTML entities
  const decoded = withoutHtml
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
  
  // Trim and limit length
  return decoded.trim().substring(0, 1000);
}
