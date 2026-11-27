import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { z } from "zod";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity, withPublicReadApi } from "@/utils/apiSecurity";
import { formatTwitterHandle } from "@/utils/utils";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import OpenAI from "openai";

// ============================================================================
// Guest Research Dossier API
// GET: Retrieve existing research dossier (public)
// POST: Generate new research dossier using GPT-5 with web search (admin only)
// ============================================================================

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// Set max duration for GPT-5 with web search (can take time)
export const config = {
  maxDuration: 240, // 4 minutes
};

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
});

// Dossier interfaces
interface ContrarianIdea {
  idea: string;
  context: string;
  source_url?: string;
}

interface KeyMoment {
  timestamp?: string;
  description: string;
}

interface BestContent {
  title: string;
  url: string;
  type: "interview" | "talk" | "podcast" | "video" | "article";
  key_moments: KeyMoment[];
  why_notable: string;
}

interface UnderappreciatedWork {
  title: string;
  description: string;
  url?: string;
  why_underappreciated: string;
}

interface PotentialQuestion {
  question: string;
  why_unlocks_new_territory: string;
}

interface Differentiation {
  obvious_choice: string;
  what_makes_them_different: string;
  unique_angle: string;
}

interface GuestResearchDossier {
  id: string;
  podcast_id: string;
  x_handle: string;
  contrarian_ideas: ContrarianIdea[];
  best_content: BestContent[];
  underappreciated_work: UnderappreciatedWork[];
  potential_questions: PotentialQuestion[];
  differentiation: Differentiation | null;
  generated_at: string | null;
  generated_by: string | null;
  model_used: string | null;
  created_at: string;
  updated_at: string;
}

