// DEPRECATED (architecture revision, 2026-10-16): replaced by the Feedback dialog's direct upload (prepareFeedbackAttachments + sendFeedback over services/feedback). Unserved. See docs/features/api/route-ledger.md.
import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withApiSecurity } from "@/utils/apiSecurity";
import formidable, { Fields, Files, File } from "formidable";
import { createClient } from "@supabase/supabase-js";

// Disable body parsing so formidable can handle it
export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  // Apply security for public feedback submissions
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 5, windowMs: 60000 }, // Strict rate limiting for feedback
    cors: {
      enabled: true,
      allowCredentials: false,
      allowedHeaders: ["Content-Type"],
    },
  });
  
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  if (req.method !== "POST") {
    return res.status(405).json(
      errorResponse("Method not allowed")
    );
  }

  try {
    console.log("=== Starting feedback processing ===");
    
    const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
    
    // Parse form data using formidable
    const form = formidable({
      maxFileSize: MAX_FILE_SIZE,
      keepExtensions: true,
    });

    const [fields, files] = await new Promise<[Fields, Files]>((resolve, reject) => {
      form.parse(req, (err, fields, files) => {
        if (err) {
          console.error("Formidable parsing error:", err);
          
          // Check if error is due to file size
          if (err.message && err.message.includes("maxFileSize exceeded")) {
            const sizeInMB = (MAX_FILE_SIZE / (1024 * 1024)).toFixed(0);
            reject(new Error(`File size too large. Maximum file size is ${sizeInMB}MB. Please compress your file or use a smaller image.`));
          } else {
            reject(err);
          }
        } else {
          console.log("Formidable parsed successfully");
          console.log("Fields:", Object.keys(fields));
          console.log("Files:", Object.keys(files));
          resolve([fields, files]);
        }
      });
    });

    // Extract fields
    const rating = parseInt(Array.isArray(fields.rating) ? fields.rating[0] : fields.rating || "5", 10);
    const comment = Array.isArray(fields.comment) ? fields.comment[0] : fields.comment || "";
    const pageUrl = Array.isArray(fields.pageUrl) ? fields.pageUrl[0] : fields.pageUrl || "";
    const userAgent = Array.isArray(fields.userAgent) ? fields.userAgent[0] : fields.userAgent || "";
    const userDetailsStr = Array.isArray(fields.userDetails) ? fields.userDetails[0] : fields.userDetails || null;
    
    let userDetails = null;
    if (userDetailsStr) {
      try {
        userDetails = JSON.parse(userDetailsStr);
      } catch (e) {
        console.error("Failed to parse userDetails:", e);
      }
    }

    // Validate required fields
    if (!comment || comment.trim().length === 0) {
      return res.status(400).json(
        errorResponse("Comment is required")
      );
    }

    if (rating < 1 || rating > 5) {
      return res.status(400).json(
        errorResponse("Rating must be between 1 and 5")
      );
    }

    const supabase = createBackendSupabaseClient(req);
    
    // Create a Supabase client with anon key for storage uploads
    // The bucket should have RLS policies that allow public uploads
    const supabaseStorage = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );

    // Upload files to Supabase storage using native upload
    const fileUrls: string[] = [];
    const uploadedFiles: Array<{ name: string; type: string }> = [];
    
    // Process uploaded files
    const fileEntries = Object.entries(files);
    console.log(`Processing ${fileEntries.length} file fields`);
    
    for (const [fieldName, fileValue] of fileEntries) {
      const fileArray = Array.isArray(fileValue) ? fileValue : [fileValue];
      
      for (const file of fileArray) {
        if (!file) continue;
        
        console.log(`Processing file: ${file.originalFilename}, size: ${file.size}, type: ${file.mimetype}`);
        
        try {
          // Read file using Node.js fs
          const fs = require("fs");
          const fileBuffer = fs.readFileSync(file.filepath);
          
          const fileName = `feedback-${Date.now()}-${Math.random().toString(36).substring(7)}-${file.originalFilename}`;
          console.log(`Uploading to Supabase: ${fileName}`);
          
          // Upload to Supabase Storage
          const { data: uploadData, error: uploadError } = await supabaseStorage
            .storage
            .from("feedback-attachments")
            .upload(fileName, fileBuffer, {
              contentType: file.mimetype || "application/octet-stream",
              upsert: false
            });

          if (uploadError) {
            console.error("Supabase upload error:", uploadError);
          } else if (uploadData) {
            console.log("File uploaded successfully:", uploadData.path);
            
            // Get public URL
            const { data: urlData } = supabaseStorage
              .storage
              .from("feedback-attachments")
              .getPublicUrl(fileName);
            
            if (urlData?.publicUrl) {
              fileUrls.push(urlData.publicUrl);
              uploadedFiles.push({
                name: file.originalFilename || "attachment",
                type: file.mimetype || "application/octet-stream"
              });
              console.log(`Public URL: ${urlData.publicUrl}`);
            }
          }
          
          // Clean up temp file
          fs.unlinkSync(file.filepath);
        } catch (uploadError) {
          console.error("Error processing file:", uploadError);
        }
      }
    }
    
    console.log(`Successfully uploaded ${fileUrls.length} files`);

    // Save to database
    try {
      const metadata = {
        pageUrl,
        userAgent,
        timestamp: new Date().toISOString(),
        ip: req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown",
        referer: req.headers.referer || "unknown",
        hasAttachments: fileUrls.length > 0,
        attachmentCount: fileUrls.length,
        attachmentUrls: fileUrls,
      };

      const { data: insertedFeedback, error: insertError } = await supabase
        .from("feedbacks")
        .insert({
          profile_id: userDetails?.userId || null,
          rating,
          comment: comment || null,
          metadata
        })
        .select()
        .single();

      if (insertError) {
        console.error("Error saving feedback to database:", insertError);
      } else {
        console.log("Feedback saved to database with ID:", insertedFeedback.id);
      }
    } catch (dbError) {
      console.error("Database error when saving feedback:", dbError);
    }

    // Get the Slack webhook URL
    const slackWebhookUrl = process.env.SLACK_FEEDBACK_WEBHOOK || process.env.NEXT_PUBLIC_SLACK_FEEDBACK_WEBHOOK;

    if (!slackWebhookUrl) {
      console.warn("Slack webhook URL is not configured");
      return res.status(200).json(
        successResponse({
          message: "Feedback saved to database (Slack not configured)"
        })
      );
    }


    // Get request metadata
    const requestIp = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown";
    const ua = req.headers["user-agent"] || userAgent || "unknown";
    const submitPageUrl = pageUrl || req.headers.referer || "unknown";

    // Create emoji indicator based on rating
    const ratingEmoji = getRatingEmoji(rating);

    // Format user info if available
    const userInfoText = userDetails ? 
      `*User:* ${userDetails.firstName || ""} ${userDetails.lastName || ""} (${userDetails.email || "no email"})` : 
      "*User:* Anonymous";

    // Prepare user sections for formatted message
    const userBlock = userDetails ? 
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: userInfoText
          },
          {
            type: "mrkdwn",
            text: `*User ID:* ${userDetails.userId || "unknown"}`
          }
        ]
      } : 
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: "*User:* Anonymous visitor"
        }
      };

    // Build blocks array
    const blocks: any[] = [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: `${ratingEmoji} New Feedback Received (General)`,
          emoji: true
        }
      },
      userBlock,
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Rating:*\n${rating}/5 ${ratingEmoji}`
          },
          {
            type: "mrkdwn",
            text: `*Time:*\n${new Date().toLocaleString()}`
          }
        ]
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*Comment:*\n${comment || "No comment provided"}`
        }
      },
    ];

    // Add attachment info if present
    if (fileUrls.length > 0) {
      // Separate images from other files
      const imageFiles: Array<{ url: string; name: string; type: string }> = [];
      const otherFiles: Array<{ url: string; name: string }> = [];
      
      fileUrls.forEach((url, index) => {
        const fileName = uploadedFiles[index]?.name || `File ${index + 1}`;
        const fileType = uploadedFiles[index]?.type || "";
        
        if (fileType.startsWith("image/")) {
          imageFiles.push({ url, name: fileName, type: fileType });
        } else {
          otherFiles.push({ url, name: fileName });
        }
      });
      
      // Add image blocks
      imageFiles.forEach(({ url, name }) => {
        blocks.push({
          type: "image",
          image_url: url,
          alt_text: name,
          title: {
            type: "plain_text",
            text: name,
            emoji: true
          }
        });
      });
      
      // Add links for non-image files
      if (otherFiles.length > 0) {
        const attachmentLinks = otherFiles.map(({ url, name }) => {
          return `<${url}|${name}>`;
        }).join("\n");
        
        blocks.push({
          type: "section",
          text: {
            type: "mrkdwn",
            text: `*Other Attachments (${otherFiles.length}):*\n${attachmentLinks}`
          }
        });
      }
    }

    blocks.push(
      {
        type: "divider"
      },
      {
        type: "section",
        fields: [
          {
            type: "mrkdwn",
            text: `*Page:*\n${submitPageUrl}`
          },
          {
            type: "mrkdwn",
            text: `*IP:*\n${typeof requestIp === "string" ? requestIp.split(",")[0] : requestIp}`
          }
        ]
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*User Agent:*\n\`${ua.substring(0, 100)}${ua.length > 100 ? "..." : ""}\``
        }
      }
    );

    const formattedMessage = { blocks };

    console.log("Sending feedback with attachments to Slack");

    try {
      const slackResponse = await fetch(slackWebhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(formattedMessage),
      });

      if (!slackResponse.ok) {
        const responseText = await slackResponse.text();
        console.error(`Slack API error (${slackResponse.status}):`, responseText);
      } else {
        console.log("Successfully sent message to Slack with file links");
      }
    } catch (slackError) {
      console.error("Error sending to Slack:", slackError);
    }

    res.status(200).json(
      successResponse({
        message: "Feedback recorded successfully"
      })
    );
  } catch (error) {
    console.error("=== Error processing feedback ===");
    console.error("Error type:", error instanceof Error ? error.constructor.name : typeof error);
    console.error("Error message:", error instanceof Error ? error.message : String(error));
    console.error("Error stack:", error instanceof Error ? error.stack : "No stack trace");
    
    res.status(500).json(
      errorResponse("feedback_processing_failed", "Couldn't record your feedback. Please try again.")
    );
  }
}

function getRatingEmoji(rating: number): string {
  switch(rating) {
    case 1: return "😡";
    case 2: return "🙁";
    case 3: return "😐";
    case 4: return "🙂";
    case 5: return "😊";
    default: return "⭐";
  }
}
