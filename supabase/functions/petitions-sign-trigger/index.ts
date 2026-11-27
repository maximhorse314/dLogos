import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

type Payload = {
  type: "INSERT";
  table: string;
  schema: string;  
  record: {
    id: string;
    petition_id: string;
    signer_id: string;
    display_name: string;
    notify_event: boolean;
  };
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
  rescheduling?: boolean;
};

Deno.serve(async (req: Request) => {
  try {
    const payload: Payload = await req.json();

    let petition: any;
    let shouldProcess = false;
    let petitionId: string | undefined;

    if (
      payload.record?.notify_event
    ) {
      const { data: petitionData, error } = await supabase
        .from("petitions")
        .select("scheduled_at, title, location")
        .eq("id", payload.record?.petition_id)
        .single();

      petition = petitionData;

      if (error) {
        console.error(`Error fetching petition: ${error.message}`);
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

      if (petition?.scheduled_at) {
        shouldProcess = true;
        petitionId = payload.record?.petition_id;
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

    const { data: signer, error: signerError } = await supabase
      .from("profiles")
      .select("email")
      .eq("id", payload.record?.signer_id)
      .single();

    if (signerError) {
      console.error(`Error fetching signer: ${signerError.message}`);
      return new Response(
        JSON.stringify({
          success: false, 
          error: signerError.message,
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

    const message: Message = {
      petition_id: petitionId,
      title: petition?.title || "Untitled Petition",
      scheduled_at: petition?.scheduled_at || "",
      location: petition?.location || "Online",
      url: `http://localhost:3000/petitions/${petitionId}`,
      speakers: speakers || [],
      recipients: [{
        name: payload.record?.display_name || "Anonymous",
        email: signer?.email || "",
      }],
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
