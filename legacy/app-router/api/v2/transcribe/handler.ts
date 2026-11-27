import type { NextApiRequest, NextApiResponse } from "next";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import formidable from "formidable";
import fs from "fs";

// Disable body parsing so formidable can handle multipart uploads
export const config = {
  api: {
    bodyParser: false,
  },
};

async function transcribeWithWhisper(audioBuffer: Buffer): Promise<{ text: string; word_count: number }> {
  const CF_ACCOUNT_ID = process.env.CF_ACCOUNT_ID;
  const CF_API_TOKEN = process.env.CF_API_TOKEN;

  if (!CF_ACCOUNT_ID || !CF_API_TOKEN) {
    throw new Error("Cloudflare Workers AI credentials not configured");
  }

  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/ai/run/@cf/openai/whisper`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${CF_API_TOKEN}`,
        "Content-Type": "application/octet-stream",
      },
      body: audioBuffer as unknown as BodyInit,
    }
  );

  const result = await response.json();
  console.log("CF Whisper response:", response.status, JSON.stringify(result));

  if (!response.ok) {
    throw new Error(`Transcription failed: ${response.status} - ${result?.errors?.[0]?.message || "Unknown error"}`);
  }

  return {
    text: result.result?.text || "",
    word_count: result.result?.word_count || 0,
  };
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 5, windowMs: 60000 },
  });

  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success)
    return;

  if (req.method !== "POST") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  try {
    const form = formidable({
      maxFileSize: 100 * 1024 * 1024, // 100MB for up to 5 min recordings
      maxFiles: 1,
    });

    const [_fields, files] = await form.parse(req);

    const audioFile = files.audio?.[0];
    if (!audioFile) {
      return res.status(400).json(errorResponse("No audio file provided. Send as 'audio' field."));
    }

    const audioBuffer = fs.readFileSync(audioFile.filepath);
    console.log(`Transcribe: file=${audioFile.originalFilename}, size=${audioBuffer.length}, type=${audioFile.mimetype}`);

    const result = await transcribeWithWhisper(audioBuffer);

    // Clean up temp file
    try {
      fs.unlinkSync(audioFile.filepath);
    } catch {
      // Ignore cleanup errors
    }

    return res.status(200).json(
      successResponse({
        text: result.text,
        word_count: result.word_count,
      })
    );
  } catch (error) {
    console.error("Transcription error:", error);
    return res.status(500).json(
      errorResponse("transcription_failed", "Transcription failed. Please try again.")
    );
  }
}
