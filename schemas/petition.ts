import { z } from "zod";

export const urlSchema = z.string().url("Must be a valid URL");
export const optionalUrlSchema = z.string().url("Must be a valid URL").optional();

export const xHandleSchema = z.string().optional()
  .refine(
    val => !val || /^@?[a-zA-Z0-9_]{1,15}$/.test(val),
    { message: "Must be a valid Twitter/X handle" }
  );

// YouTube URL validation schema
export const youtubeUrlSchema = z.string()
  .refine(
    val => /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/(watch\?v=|embed\/|v\/|shorts\/|.+\?v=)?([^&\n?#]+)/.test(val),
    { message: "Must be a valid YouTube URL" }
  );

// Base media schema without refinement
const PetitionMediaBaseSchemaRaw = z.object({
  type: z.enum(["youtube", "twitter", "video", "audio", "tiktok", "instagram"]),
  url: z.string().url("Must be a valid URL"),
  index: z.number().int().min(0, "Index must be non-negative"),
  title: z.string().max(200, "Title must be less than 200 characters").optional(),
  description: z.string().max(500, "Description must be less than 500 characters").optional(),
  thumbnail: optionalUrlSchema,
  duration: z.number().positive().optional(),
});

// Apply refinement for YouTube URL validation
export const PetitionMediaBaseSchema = PetitionMediaBaseSchemaRaw.refine(
  data => {
    // If type is youtube, validate the URL more strictly
    if (data.type === "youtube") {
      return /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/(watch\?v=|embed\/|v\/|shorts\/|.+\?v=)?([^&\n?#]+)/.test(data.url);
    }
    return true;
  },
  { message: "YouTube URLs must be valid YouTube links", path: ["url"] }
);

export const PetitionSpeakerBaseSchema = z.object({
  name: z.string().min(2, "Speaker name must be at least 2 characters"),
  bio: z.string().min(10, "Speaker bio must be at least 10 characters"),
  image_url: optionalUrlSchema,
  relevance: z.string().optional(),
  x_handle: xHandleSchema,
  has_responded: z.boolean().optional(),
});

export const PetitionBeneficiaryBaseSchema = z.object({
  name: z.string().min(2, "Beneficiary name must be at least 2 characters"),
  description: z.string().optional(),
  image_url: optionalUrlSchema,
  x_handle: z.string().optional(),
});

export const PetitionBaseSchema = z.object({
  title: z.string().min(5, "Title must be at least 5 characters").max(100, "Title must be less than 100 characters"),
  hook: z.string().min(10, "Hook must be at least 10 characters").max(500, "Hook must be less than 500 characters"),
  description: z.string().min(20, "Description must be at least 20 characters"),
  image_url: optionalUrlSchema,
  goal_amount: z.number().positive("Goal amount must be positive"),
  topics: z.array(z.string().trim().min(1, "Topics cannot be empty")).optional(),
  status: z.enum(["active", "funded", "expired", "hidden", "scheduled", "hot"]).default("active").optional(),
  scheduled_at: z.string().datetime({ offset: true }).optional().nullable(),
  location: optionalUrlSchema.nullable(),
});

export const PetitionTweetBaseSchema = z.object({
  tweet_url: z.string().url("Must be a valid URL"),
});

export const PetitionSpeakerCreateSchema = PetitionSpeakerBaseSchema;
export const PetitionBeneficiaryCreateSchema = PetitionBeneficiaryBaseSchema;

export const PetitionTweetCreateSchema = PetitionTweetBaseSchema;
export const PetitionMediaCreateSchema = PetitionMediaBaseSchema;

export const CreatePetitionSchema = PetitionBaseSchema.extend({
  speakers: z.array(PetitionSpeakerCreateSchema).optional(),
  beneficiaries: z.array(PetitionBeneficiaryCreateSchema).optional(),
  tweets: z.array(PetitionTweetCreateSchema).optional(),
  media: z.array(PetitionMediaCreateSchema).optional(),
});

export const PetitionSpeakerUpdateSchema = PetitionSpeakerBaseSchema.extend({
  id: z.string().uuid("Invalid speaker ID").optional(),
  _delete: z.boolean().optional(),
});

export const PetitionBeneficiaryUpdateSchema = PetitionBeneficiaryBaseSchema.extend({
  id: z.string().uuid("Invalid beneficiary ID").optional(),
  _delete: z.boolean().optional(),
});

export const PetitionTweetUpdateSchema = PetitionTweetBaseSchema.extend({
  id: z.string().uuid("Invalid tweet ID").optional(),
  _delete: z.boolean().optional(),
});

export const PetitionMediaUpdateSchema = PetitionMediaBaseSchemaRaw.extend({
  id: z.string().uuid("Invalid media ID").optional(),
  _delete: z.boolean().optional(),
}).refine(
  data => {
    // If type is youtube, validate the URL more strictly (skip validation if marked for deletion)
    if (data.type === "youtube" && !data._delete) {
      return /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/(watch\?v=|embed\/|v\/|shorts\/|.+\?v=)?([^&\n?#]+)/.test(data.url);
    }
    return true;
  },
  { message: "YouTube URLs must be valid YouTube links", path: ["url"] }
);

export const UpdatePetitionSchema = PetitionBaseSchema.partial().extend({
  speakers: z.array(PetitionSpeakerUpdateSchema).optional(),
  beneficiaries: z.array(PetitionBeneficiaryUpdateSchema).optional(),
  tweets: z.array(PetitionTweetUpdateSchema).optional(),
  media: z.array(PetitionMediaUpdateSchema).optional(),
}); 

export const ScheduleUpdateSchema = z.object({
  scheduled_at: z.string().nullable(),
  location: z.string().nullable(),
});

export const PetitionsQuerySchema = z.object({
  topics: z.string()
    .optional()
    .transform(value => {
      if (!value) return null;
      const topics = value.split(",").map(t => t.trim()).filter(Boolean);
      return topics.length > 0 ? topics : null;
    }),
  page: z.string()
    .optional()
    .transform(value => value ? parseInt(value, 10) : 1)
    .pipe(
      z.number().int().positive().default(1)
    ),
  limit: z.string()
    .optional()
    .transform(value => value ? parseInt(value, 10) : 20)
    .pipe(
      z.number().int().positive().max(100).default(20)
    ),
  is_featured: z.string()
    .optional()
    .transform(value => {
      if (!value) return undefined;
      return value.toLowerCase() === "true" || value === "1";
    })
    .pipe(
      z.boolean().optional()
    )
});

export const PledgeSchema = z.object({
  amount: z.number().nonnegative("Amount must be a positive number or zero"),
	is_public: z.boolean().default(true),
});
