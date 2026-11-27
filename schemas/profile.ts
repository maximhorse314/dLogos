import { z } from "zod";
import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";

// const optionalUrlSchema = z.union([
//   z.string().url("Please provide a valid URL"),
//   z.string().max(0)
// ]).optional();

// export const ProfileBaseSchema = z.object({
//   first_name: z.string().min(1, "First name is required"),
//   last_name: z.string().min(1, "Last name is required"),
//   email: z.string().email("Invalid email format"),
//   bio: z.string().optional(),
//   x_handle: z.string().optional(),
//   website: optionalUrlSchema,
//   image_url: optionalUrlSchema,
// });

export const UpdateXHandleSchema = z.object({
  id: z.string().uuid(),
  x_handle: z.string()
    .refine(
      (val) => !val || isValidTwitterHandle(val), 
      { message: "Twitter handle must start with @ and can only contain letters, numbers, and underscores" }
    )
    .transform(val => val ? formatTwitterHandle(val) : val),
  // primary email of the "x_handle" in the X platform
  email: z.string().email("Invalid email format"),
  supabase_user_id: z.string().uuid().optional(),
  image_url: z.string().optional(),
});

export const SearchProfilesSchema = z.object({
  name: z.string().optional(),
  x_handle: z.string()
    .refine(
      (val) => !val || isValidTwitterHandle(val),
      { message: "Twitter handle must start with @ and can only contain letters, numbers, and underscores" }
    )
    .transform(val => val ? formatTwitterHandle(val) : val)
    .optional(),
  is_kol: z.string()
    .optional()
    .transform(val => val === "true"),
  skipAutoCreate: z.string()
    .optional()
    .transform(val => val === "true"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(6),
}).refine(
  (data) => data.name || data.x_handle,
  {
    message: "At least one of 'name' or 'x_handle' parameter is required",
    path: ["name", "x_handle"]
  }
);

export const ProfileActivityQuerySchema = z.object({
  username: z.string()
    .min(1, "Username is required")
    .transform((val) => {
      // Remove "@" if present and convert to lowercase
      return val.startsWith("@") ? val.slice(1).toLowerCase() : val.toLowerCase();
    }),
  page: z.coerce.number().int().min(1).default(1),
});

export const RecentDialoguesQuerySchema = z.object({
  x_handle: z.string()
    .min(1, "X handle is required")
    .refine(
      (val) => isValidTwitterHandle(val), 
      { message: "Twitter handle must start with @ and can only contain letters, numbers, and underscores" }
    )
    .transform(val => formatTwitterHandle(val)),
  first_name: z.string().min(1).optional(),
  last_name: z.string().min(1).optional()
}).refine(
  (data) => data.first_name || data.last_name,
  {
    message: "At least one of 'first_name' or 'last_name' parameter is required",
    path: ["first_name", "last_name"]
  }
);

export const ProfileUsernameQuerySchema = z.object({
  username: z.string()
    .min(1, "Username is required")
    .refine(
      (val) => !val.includes("@"),
      { message: "Username should not contain '@' symbol" }
    )
    .transform((val) => val.toLowerCase().trim())
});

