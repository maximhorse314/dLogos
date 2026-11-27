import { z } from "zod";
import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";
import { AUTH_ACTIONS, WEB3_AUTH_ACTIONS } from "@/constants";

export const AuthSchema = z.object({
  action: z.enum([
    AUTH_ACTIONS.SHALLOW_TO_DEEP_X,
    AUTH_ACTIONS.DEEP_LOGIN_X,
    AUTH_ACTIONS.DEEP_LOGIN_GOOGLE,
    AUTH_ACTIONS.SHALLOW_LOGIN_EMAIL,
    AUTH_ACTIONS.DEEP_LOGIN_EMAIL
  ], {
    errorMap: () => ({ message: `Action must be one of: ${Object.values(AUTH_ACTIONS).join(", ")}` })
  }),
  id: z.string().uuid("Invalid UUID format for user id").optional(),
  email: z.string().email("Invalid email address").optional(),
  x_handle: z.string()
    .refine(
      (val) => !val || isValidTwitterHandle(val),
      { message: "X handle must start with @ and can only contain letters, numbers, and underscores" }
    )
    .transform(val => val ? formatTwitterHandle(val) : val)
    .optional(),
  first_name: z.string().min(1, "First name is required").optional(),
  last_name: z.string().min(1, "Last name is required").optional(),
  supabase_user_id: z.string()
    .uuid("Invalid UUID format for supabase user id")
    .optional(),
  image_url: z.string().optional(),
}).refine((data) => {
  // Validate required fields based on action
  switch (data.action) {
    case AUTH_ACTIONS.SHALLOW_TO_DEEP_X:
      return !!data.id && !!data.x_handle;
    case AUTH_ACTIONS.DEEP_LOGIN_X:
      return !!data.x_handle && !!data.email;
    case AUTH_ACTIONS.DEEP_LOGIN_GOOGLE:
      return !!data.email && !!data.supabase_user_id;
    case AUTH_ACTIONS.SHALLOW_LOGIN_EMAIL:
      return !!data.email && (data.supabase_user_id === null || data.supabase_user_id === undefined);
    case AUTH_ACTIONS.DEEP_LOGIN_EMAIL:
      return !!data.email && !!data.supabase_user_id;
    default:
      return false;
  }
}, {
  message: "Required parameters missing for the specified action",
});

export const Web3AuthSchema = z.object({
  action: z.enum([
    WEB3_AUTH_ACTIONS.DEEP_LOGIN_WALLET,
    WEB3_AUTH_ACTIONS.ADD_EMAIL,
    WEB3_AUTH_ACTIONS.ADD_WALLET
  ], {
    errorMap: () => ({ message: `Action must be one of: ${Object.values(WEB3_AUTH_ACTIONS).join(", ")}` })
  }),
  id: z.string().uuid("Invalid UUID format for user id").optional(),
  dynamic_user_id: z.string().uuid("Invalid UUID format for dynamic user id").optional(),
  wallet_address: z.string().optional(),
  email: z.string().email("Invalid email address").optional(),
}).refine((data) => {
  // Validate required fields based on action
  switch (data.action) {
    case WEB3_AUTH_ACTIONS.DEEP_LOGIN_WALLET:
      return !!data.dynamic_user_id;
    case WEB3_AUTH_ACTIONS.ADD_EMAIL:
      return !!data.id && !!data.email;
    case WEB3_AUTH_ACTIONS.ADD_WALLET:
      return !!data.id && !!data.dynamic_user_id;
    default:
      return false;
  }
}, {
  message: "Required parameters missing for the specified action",
});
