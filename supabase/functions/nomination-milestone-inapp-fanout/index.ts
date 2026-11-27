// Milestone in-app fan-out edge function.
//
// Invoked by call_nomination_signature_notifications() (via pg_net) when a
// signature insert crosses a configured threshold. Resolves all signers of
// the nomination via profiles.supabase_user_id and writes NOMINATION_MILESTONE
// rows in chunks. Tolerates 23505 unique-violation errors raised by the
// dedupe partial unique index `notifications_milestone_unique`.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

type Payload = {
  podcast_id: string;
  podcast_slug: string;
  podcast_name: string;
  x_handle: string;
  guest_name: string | null;
  threshold: number;
  signature_count: number;
  environment: string;
};

const CHUNK_SIZE = 500;
const CHUNK_PAUSE_MS = 50;

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  let body: Payload;
  try {
    body = await req.json();
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }

  const { podcast_id, x_handle, threshold } = body;
  if (!podcast_id || !x_handle || typeof threshold !== "number") {
    return new Response("Missing fields", { status: 400 });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // Resolve all distinct auth.users.id recipients via profiles.
  // signer_id is profiles.id; supabase_user_id is the auth.users.id link.
  const { data: rows, error: recipientsError } = await supabase
    .from("nomination_signatures")
    .select("signer:profiles!signer_id(supabase_user_id)")
    .eq("podcast_id", podcast_id)
    .eq("x_handle", x_handle);

  if (recipientsError) {
    console.error("milestone-fanout: recipient query failed", recipientsError);
    return new Response("Recipient query failed", { status: 500 });
  }

  type Joined = { signer?: { supabase_user_id: string | null } | null };
  const recipientSet = new Set<string>();
  for (const row of (rows ?? []) as Joined[]) {
    const id = row.signer?.supabase_user_id;
    if (id) recipientSet.add(id);
  }
  const recipients = Array.from(recipientSet);

  if (recipients.length === 0) {
    return new Response(JSON.stringify({ inserted: 0, recipients: 0 }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  const metadata = {
    podcast_id: body.podcast_id,
    podcast_slug: body.podcast_slug,
    podcast_name: body.podcast_name,
    x_handle: body.x_handle,
    guest_name: body.guest_name,
    threshold: body.threshold,
    signature_count: body.signature_count,
  };

  let inserted = 0;
  for (let i = 0; i < recipients.length; i += CHUNK_SIZE) {
    const chunk = recipients.slice(i, i + CHUNK_SIZE).map((to) => ({
      type: "NOMINATION_MILESTONE",
      severity: "LOW",
      message: null as string | null,
      metadata,
      from: null as string | null,
      to,
    }));

    // Service role inserts bypass RLS; from defaults are overridden by
    // the explicit null above.
    const { error: insertError, count } = await supabase
      .from("notifications")
      .insert(chunk, { count: "exact" });

    if (insertError) {
      // The unique partial index on (to, podcast_id, x_handle, threshold)
      // WHERE type='NOMINATION_MILESTONE' produces 23505 on dupes. The
      // supabase-js .insert() doesn't expose ON CONFLICT for partial
      // indexes; on 23505 we treat the chunk as a no-op and continue.
      if ((insertError as { code?: string }).code === "23505") {
        console.warn("milestone-fanout: chunk hit dedupe constraint", { i });
      } else {
        console.error("milestone-fanout: insert failed", insertError);
        return new Response("Insert failed", { status: 500 });
      }
    } else {
      inserted += count ?? chunk.length;
    }

    if (i + CHUNK_SIZE < recipients.length) {
      await new Promise((resolve) => setTimeout(resolve, CHUNK_PAUSE_MS));
    }
  }

  return new Response(
    JSON.stringify({ inserted, recipients: recipients.length }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
});
