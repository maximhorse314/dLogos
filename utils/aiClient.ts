import { OpenAI } from "openai";

/**
 * Fetch deep research information about a person using AI
 * @param xHandle Twitter handle of the person (without @)
 * @returns Research information object or null if unable to fetch
 */
export async function fetchResearchInfo(xHandle: string): Promise<any | null> {
  try {
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      console.error("OpenAI API key not configured");
      return null;
    }

    const client = new OpenAI({
      apiKey: apiKey,
    });

    const completion = await client.chat.completions.create({
      model: "gpt-4o",
      messages: [
        {
          role: "system",
          content: "You are a research assistant that provides deep insights about public figures. Your response MUST be a valid JSON object with the EXACT schema specified by the user. Include all required fields and ensure URLs are provided for every item where requested. If information is not available, use null values but maintain the schema structure. Do not include any explanatory text outside the JSON structure."
        },
        {
          role: "user",
          content: `Provide comprehensive research about the person with Twitter handle @${xHandle}. Your response MUST be a valid JSON object with the following structure:

          {
            "background": string,
            "notable_work": [
              {
                "title": string,
                "description": string,
                "date": string,
                "url": string
              }
            ],
            "content_created": [
              {
                "type": string,
                "title": string,
                "description": string,
                "date": string,
                "url": string
              }
            ],
            "podcast_appearances": [
              {
                "podcast_name": string,
                "episode_title": string,
                "description": string,
                "date": string,
                "url": string
              }
            ],
            "videos": [
              {
                "platform": string,
                "title": string,
                "description": string,
                "date": string,
                "url": string
              }
            ],
            "social_media_presence": [
              {
                "platform": string,
                "username": string,
                "url": string,
                "follower_count": number
              }
            ],
            "recent_work": [
              {
                "title": string,
                "description": string,
                "date": string,
                "url": string
              }
            ]
          }

          Important notes:
          1. Every entry MUST include URLs where specified. If information is not available, use null but maintain the structure.
          2. For each array field (videos, notable_work, content_created, podcast_appearances, social_media_presence, recent_work), provide 4-6 items whenever possible.
          3. If the exact number of items cannot be found for a category, include as many as you can find with accurate information.
          4. Search for the most recent and up-to-date content available. Focus on finding the latest work, appearances, and publications.
          5. Ensure all URLs are accurate, valid, and directly link to the specified content. Double check that URLs are correctly formatted and accessible.
          6. For videos and podcast appearances, prioritize content from the last 1-2 years when available.`
        }
      ],
      response_format: { type: "json_object" }
    });

    // Extract the content from the AI response
    if (completion.choices && completion.choices.length > 0) {
      try {
        const content = completion.choices[0].message.content;
        if (!content) return null;

        // Parse the JSON response
        return JSON.parse(content);
      } catch (parseError) {
        console.error("Error parsing AI API response:", parseError);
        // Return the raw text if we can't parse JSON
        return {
          raw_content: completion.choices[0].message.content
        };
      }
    }

    return null;
  } catch (error) {
    console.error("Error fetching research information:", error);
    return null;
  }
}

/**
 * Fetch recent dialogues and conversations featuring a person
 * @param xHandle Twitter handle of the person (without @)
 * @param personName Full name of the person for context
 * @returns Array of recent dialogues or empty array if unable to fetch
 */
export async function fetchRecentDialogues(xHandle: string, personName: string): Promise<any[]> {
  try {
    const apiKey = process.env.GROK_API_KEY;

    if (!apiKey) {
      console.error("Grok API key not configured");
      return [];
    }

    const client = new OpenAI({
      apiKey: apiKey,
      baseURL: "https://api.x.ai/v1",
    });

    const completion = await client.chat.completions.create({
      model: "grok-4",
      messages: [
        {
          role: "user",
          content: `Use live search to find the latest dialogues and debates that ${personName} (@${xHandle}) has participated in. Search for recent YouTube videos, podcast episodes, and interviews featuring this person.

          INSTRUCTIONS FOR LIVE SEARCH:
          1. Search for "${personName} interview" on YouTube and web
          2. Search for "${personName} podcast" on YouTube and web  
          3. Search for recent appearances by ${personName} on popular shows
          4. Verify each URL exists and is accessible before including it
          5. Use search results to get exact video IDs and real thumbnail URLs

          Format the verified results as a JSON array with this EXACT structure:

          [
            {
              "title": string,
              "url": string,
              "hook": string,
              "thumbnail": string,
              "date": string,
              "source": string
            }
          ]

          Requirements:
          - Find 4-8 REAL conversations from your live search results
          - Only include content that actually exists and is verifiable through search
          - For YouTube videos, use real video IDs from search: "https://img.youtube.com/vi/{REAL_VIDEO_ID}/0.jpg"
          - For podcasts without video, use: "https://via.placeholder.com/480x360/4ECDC4/FFFFFF?text=Podcast"
          - Create engaging 5-10 word hooks that capture the conversation essence
          - Include creation date in YYYY-MM-DD format
          - Add source field indicating where you found this (e.g., "YouTube", "Spotify", "Apple Podcasts")
          - Focus on content from the last 2 years when possible

          CRITICAL: Use your live search capabilities to verify every URL and only return real, existing content. Do not fabricate or guess any URLs or video IDs.`
        }
      ],
      search_parameters: {
        mode: "on",
        sources: [
          { "type": "web" },
          { "type": "x" }
        ],
        max_search_results: 20,
        return_citations: true
      }
    } as any);

    // Log the full response for debugging
    console.log("Grok API Response:", JSON.stringify(completion, null, 2));

    if (completion.choices && completion.choices.length > 0) {
      try {
        const content = completion.choices[0].message.content;
        console.log("Raw content from Grok:", content);
        
        if (!content) return [];

        const parsed = JSON.parse(content);
        console.log("Parsed dialogues:", parsed);
        
        // Handle if the AI returns an object with an array property or directly an array
        if (Array.isArray(parsed)) {
          return parsed;
        } else if (parsed.dialogues && Array.isArray(parsed.dialogues)) {
          return parsed.dialogues;
        } else if (parsed.conversations && Array.isArray(parsed.conversations)) {
          return parsed.conversations;
        } else {
          // Try to extract any array from the object
          const values = Object.values(parsed);
          const arrayValue = values.find(value => Array.isArray(value));
          return arrayValue as any[] || [];
        }
      } catch (parseError) {
        console.error("Error parsing AI dialogues response:", parseError);
        return [];
      }
    }

    return [];
  } catch (error) {
    console.error("Error fetching recent dialogues:", error);
    return [];
  }
}

// /**
//  * Get a response from OpenAI with web search capability using Responses API
//  * @param prompt User's input prompt/question
//  * @param instructions Optional system instructions for the model
//  * @returns Response text or null if unable to fetch
//  */
// export async function getResponseWithWebSearch(
//   prompt: string,
//   instructions: string = 'You are a helpful assistant that provides information with the help of web search when needed.'
// ): Promise<string | null> {
//   try {
//     const apiKey = process.env.OPENAI_API_KEY;

//     if (!apiKey) {
//       console.error("OpenAI API key not configured");
//       return null;
//     }

//     const client = new OpenAI({
//       apiKey: apiKey,
//     });

//     // Using responses API with web search
//     const response = await client.responses.create({
//       model: 'gpt-4o',
//       instructions: instructions,
//       input: prompt,
//       tools: [{ type: "web_search_preview" }]
//     });

//     return response.output_text;
//   } catch (error) {
//     console.error("Error getting response with web search:", error);
//     return null;
//   }
// } 
