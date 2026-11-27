import { useState } from "react";
import { useRouter } from "next/router";
import useSWR, { useSWRConfig } from "swr";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { ArrowLeft, Loader2, Settings } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Profile } from "@/interfaces/petition";
import UserSettingsForm from "@/components/profile/UserSettingsForm";
import AuthProtectedPage from "@/components/auth/AuthProtectedPage";
import { useAuthState } from "@/hooks/useAuthState";

// SWR fetcher function for profile data
const profileFetcher = async (url: string): Promise<Profile> => {
  const response = await fetch(url);
  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || result.error || `HTTP ${response.status}`);
  }

  if (!result.success) {
    throw new Error(result.message || result.error || "Failed to fetch profile data");
  }

  return result.data;
};

export default function ProfileEditPage() {
  const router = useRouter();
  const { username } = router.query;
  const { mutate } = useSWRConfig();
  const { userInfo } = useAuthState();

  // Use SWR for data fetching with proper key handling
  const shouldFetch = username && typeof username === "string";
  
  // Fetch profile data
  const {
    data: profileData,
    error: profileError,
    isLoading: isProfileLoading
  } = useSWR(
    shouldFetch ? `/api/v2/profiles/${encodeURIComponent(username)}` : null,
    profileFetcher,
    {
      revalidateOnFocus: true,
      errorRetryCount: 3,
      errorRetryInterval: 1000,
    }
  );

  // Handle profile updates (specifically username changes)
  const handleProfileUpdate = async (updatedProfile: Profile) => {
    const currentUsername = typeof username === "string" ? username : "";
    const newUsername = updatedProfile.username;
    
    // Check if username has changed
    if (newUsername && newUsername !== currentUsername) {
      // Update URL to use new username
      await router.replace(`/profiles/${encodeURIComponent(newUsername)}/edit`, undefined, { shallow: false });
      
      // Invalidate and refetch profile data for the new username
      await mutate(`/api/v2/profiles/${encodeURIComponent(newUsername)}`);
    } else {
      // If username didn't change, just invalidate current profile data
      await mutate(`/api/v2/profiles/${encodeURIComponent(currentUsername)}`);
    }
  };

  // Check if current user is the profile owner
  const isProfileOwner = userInfo?.id === profileData?.id;

  // Loading state
  if (isProfileLoading) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center justify-center py-12">
            <div className="flex items-center gap-3">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span className="text-lg">Loading settings...</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Error state
  if (profileError) {
    const errorMessage = profileError instanceof Error ? profileError.message : "Failed to load profile";

    return (
      <div className="container mx-auto px-4 py-8">
        <div className="max-w-4xl mx-auto">
          <div className="text-center py-12">
            <h1 className="text-2xl font-bold mb-4">Profile not found</h1>
            <p className="text-gray-600 dark:text-gray-400 mb-6">{errorMessage}</p>
            <Link href="/profiles">
              <Button>← Back to Profiles</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // No data state or unauthorized access
  if (!profileData || !isProfileOwner) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="max-w-4xl mx-auto">
          <div className="text-center py-12">
            <h1 className="text-2xl font-bold mb-4">Access Denied</h1>
            <p className="text-gray-600 dark:text-gray-400 mb-6">
              You can only edit your own profile settings.
            </p>
            <Link href={`/profiles/${username}`}>
              <Button>← Back to Profile</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const profile: Profile = profileData;

  return (
    <div className="container mx-auto px-3 sm:px-4 py-4 sm:py-6 md:py-8">
      <div className="max-w-4xl mx-auto">
        {/* Back button */}
        <Link href={`/profiles/${username}`} className="inline-block mb-4 sm:mb-6">
          <Button
            variant="ghost"
            size="sm"
            className="h-8 sm:h-9 px-2 sm:px-3 text-sm touch-manipulation"
          >
            <ArrowLeft className="mr-1 sm:mr-2 h-4 w-4" />
            <span className="hidden xs:inline">Back to Profile</span>
            <span className="xs:hidden">Back</span>
          </Button>
        </Link>

        {/* Settings Page */}
        <Card className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl border-white/20 dark:border-slate-700/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings className="w-5 h-5" />
              Account Settings
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-gray-600 dark:text-gray-400 mb-6">
              Manage your account preferences and personal information
            </p>
            <AuthProtectedPage>
              <UserSettingsForm onProfileUpdate={handleProfileUpdate} />
            </AuthProtectedPage>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}