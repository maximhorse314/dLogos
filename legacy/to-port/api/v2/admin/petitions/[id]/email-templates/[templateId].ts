import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { isDLogosEmail } from "@/utils/utils";
import { z } from "zod";

const updateTemplateSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  subject: z.string().min(1).optional(),
  html_template: z.string().min(1).optional(),
  trigger_type: z.enum(["signature", "milestone", "manual"]).optional(),
  is_active: z.boolean().optional(),
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const supabase = createBackendSupabaseClient(req);
  const { id: campaignId, templateId } = req.query;

  // Verify auth and admin access
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user?.email || !isDLogosEmail(user.email)) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  // Verify template exists and belongs to this campaign
  const { data: template } = await supabase
    .from("campaign_email_templates")
    .select("*")
    .eq("id", templateId)
    .eq("campaign_id", campaignId)
    .single();

  if (!template) {
    return res.status(404).json({ error: "Template not found" });
  }

  if (req.method === "GET") {
    return res.status(200).json({ data: template });
  }

  if (req.method === "PUT") {
    const parseResult = updateTemplateSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: "Validation failed",
        details: parseResult.error.flatten(),
      });
    }

    const updates = parseResult.data;

    // If activating template, deactivate other templates of same trigger type
    if (updates.is_active === true) {
      const triggerType = updates.trigger_type || template.trigger_type;
      await supabase
        .from("campaign_email_templates")
        .update({ is_active: false })
        .eq("campaign_id", campaignId)
        .eq("trigger_type", triggerType)
        .neq("id", templateId);
    }

    const { data: updatedTemplate, error } = await supabase
      .from("campaign_email_templates")
      .update(updates)
      .eq("id", templateId)
      .select()
      .single();

    if (error) {
      console.error("Error updating template:", error);
      return res.status(500).json({ error: "Failed to update template" });
    }

    return res.status(200).json({ data: updatedTemplate });
  }

  if (req.method === "DELETE") {
    const { error } = await supabase
      .from("campaign_email_templates")
      .delete()
      .eq("id", templateId);

    if (error) {
      console.error("Error deleting template:", error);
      return res.status(500).json({ error: "Failed to delete template" });
    }

    return res.status(200).json({ success: true });
  }

  res.setHeader("Allow", ["GET", "PUT", "DELETE"]);
  return res.status(405).json({ error: `Method ${req.method} not allowed` });
}
