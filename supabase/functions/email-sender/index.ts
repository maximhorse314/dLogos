import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import { renderScheduleEmail } from "./_templates/ScheduleEmail.ts";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

// Initialize Resend client
const resend = new Resend(Deno.env.get("RESEND_API_KEY")!);

// How many messages to process per execution
const BATCH_SIZE = 10;

type Message = {
  petition_id: string;
  title: string;
  scheduled_at: string;
  location: string;
  url: string;
  speakers: {
    name: string
  }[];
  recipients: {
    email: string;
    name: string;
  }[];
  rescheduling: boolean;
};

type EmailRequest = {
  to: string;
  subject: string;
  html: string;
};

async function sendBatchEmail(emailDataBatch: EmailRequest[]) {
  const emailRequests = emailDataBatch.map(emailData => {
    const { to, subject, html } = emailData;
    return {
      from: "dLogos <no-reply@updates.dlogos.xyz>",
      to,
      subject,
      html,
    };
  });

  return await resend.batch.send(emailRequests);
}

Deno.serve(async (req: Request) => {
  const processedMessages = [];
  const errors = [];

  try {
    // Process up to BATCH_SIZE messages
    for (let i = 0; i < BATCH_SIZE; i++) {
      try {
        // Read a message with 30-second visibility timeout
        const { data: messages, error } = await supabase
          .schema("pgmq_public")
          .rpc("read", {
            queue_name: "email_queue",
            sleep_seconds: 30,
            n: 1,
          });

        if (error) {
          throw new Error(`Queue read error: ${error.message}`);
        }

        if (!messages || messages.length === 0) break;

        // Process the message
        console.log(`Processing message: ${JSON.stringify(messages[0])}`);

        // Parse message content
        const messageData: Message = messages[0].message;

        const msgId = messages[0].msg_id;

        // Format the scheduled date
        const scheduledDate = new Date(messageData.scheduled_at);
        const formattedDate = scheduledDate.toLocaleDateString("en-US", {
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
        });

        const timeFormat = scheduledDate.toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        });

        // Get 3-digit timezone code instead of full name
        const timeZoneCode = scheduledDate
          .toLocaleTimeString("en-US", { timeZoneName: "short" })
          .split(" ")
          .pop() || "";

        const formattedTime = `${timeFormat} ${timeZoneCode} (${scheduledDate.toUTCString().slice(17, 22)} UTC)`;

        // Create subject with speaker names if available
        let emailSubject = "🔥 A conversation has been scheduled!";
        if (messageData.speakers && messageData.speakers.length > 0) {
          // Get speaker names
          const speakerNames = messageData.speakers.map((speaker: any) => {
            return speaker.name || "Anonymous";
          });

          // Format the subject with speaker names
          if (speakerNames.length === 1) {
            emailSubject = `🔥 ${speakerNames[0]} has scheduled time to talk!`;
          } else if (speakerNames.length === 2) {
            emailSubject = `🔥 ${speakerNames[0]} & ${speakerNames[1]} have scheduled time to talk!`;
          } else if (speakerNames.length > 2) {
            const lastSpeaker = speakerNames.pop();
            emailSubject = `🔥 ${speakerNames.join(", ")} & ${lastSpeaker} have scheduled time to talk!`;
          }
        }

        const html: string = renderScheduleEmail({
          recipientName: "__recipient__name__",
          petitionTitle: messageData.title,
          eventDate: messageData.scheduled_at,
          formattedDate,
          formattedTime,
          location: messageData.location || "Online",
          petitionUrl: messageData.url,
        });

        // Create email requests for each recipient
        const emailBatchData = messageData.recipients.map((recipient) => ({
          to: recipient.email,
          subject: emailSubject,
          html: html.replace("__recipient__name__", recipient.name),
        }));

        try {
          // Send batch of emails for this specific message
          const { data: batchResults } = await sendBatchEmail(emailBatchData);
          const sentCount = Array.isArray(batchResults) ? batchResults.length : 1;
          console.log(`Sent batch of ${sentCount} emails for petition ${messageData.petition_id}`);

          // Delete message from queue after successful processing
          const { error: deleteError } = await supabase
            .schema("pgmq_public")
            .rpc("delete", {
              queue_name: "email_queue",
              message_id: msgId,
            });

          if (deleteError) {
            console.error(`Failed to delete message ${msgId}: ${deleteError.message}`);
            errors.push(`Delete error for message ${msgId}: ${deleteError.message}`);
          } else {
            // Track successfully processed message
            processedMessages.push({
              id: msgId,
              petition_id: messageData.petition_id,
              emails_sent: sentCount
            });
          }
        } catch (batchErr) {
          // Handle batch send error but still try to delete the message
          const errorMessage = (batchErr as Error).message;
          console.error(`Error sending emails for petition ${messageData.petition_id}: ${errorMessage}`);
          errors.push(`Email batch error: ${errorMessage}`);

          // Try to delete the message to avoid reprocessing
          try {
            await supabase
              .schema("pgmq_public")
              .rpc("delete", {
                queue_name: "email_queue",
                message_id: msgId,
              });
          } catch (deleteErr) {
            console.error(`Failed to delete message ${msgId} after batch error: ${(deleteErr as Error).message}`);
          }
        }
      } catch (err) {
        const errorMessage = (err as Error).message;
        console.error(`Error processing message at index ${i}: ${errorMessage}`);
        errors.push(errorMessage);
        // Message will return to queue after visibility timeout
      }
    }
  } catch (outerErr) {
    console.error(`Fatal error in message processing: ${(outerErr as Error).message}`);
    return new Response(JSON.stringify({
      success: false,
      error: (outerErr as Error).message,
      data: null
    }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }

  return new Response(JSON.stringify({
    success: true,
    error: null,
    data: {
      processed: processedMessages.length,
      messages: processedMessages,
      errors: errors.length > 0 ? errors : null
    }
  }), {
    status: 200,
    headers: { "Content-Type": "application/json" }
  });
});
