import { z } from "zod";

export const UserDetailsSchema = z.object({
  email: z.string().email("Invalid email format").optional(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  userId: z.string().uuid("Invalid user ID format").optional(),
});

export const FeedbackSchema = z.object({
  rating: z.number()
    .int("Rating must be an integer")
    .min(1, "Rating must be at least 1")
    .max(5, "Rating cannot be more than 5"),
  comment: z.string()
    .min(1, "Comment is required")
    .max(1000, "Comment cannot exceed 1000 characters"),
  pageUrl: z.string().url("Must be a valid URL").optional(),
  userAgent: z.string().optional(),
  userDetails: UserDetailsSchema.nullable().optional(),
});

export type FeedbackSchemaType = z.infer<typeof FeedbackSchema>;
export type UserDetailsSchemaType = z.infer<typeof UserDetailsSchema>; 
