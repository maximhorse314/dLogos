import { z } from "zod";

export const SignatureSchema = z.object({
	amount: z.number().nonnegative("Amount must be a positive number or zero"),
	comment: z.string().optional(),
	is_public: z.boolean().default(true),
	display_name: z.string().max(255, "Display name must be 255 characters or less").nonempty("Display name is required"),
});

export const SignatureLikeQuerySchema = z.object({
	id: z.string().uuid("Invalid signature ID format"),
	profile_id: z.string().uuid("Invalid profile ID format").optional(),
});

export const SignaturePaginationSchema = z.object({
	page: z.coerce.number().int().min(1).default(1),
	limit: z.coerce.number().int().min(1).max(100).default(20),
	with_comment: z.union([
		z.boolean(),
		z.enum(["true", "false"]).transform(val => val === "true")
	]).default(false),
	is_featured: z.union([
		z.boolean(),
		z.enum(["true", "false"]).transform(val => val === "true")
	]).default(false),
});
