import { frontendAuthService } from "@/services/frontendAuthService";

/**
 * A photo the fan picked, put in the `avatars` bucket from the browser (Storage, the one supabase-js
 * use left in the browser besides Auth): its public URL, or the error. The profile row is then saved
 * on the server with the file name (`updateOwnProfile`).
 */
export async function uploadAvatar(fileName: string, file: File): Promise<{ publicUrl: string | null; error: unknown }> {
  const storage = frontendAuthService.getClient().storage.from("avatars");
  const { error } = await storage.upload(fileName, file, { upsert: true });
  if (error) return { publicUrl: null, error };
  return { publicUrl: storage.getPublicUrl(fileName).data.publicUrl, error: null };
}
