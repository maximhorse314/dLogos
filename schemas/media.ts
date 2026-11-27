import { z } from "zod";

export const mediaSubmissionSchema = z.object({
  petitionId: z.string().min(1, "Petition or source ID is required"),
  petitionTitle: z.string().min(1, "Title is required"),
  link: z.string().url("Invalid URL format"),
  message: z.string().optional(),
  submitterName: z.string().min(1, "Submitter name is required"),
  submitterEmail: z.string().email("Invalid email format"),
});

export type MediaSubmissionData = z.infer<typeof mediaSubmissionSchema>;
