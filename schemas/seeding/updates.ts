import { z } from "zod";

// Output of the nomination "Updates" section.
export const UpdateItemSchema = z.object({
  title: z.string().trim().max(200).default(""),
  content: z.string().trim().min(1).max(10_000),
});

export const UpdatesSchema = z.object({
  updates: z.array(UpdateItemSchema).min(1).max(5),
});

export type UpdateItem = z.infer<typeof UpdateItemSchema>;
export type Updates = z.infer<typeof UpdatesSchema>;
