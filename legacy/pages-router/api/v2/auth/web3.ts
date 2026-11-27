import type { NextApiRequest, NextApiResponse } from "next";
import { Web3AuthSchema } from "@/schemas/auth";
import { createBackendSupabaseClient, getBackendSupabaseUser } from "@/services/backendAuthService";
import { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { WEB3_AUTH_ACTIONS } from "@/constants";
import { getDeepAuthUserIds } from "@/utils/authServer";
import { withApiSecurity } from "@/utils/apiSecurity";
import { identityCookies } from "@/utils/serverIdentity";
import { AuthUserError } from "@/utils/authErrors";

// Authentication Flows:
// 1. deep_login_wallet: No logged-in users trying to deep login with wallets
// 2. add_email: Web3 deep logged-in users trying to verify emails
// 3. add_wallet: Web2 deep logged-in users trying to connect wallets

// How to distinguish:
// Use explicit "action" parameter in request body:
// - "deep_login_wallet": requires dynamic_user_id, optional email/wallet_address
// - "add_email": requires id + email, optional dynamic_user_id/wallet_address  
// - "add_wallet": requires id + dynamic_user_id, optional wallet_address

// Decision Tree based on action:
// action === "deep_login_wallet"?
//   └── create or return existing profile with dynamic_user_id
// action === "add_email"?
//   └── add email to existing web3 profile or merge profiles
// action === "add_wallet"?
//   └── connect wallet to existing web2 profile or merge profiles

// Helper function for wallet login flow
async function handleDeepLoginWallet(req: NextApiRequest, supabase: any, { dynamic_user_id, wallet_address }: any) {
  // Decision Tree:
  // is user authenticated with matching dynamic_user_id?
  //   ├── No: failure - authentication required or mismatch
  //   └── Yes:
  //         └── any existing rows that has the same dynamic_user_id?
  //               ├── Yes: return that row
  //               └── No: create a new row and return
  
  // Verify that the authenticated user owns the dynamic_user_id
  const { dynamicUserId } = await getDeepAuthUserIds(req);
  
  if (!dynamicUserId) {
    throw new AuthUserError("Dynamic authentication required for wallet login");
  }
  
  if (dynamicUserId !== dynamic_user_id) {
    throw new AuthUserError("Not authorized: dynamic_user_id mismatch");
  }
  
  // Check if any existing rows have the same dynamic_user_id
  const { data: existingUser, error: queryError } = await supabase
    .from("profiles")
    .select("*")
    .eq("dynamic_user_id", dynamic_user_id)
    .single();

  if (queryError && queryError.code !== "PGRST116") {
    throw new Error(`Error finding user by dynamic_user_id: ${queryError.message}`);
  }

  if (existingUser) {
    return existingUser;
  }

  // Create new profile with wallet connection
  const { data: newProfile, error: createError } = await supabase
    .from("profiles")
    .insert([{
      dynamic_user_id,
      wallet_address,
    }])
    .select()
    .single();

  if (createError || !newProfile) {
    throw new Error(`Failed to create profile: ${createError?.message}`);
  }

  return newProfile;
}

// Helper function for add email flow  
async function handleAddEmail(req: NextApiRequest, supabase: any, { id, email, dynamic_user_id, wallet_address }: any) {
  // Decision Tree:
  // is user authenticated via Supabase?
  //   ├── No: failure - authentication required
  //   └── Yes:
  //         └── existing web3 profile found by id?
  //               ├── No: failure - profile not found
  //               └── Yes:
  //                     └── authenticated user owns this web3 profile (dynamic_user_id matches)?
  //                           ├── No: failure - not authorized
  //                           └── Yes:
  //                                 └── web3 profile already has email or x_handle?
  //                                       ├── Yes: failure - profile already has email or x_handle
  //                                       └── No:
  //                                             └── any existing profile with provided email?
  //                                                   ├── Yes: merge web3 profile into email profile, update email profile with wallet
  //                                                   └── No: just add email to existing web3 profile
  
  // Authentication checks
  const supabaseUser = await getBackendSupabaseUser(req);
  if (!supabaseUser?.email) {
    throw new AuthUserError("Email authentication required to add email");
  }

  // Verify the authenticated user's email matches the provided email
  if (supabaseUser.email.toLowerCase() !== email.toLowerCase()) {
    throw new AuthUserError("You can only add your authenticated email address");
  }
  
  // Check existing profile
  const { data: existingUser, error: idQueryError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", id)
    .single();

  if (idQueryError && idQueryError.code !== "PGRST116") {
    throw new Error(`Error finding user by id: ${idQueryError.message}`);
  }

  if (!existingUser) {
    throw new AuthUserError("Profile with provided id not found");
  }

  // Verify the authenticated user owns this web3 profile or has permission to modify it
  // For web3 profiles, we need to check if the dynamic_user_id matches the current session
  // Since we don't have the dynamic_user_id in the JWT, we'll allow if the profile has the same dynamic_user_id
  if (existingUser.dynamic_user_id !== dynamic_user_id) {
    throw new AuthUserError("Not authorized to modify this profile");
  }

  // Check if profile already has email or x_handle
  // We do not allow changing the email or x_handle of a web3 profile for now
  if (existingUser.email || existingUser.x_handle) {
    throw new AuthUserError("Profile already has email or x_handle");
  }

  // Check if there's any existing profile with the provided email
  const { data: emailUser, error: emailQueryError } = await supabase
    .from("profiles")
    .select("*")
    .eq("email", email)
    .single();

  if (emailQueryError && emailQueryError.code !== "PGRST116") {
    throw new Error(`Error finding user by email: ${emailQueryError.message}`);
  }

  if (emailUser) {
    // Merge web3 profile into email profile
    const { error: mergeError } = await supabase
      .from("profiles")
      .update({
        dynamic_user_id: null,
        merged_by: supabaseUser.id,
        wallet_address: null,
      })
      .eq("id", id);
    
    if (mergeError) {
      throw new Error(`Failed to update web3 profile: ${mergeError.message}`);
    }
    
    // Update email profile with wallet connection
    const { data: updatedAccount, error: updateError } = await supabase
      .from("profiles")
      .update({
        dynamic_user_id,
        wallet_address,
      })
      .eq("id", emailUser.id)
      .select()
      .single();
      
    if (updateError || !updatedAccount) {
      throw new Error(`Failed to update account: ${updateError?.message}`);
    }
    
    return updatedAccount;
  }

  // Just add email to existing web3 profile
  const { data: updatedProfile, error: updateError } = await supabase
    .from("profiles")
    .update({ email })
    .eq("id", id)
    .select()
    .single();

  if (updateError || !updatedProfile) {
    throw new Error(`Failed to update profile: ${updateError?.message}`);
  }

  return updatedProfile;
}

// Helper function for add wallet flow
async function handleAddWallet(req: NextApiRequest, supabase: any, { id, dynamic_user_id, wallet_address }: any) {
  // Decision Tree:
  // is user authenticated via Supabase?
  //   ├── No: failure - authentication required
  //   └── Yes:
  //         └── existing web2 profile found by id?
  //               ├── No: failure - profile not found
  //               └── Yes:
  //                     └── authenticated user owns this profile?
  //                           ├── No: failure - not authorized
  //                           └── Yes:
  //                                 └── profile already has wallet connected?
  //                                       ├── Yes:
  //                                       │     └── same wallet address?
  //                                       │           ├── Yes: return existing profile
  //                                       │           └── No: failure - different wallet already connected
  //                                       └── No:
  //                                             └── any existing web3 profile with dynamic_user_id?
  //                                                   ├── Yes:
  //                                                   │     └── web3 profile has email or x_handle?
  //                                                   │           ├── Yes: failure - cannot merge
  //                                                   │           └── No: merge web3 profile into web2 profile, then connect wallet
  //                                                   └── No: just connect wallet to web2 profile
  
  // Get authenticated user
  const supabaseUser = await getBackendSupabaseUser(req);
  if (!supabaseUser) {
    throw new AuthUserError("Email authentication required to add wallet");
  }

  // Check existing web2 profile (the one we want to add wallet to)
  const { data: existingUser, error: queryError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", id)
    .single();

  if (queryError && queryError.code !== "PGRST116") {
    throw new Error(`Error finding user by id: ${queryError.message}`);
  }

  if (!existingUser) {
    throw new AuthUserError("Profile with provided id not found");
  }

  // Verify the authenticated user owns this profile
  if (existingUser.supabase_user_id !== supabaseUser.id) {
    throw new AuthUserError("Not authorized to modify this profile");
  }

  // Check if profile already has a wallet connected
  // We do not allow changing the wallet address of a web2 profile for now
  if (existingUser.dynamic_user_id) {
    if (existingUser.wallet_address === wallet_address) {
      return existingUser;
    }
    throw new AuthUserError("Profile already has a wallet connected, but it's not the same as the one you're trying to connect");
  }

  // Check if any existing profile has the same dynamic_user_id
  const { data: web3Profile, error: web3QueryError } = await supabase
    .from("profiles")
    .select("*")
    .eq("dynamic_user_id", dynamic_user_id)
    .single();

  if (web3QueryError && web3QueryError.code !== "PGRST116") {
    throw new Error(`Error finding web3 profile by dynamic_user_id: ${web3QueryError.message}`);
  }

  if (web3Profile) {
    // Check if that web3 profile has email or x_handle
    if (web3Profile.email || web3Profile.x_handle) {
      throw new AuthUserError("Cannot merge: web3 profile already has email or x_handle");
    }

    // Merge the web3 profile into web2 profile
    const { error: mergeError } = await supabase
      .from("profiles")
      .update({
        dynamic_user_id: null,
        merged_by: supabaseUser.id,
        wallet_address: null,
      })
      .eq("id", web3Profile.id);
    
    if (mergeError) {
      throw new Error(`Failed to merge web3 profile: ${mergeError.message}`);
    }
  }

  // Connect wallet to existing web2 profile (or just update if no merging needed)
  const { data: updatedProfile, error: updateError } = await supabase
    .from("profiles")
    .update({ 
      dynamic_user_id,
      wallet_address,
    })
    .eq("id", id)
    .select()
    .single();

  if (updateError || !updatedProfile) {
    throw new Error(`Failed to connect wallet: ${updateError?.message}`);
  }

  return updatedProfile;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  // Apply security for web3 authentication endpoint
  const securityCheck = await withApiSecurity(req, res, {
    allowedMethods: ["POST", "OPTIONS"],
    rateLimit: { maxRequests: 20, windowMs: 60000 }, // 20 requests per minute
  });
  
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendSupabaseClient(req);

  try {
    const result = Web3AuthSchema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json(errorResponse(result.error.message));
    }

    const { action, id, dynamic_user_id, email, wallet_address } = result.data;

    let profileData;

    switch (action) {
      case WEB3_AUTH_ACTIONS.DEEP_LOGIN_WALLET:
        profileData = await handleDeepLoginWallet(req, supabase, { dynamic_user_id, wallet_address });
        break;
      
      case WEB3_AUTH_ACTIONS.ADD_EMAIL:
        profileData = await handleAddEmail(req, supabase, { id, email, dynamic_user_id, wallet_address });
        break;
      
      case WEB3_AUTH_ACTIONS.ADD_WALLET:
        profileData = await handleAddWallet(req, supabase, { id, dynamic_user_id, wallet_address });
        break;
      
      default:
        return res.status(400).json(errorResponse("Invalid action"));
    }

    if (profileData && profileData.id && profileData.email) {
      res.setHeader(
        "Set-Cookie",
        identityCookies({
          id: profileData.id,
          email: profileData.email,
          x_handle: profileData.x_handle ?? null,
        }),
      );
    }
    return res.status(200).json(successResponse(profileData));

  } catch (error) {
    console.error("Web3 Auth error:", error);
    return res.status(500).json(
      errorResponse(
        "auth_failed",
        error instanceof AuthUserError ? error.message : "Authentication failed. Please try again."
      )
    );
  }
} 
