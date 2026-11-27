import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { isDLogosEmail } from "@/utils/utils";
import { z } from "zod";

const createTemplateSchema = z.object({
  name: z.string().min(1).max(100),
  subject: z.string().min(1),
  html_template: z.string().min(1),
  trigger_type: z.enum(["signature", "milestone", "manual"]).default("signature"),
  is_active: z.boolean().default(true),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const supabase = createBackendSupabaseClient(req);
  const campaignId = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;

  // Verify auth and admin access
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user?.email || !isDLogosEmail(user.email)) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  // Verify campaign exists
  const { data: campaign } = await supabase
    .from("campaigns")
    .select("id")
    .eq("id", campaignId)
    .single();

  if (!campaign) {
    return res.status(404).json({ error: "Petition not found" });
  }

  if (req.method === "GET") {
    // List all templates for this campaign
    const { data: templates, error } = await supabase
      .from("campaign_email_templates")
      .select("*")
      .eq("campaign_id", campaignId)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error fetching templates:", error);
      return res.status(500).json({ error: "Failed to fetch templates" });
    }

    return res.status(200).json({ data: templates });
  }

  if (req.method === "POST") {
    // Create new template
    const parseResult = createTemplateSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: parseResult.error.flatten(),
      });
    }

    const templateData = parseResult.data;

    // If creating an active template, deactivate other templates of same trigger type
    if (templateData.is_active) {
      await supabase
        .from("campaign_email_templates")
        .update({ is_active: false })
        .eq("campaign_id", campaignId)
        .eq("trigger_type", templateData.trigger_type);
    }

    const { data: newTemplate, error } = await supabase
      .from("campaign_email_templates")
      .insert({
        campaign_id: campaignId,
        ...templateData,
      })
      .select()
      .single();

    if (error) {
      console.error("Error creating template:", error);
      return res.status(500).json({ error: "Failed to create template" });
    }

    return res.status(201).json({ data: newTemplate });
  }

  res.setHeader("Allow", ["GET", "POST"]);
  return res.status(405).json({ error: `Method ${req.method} not allowed` });
}
