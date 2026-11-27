import { z } from "zod";
import { PANEL_INVOLVEMENT } from "@/constants/podcastEvents";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

const INVOLVEMENT_IDS = PANEL_INVOLVEMENT.map((o) => o.id) as [string, ...string[]];

/**
 * One submission of a podcast event's question form (`constants/podcastEvents.ts`).
 * Name and email are required; the rest is optional, so someone can send only a
 * question or only their details. The form key and the question's target are
 * checked against the event itself in `services/podcastFormResponsesService.ts`.
 *
 * `website` is a honeypot: the form renders it off-screen, so a person never
 * fills it and a form-filling bot does.
 */
export const PanelFormSubmissionSchema = z.object({
  formKey: z.string().regex(/^[a-z0-9-]{1,64}$/),
  name: z.string().trim().min(1, "Add your name.").max(120, "That name is too long."),
  email: z.string().trim().toLowerCase().email("That email doesn't look right.").max(254),
  occupation: optionalText(160),
  involvement: z
    .array(z.enum(INVOLVEMENT_IDS))
    .max(INVOLVEMENT_IDS.length)
    .default([])
    .transform((ids) => Array.from(new Set(ids))),
  question: optionalText(1000),
  context: optionalText(2000),
  questionFor: z.string().max(80).nullish().transform((v) => v || null),
  source: z.enum(["page", "widget"]),
  website: z.string().max(0).optional(),
});

export type PanelFormSubmission = z.infer<typeof PanelFormSubmissionSchema>;