function buildResearchPrompt(
  guestName: string,
  xHandle: string,
  podcastName: string,
  fields?: string[]
): string {
  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const fieldsContext = fields && fields.length > 0
    ? `KNOWN EXPERTISE AREAS: ${fields.join(", ")}`
    : "";

  return `You are a podcast research assistant helping prepare for an interview.

TODAY'S DATE: ${today}

GUEST: ${guestName} (@${xHandle})
PODCAST: ${podcastName}
${fieldsContext}

TASK: Search the web comprehensively for everything a podcast host needs to prepare an excellent interview with this guest.

Generate a detailed research dossier with the following sections:

## 1. THREE MOST INTERESTING/CONTRARIAN IDEAS
Find their most provocative or unique positions. What do they believe that most experts disagree with? What makes their thinking distinctive?

## 2. BEST EXISTING INTERVIEWS/TALKS
Search for their best podcast appearances, conference talks, and interviews. For each:
- Include the title, URL, and platform
- Provide 2-3 specific timestamps with what is discussed at each moment (estimate based on typical interview flow if not explicitly stated, format as "MM:SS" or "H:MM:SS")
- Explain why this content is notable

## 3. RECENT UNDERAPPRECIATED WORK
What have they done recently that has not gotten enough attention? New papers, projects, companies, writings?

## 4. FIVE POTENTIAL QUESTIONS THAT UNLOCK NEW TERRITORY
What questions would get them to say something they have not said before? Each question should:
- Push beyond their typical talking points
- Connect to current events or recent developments
- Have potential to create a memorable clip

## 5. WHAT MAKES THEM DIFFERENT FROM THE OBVIOUS CHOICE
Who is the "obvious" expert people would book for this topic? What makes THIS guest different and potentially better?

REQUIREMENTS:
- Base everything on REAL, current information from web search
- Include actual URLs to real content
- Include specific timestamps where possible (format: "23:45" or "1:23:45")
- Be specific with facts, dates, and context
- NO em dashes, use commas or periods instead
- Focus on actionable intel for the host

Return ONLY a valid JSON object with this exact structure (no markdown code blocks, no extra text):
{
  "contrarian_ideas": [
    {
      "idea": "The core contrarian position",
      "context": "Why this is contrarian and the evidence",
      "source_url": "URL to source if available"
    }
  ],
  "best_content": [
    {
      "title": "Interview/talk title",
      "url": "URL to the content",
      "type": "interview|talk|podcast|video|article",
      "key_moments": [
        {
          "timestamp": "23:45",
          "description": "What is discussed at this moment"
        }
      ],
      "why_notable": "Why this content is worth watching/listening"
    }
  ],
  "underappreciated_work": [
    {
      "title": "Work title",
      "description": "What it is",
      "url": "URL if available",
      "why_underappreciated": "Why it deserves more attention"
    }
  ],
  "potential_questions": [
    {
      "question": "The question to ask",
      "why_unlocks_new_territory": "Why this question would elicit new insights"
    }
  ],
  "differentiation": {
    "obvious_choice": "Who the obvious expert is for this topic",
    "what_makes_them_different": "How this guest differs from the obvious choice",
    "unique_angle": "The unique perspective they bring"
  }
}`;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  const { method } = req;

  // Validate query parameters
  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { id: podcastId, xHandle } = queryResult.data;
  const normalizedHandle = formatTwitterHandle(xHandle)!;

  const supabase = createBackendSupabaseClient(req);

  // GET: Retrieve existing research
  if (method === "GET") {
    const securityCheck = await withPublicReadApi(req, res, {
      allowedMethods: ["GET", "OPTIONS"],
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
      return;

    try {
      const { data: research, error } = await supabase
        .from("podcast_nomination_research")
        .select("*")
        .eq("podcast_id", podcastId)
        .ilike("x_handle", normalizedHandle)
        .single();

      if (error && error.code !== "PGRST116") {
        console.error("Error fetching research:", error);
        return res
          .status(500)
          .json(errorResponse("fetch_research_failed", "Couldn't fetch research. Please try again."));
      }

      // Return null if no research exists
      if (!research) {
        return res.status(200).json(successResponse(null));
      }

      const response: GuestResearchDossier = {
        id: research.id,
        podcast_id: research.podcast_id,
        x_handle: research.x_handle,
        contrarian_ideas: research.contrarian_ideas || [],
        best_content: research.best_content || [],
        underappreciated_work: research.underappreciated_work || [],
        potential_questions: research.potential_questions || [],
        differentiation: research.differentiation || null,
        generated_at: research.generated_at,
        generated_by: research.generated_by,
        model_used: research.model_used,
        created_at: research.created_at,
        updated_at: research.updated_at,
      };

      return res.status(200).json(successResponse(response));
    } catch (error) {
      console.error("Research GET error:", error);
      return res.status(500).json(errorResponse("Internal server error"));
    }
  }

  // POST: Generate new research
  if (method === "POST") {
    const securityCheck = await withApiSecurity(req, res, {
      allowedMethods: ["POST", "OPTIONS"],
      rateLimit: { maxRequests: 10, windowMs: 60000 }, // 10 requests per minute
    });
    if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
      return;

    try {
      // Resolve the URL identifier (profile slug or x_handle) to an EXISTING
      // profile and write its canonical handle. Never write the raw segment —
      // unknown handles auto-create bogus reserved profiles via the sync triggers.
      const nomineeProfile = await resolveNomineeIdentifier(xHandle);
      if (!nomineeProfile) {
        return res.status(404).json(errorResponse(`No speaker profile found for "${xHandle}"`));
      }
      const canonicalHandle = nomineeProfile.x_handle;
      if (!canonicalHandle) {
        return res.status(400).json(
          errorResponse("This speaker has no X handle; research is handle-keyed and not yet supported for X-less profiles")
        );
      }

      // Get the current user
      const {
        data: { user },
      } = await supabase.auth.getUser();

      // Fetch podcast info
      const { data: podcast, error: podcastError } = await supabase
        .from("podcasts")
        .select("id, name, slug")
        .eq("id", podcastId)
        .single();

      if (podcastError || !podcast) {
        return res.status(404).json(errorResponse("Podcast not found"));
      }

      // Fetch nominee info
      const { data: nomination, error: nomError } = await supabase
        .from("podcast_nominations")
        .select(`
          x_handle,
          profiles!podcast_nominations_nominee_id_fkey (
            first_name,
            last_name,
            x_handle,
            fields
          )
        `)
        .eq("podcast_id", podcastId)
        .ilike("x_handle", canonicalHandle)
        .single();

      let guestName = canonicalHandle;
      let fields: string[] = [];

      if (nomination) {
        const profile = nomination.profiles as { first_name?: string; last_name?: string; x_handle?: string; fields?: string[] } | null;
        if (profile) {
          if (profile.first_name || profile.last_name) {
            guestName = `${profile.first_name || ""} ${profile.last_name || ""}`.trim();
          }
          fields = profile.fields || [];
        }
      }

      // Build the prompt
      const prompt = buildResearchPrompt(guestName, canonicalHandle, podcast.name, fields);

      // Call GPT-5 with web search
      const response = await openai.responses.create({
        model: "gpt-5",
        reasoning: { effort: "medium" },
        tools: [{ type: "web_search" }],
        tool_choice: "auto",
        input: prompt,
      });

      const content = response.output_text;
      if (!content) {
        throw new Error("No content received from OpenAI");
      }

      // Extract JSON from the response
      let jsonContent = content.trim();

      // Remove markdown code block if present
      if (jsonContent.startsWith("```json")) {
        jsonContent = jsonContent.replace(/^```json\s*/i, "").replace(/\s*```$/, "");
      } else if (jsonContent.startsWith("```")) {
        jsonContent = jsonContent.replace(/^```\s*/, "").replace(/\s*```$/, "");
      }

      // Parse the JSON
      let parsed;
      try {
        parsed = JSON.parse(jsonContent);
      } catch (parseError) {
        console.error("Failed to parse GPT response:", jsonContent);
        throw new Error("Failed to parse research response");
      }

      // Prepare data for storage
      const researchData = {
        podcast_id: podcastId,
        x_handle: canonicalHandle,
        contrarian_ideas: parsed.contrarian_ideas || [],
        best_content: parsed.best_content || [],
        underappreciated_work: parsed.underappreciated_work || [],
        potential_questions: parsed.potential_questions || [],
        differentiation: parsed.differentiation || null,
        raw_response: content,
        generated_at: new Date().toISOString(),
        generated_by: user?.id || null,
        model_used: "gpt-5",
        updated_at: new Date().toISOString(),
      };

      // Upsert the research
      const { data, error } = await supabase
        .from("podcast_nomination_research")
        .upsert(researchData, {
          onConflict: "podcast_id,x_handle",
        })
        .select()
        .single();

      if (error) {
        console.error("Error upserting research:", error);
        return res
          .status(500)
          .json(errorResponse("save_research_failed", "Couldn't save research. Please try again."));
      }

      const responseData: GuestResearchDossier = {
        id: data.id,
        podcast_id: data.podcast_id,
        x_handle: data.x_handle,
        contrarian_ideas: data.contrarian_ideas || [],
        best_content: data.best_content || [],
        underappreciated_work: data.underappreciated_work || [],
        potential_questions: data.potential_questions || [],
        differentiation: data.differentiation || null,
        generated_at: data.generated_at,
        generated_by: data.generated_by,
        model_used: data.model_used,
        created_at: data.created_at,
        updated_at: data.updated_at,
      };

      return res.status(200).json(successResponse(responseData));
    } catch (error) {
      console.error("Research POST error:", error);
      return res.status(500).json(
        errorResponse("research_generate_failed", "Couldn't generate research. Please try again.")
      );
    }
  }

  return res.status(405).json(errorResponse("Method not allowed"));
}
