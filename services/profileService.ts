// DEPRECATED (architecture v2, 2026-10-16): app code reads and saves its own profile through
// app/_shared/profile/actions.ts (services/profiles) and uploads avatars with lib/storage/avatarUpload.ts.
// Kept for the legacy components/ callers. Do not use from app/.
import type { Profile } from "@/interfaces/petition";
import { frontendAuthService } from "./frontendAuthService";

// Singleton pattern implementation for ProfileService
class ProfileService {
  private static instance: ProfileService;
  private supabase;

  private constructor() {
    this.supabase = frontendAuthService.getClient();
  }

  public static getInstance(): ProfileService {
    if (!ProfileService.instance) {
      ProfileService.instance = new ProfileService();
    }
    return ProfileService.instance;
  }

  async getProfileById(userId: string): Promise<Profile | null> {
    try {
      const { data, error } = await this.supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .single();

      if (error) {
        console.error("Error fetching profile:", error);
        return null;
      }
      
      return data;
    } catch (error) {
      console.error("Error fetching profile:", error);
      return null;
    }
  }

  async getAvatarUrl(imagePath: string): Promise<string | null> {
    if (!imagePath) return null;
    
    const { data } = this.supabase.storage
      .from("avatars")
      .getPublicUrl(imagePath);
    
    return data.publicUrl;
  }
  
  async uploadAvatar(fileName: string, file: File) {
    try {
      // Upload file to Supabase Storage
      const { data, error } = await this.supabase.storage
        .from("avatars")
        .upload(fileName, file, { upsert: true });
        
      if (error) {
        console.error("Error uploading avatar:", error);
        return { data: null, error };
      }
      
      // Get public URL
      const { data: publicUrlData } = this.supabase.storage
        .from("avatars")
        .getPublicUrl(fileName);
        
      return { 
        data: { 
          path: fileName, 
          publicUrl: publicUrlData.publicUrl 
        }, 
        error: null 
      };
    } catch (error) {
      console.error("Error in uploadAvatar:", error);
      return { 
        data: null, 
        error: typeof error === "object" ? error : new Error("Unknown error occurred") 
      };
    }
  }
}

// Export the singleton instance
export const profileService = ProfileService.getInstance(); 
