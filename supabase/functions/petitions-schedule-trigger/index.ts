import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

type Payload = {
  type: "UPDATE";
  table: string;
  schema: string;  
  record: {
    id: string;
    scheduled_at?: string;
    title?: string;
    location?: string;
  };
  old_record: {
    id: string;
    scheduled_at?: string;
  }
};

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

Deno.serve(async (req: Request) => {
  try {
    const payload: Payload = await req.json();

    let shouldProcess = false;
    let rescheduling = false;
    let petitionId: string | undefined;

    if (
      payload.record?.scheduled_at !== payload.old_record?.scheduled_at
    ) {
      shouldProcess = true;
      petitionId = payload.record?.id;

      if (payload.old_record?.scheduled_at) {
        rescheduling = true;
      }
    }

    if (!shouldProcess) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Conditions not met for processing",
          data: null
        }),
        {
          status: 200, // Not an error, just skipping processing
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    if (!petitionId) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "No petition_id found in payload",
          data: null
        }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    // Query signatures and join with profiles
    const { data: signerProfiles, error } = await supabase
      .from("petition_signatures")
      .select(`
        id,
        display_name,
        profiles:signer_id(
          email
        )
      `)
      .eq("petition_id", petitionId)
      .eq("notify_event", true);

    if (error) {
      console.error(`Error fetching signer profiles: ${error.message}`);
      return new Response(
        JSON.stringify({
          success: false,
          error: error.message,
          data: null
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    // Query speakers
    const { data: speakers, error: speakersError } = await supabase
      .from("petition_speakers")
      .select("name")
      .eq("petition_id", petitionId);
      
    if (speakersError) {
      console.error(`Error fetching speakers: ${speakersError.message}`);
      return new Response(
        JSON.stringify({
          success: false,
          error: speakersError.message,
          data: null
        }),
        {
          status: 500,
          headers: { "Content-Type": "application/json" }
        }
      );
    }

    // Format recipients with names and emails
    const recipients = signerProfiles
      .map((signature: any) => ({
        email: signature.profiles.email,
        name: signature.display_name || "Anonymous"
      }));

    const message: Message = {
      petition_id: petitionId,
      title: payload.record.title || "Untitled Petition",
      scheduled_at: payload.record.scheduled_at || "",
      location: payload.record.location || "Online",
      url: `http://localhost:3000/petitions/${petitionId}`,
      speakers: speakers || [],
      recipients,
      rescheduling,
    };
   
    await supabase.schema("pgmq_public").rpc("send", {
      queue_name: "email_queue",
      message,
    });

    console.log(`message: ${JSON.stringify(message)}`);

    return new Response(
      JSON.stringify({
        success: true,
        error: null,
        data: message,
      }),
      { headers: { "Content-Type": "application/json" } }
    );
  } catch (err: any) {
    console.error(`Unhandled error: ${err.message}`);
    return new Response(
      JSON.stringify({
        success: false,
        error: err.message,
        data: null
      }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" }
      }
    );
  }
});
