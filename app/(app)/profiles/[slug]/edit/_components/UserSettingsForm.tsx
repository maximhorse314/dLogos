"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import * as z from "zod";
import { Loader2 } from "lucide-react";
import { ReloadIcon, CheckCircledIcon } from "@radix-ui/react-icons";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useToast } from "@/components/ui/use-toast";
import type { StoredUserInfo as UserInfo } from "@/utils/userStorage";
import { useAuthState } from "@/hooks/useAuthState";
import { useTwitter } from "@/hooks/useTwitter";
import { updateUserInfo } from "@/utils/userStorage";
import { frontendAuthService } from "@/services/frontendAuthService";
import type { OwnProfile } from "@/services/profiles/writes";
import { uploadAvatar as putAvatar } from "@/lib/storage/avatarUpload";
import { updateOwnProfile } from "@/app/_shared/profile/actions";
import { requestEmailChange } from "@/app/_shared/auth/actions";
import { LazyToaster } from "@/app/(app)/_components/shell/islands/LazyToaster";
import { resolveAvatarSrc } from "@/app/_shared/primitives/avatars";

const formSchema = z.object({
  bio: z.string().max(500, "Bio must be 500 characters or less"),
  first_name: z.string().min(1, "First name is required"),
  last_name: z.string(),
});

type FieldErrors = Partial<Record<keyof z.infer<typeof formSchema>, string>>;
type Toast = ReturnType<typeof useToast>["toast"];

const X_PATH =
  "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z";

/** The Twitter card (declared inside the Pages form; hoisted so it keeps its identity across renders). */
function TwitterHandleCard({
  x_handle,
  onRemove,
  onConnect,
  isRemoving,
  toast,
}: {
  x_handle?: string | null;
  onRemove: () => Promise<unknown> | void;
  onConnect: () => void;
  isRemoving: boolean;
  toast: Toast;
}) {
  const handleRemoveTwitter = async () => {
    try {
      await onRemove();
      toast({
        title: "Twitter handle removed",
        description: "Your Twitter handle has been unlinked from your account.",
      });
    } catch {
      toast({ title: "Error", description: "Failed to remove Twitter handle.", variant: "destructive" });
    }
  };

  if (x_handle) {
    return (
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex justify-between">
            Twitter Connected <CheckCircledIcon className="text-green-600" />
          </CardTitle>
          <CardDescription>Your Twitter handle is linked to your account.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-3 p-4 bg-muted rounded-md">
            <div className="flex-shrink-0">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="#555555" xmlns="http://www.w3.org/2000/svg">
                <path d={X_PATH} />
              </svg>
            </div>
            <div>
              <div className="font-medium">{x_handle}</div>
              <div className="text-sm text-muted-foreground">Connected to your account</div>
            </div>
          </div>
        </CardContent>
        <CardFooter>
          <Button variant="destructive" size="sm" onClick={handleRemoveTwitter} disabled={isRemoving}>
            {isRemoving && <ReloadIcon className="mr-2 h-4 w-4 animate-spin" />}
            Remove Connection
          </Button>
        </CardFooter>
      </Card>
    );
  }

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Twitter Account</CardTitle>
        <CardDescription>Connect your Twitter account to verify your identity and share petitions easily.</CardDescription>
      </CardHeader>
      <CardContent className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex-shrink-0">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="#555555" xmlns="http://www.w3.org/2000/svg">
              <path d={X_PATH} />
            </svg>
          </div>
          <div>
            <div className="font-medium">Twitter</div>
            <div className="text-sm text-muted-foreground">Not connected</div>
          </div>
        </div>
        <Button type="button" onClick={onConnect} variant="outline" className="gap-2">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" xmlns="http://www.w3.org/2000/svg">
            <path d={X_PATH} />
          </svg>
          Link your Twitter
        </Button>
      </CardContent>
    </Card>
  );
}

/**
 * The account settings form. The profile comes from the server (the page's viewer hole, the viewer's own
 * row); saves, the avatar's file name and an X unlink go through `updateOwnProfile` (the identity
 * cookie's profile, captured on the server); the photo itself is uploaded to Storage from the browser
 * (`lib/storage/avatarUpload.ts`); the email change and the X link stay Supabase Auth calls.
 * An account with no email sees a note, no control.
 */
export function UserSettingsForm({ initialProfile, onSlugChange }: { initialProfile: OwnProfile; onSlugChange?: (slug: string) => void }) {
  const { userInfo } = useAuthState();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const { linkTwitter } = useTwitter();
  const [unlinking, setUnlinking] = useState(false);
  const [profile, setProfile] = useState<OwnProfile>(initialProfile);
  const [uploading, setUploading] = useState(false);
  // No visible control: it stays as loaded unless a save is refused for a missing X link.
  const [isPublic, setIsPublic] = useState(initialProfile.is_public);
  // A bare filename resolves to the avatars bucket, a full or old proxied URL to its source.
  const [avatarUrl, setAvatarUrl] = useState<string | null>(() => resolveAvatarSrc(initialProfile.image_url));
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState<string>("");
  const [showEmailChange, setShowEmailChange] = useState<boolean>(false);
  const [emailChangeLoading, setEmailChangeLoading] = useState<boolean>(false);

  // Making a profile public is refused when a reserved (scraped) profile holds the handle.
  // (`getOwnProfile` answers whether one does.)
  const profileHandle = profile.x_handle;
  const shownPublicError =
    isPublic && profileHandle && isPublic !== profile.is_public && profile.reservedHandleTaken
      ? "A simulated profile with this X handle already exists. You can claim it instead of creating a new one."
      : null;

  const uploadAvatar = async (file: File) => {
    try {
      if (!userInfo) return;
      setUploading(true);
      const fileExt = file.name.split(".").pop();
      const userDeepId = userInfo.supabase_user_id || userInfo.dynamic_user_id;
      if (!userDeepId) {
        throw new Error("No user ID available. User must be authenticated with either Supabase or Dynamic.");
      }
      const fileName = `${userDeepId}_${Math.random().toString(36).substring(2)}.${fileExt}`;
      const { publicUrl, error } = await putAvatar(fileName, file);
      if (error || !publicUrl) throw error ?? new Error("Failed to get upload data");

      setAvatarUrl(publicUrl);
      updateUserInfo({ image_url: publicUrl });

      const saved = await updateOwnProfile({ surface: "settings", patch: { image_url: fileName } });
      if (!saved.success) throw new Error(saved.message);

      toast({ title: "Success", description: "Profile picture updated successfully." });
    } catch (error) {
      console.error("Error uploading avatar:", error);
      toast({ title: "Error", description: "Failed to upload profile picture. Please try again.", variant: "destructive" });
    } finally {
      setUploading(false);
      setPreviewUrl(null);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files || event.target.files.length === 0) return;
    const file = event.target.files[0];
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "Error", description: "File size must be less than 5MB", variant: "destructive" });
      return;
    }
    const validTypes = ["image/jpeg", "image/png", "image/jpg", "image/gif"];
    if (!validTypes.includes(file.type)) {
      toast({ title: "Error", description: "File must be JPEG, PNG, or GIF", variant: "destructive" });
      return;
    }
    setPreviewUrl(URL.createObjectURL(file));
    void uploadAvatar(file);
  };

  const saveProfile = async (_prev: FieldErrors, form: FormData): Promise<FieldErrors> => {
    if (!userInfo) return {};
    const parsed = formSchema.safeParse({
      bio: form.get("bio"),
      first_name: form.get("first_name"),
      last_name: form.get("last_name"),
    });
    if (!parsed.success) {
      const fields = parsed.error.flatten().fieldErrors;
      return { bio: fields.bio?.[0], first_name: fields.first_name?.[0], last_name: fields.last_name?.[0] };
    }
    const data = parsed.data;
    if (isPublic && !profile.x_handle) {
      toast({
        title: "Error",
        description: "You must link your Twitter account to make your profile public.",
        variant: "destructive",
      });
      setIsPublic(false);
      return {};
    }
    try {
      const saved = await updateOwnProfile({ surface: "settings", patch: { ...data, is_public: isPublic } });
      if (!saved.success) {
        toast({ title: "Error", description: saved.message, variant: "destructive" });
        return {};
      }
      const updatedProfile = saved.data;
      setProfile(updatedProfile);

      const userInfoUpdates: Partial<UserInfo> = { first_name: data.first_name, last_name: data.last_name };
      if (updatedProfile?.username && updatedProfile.username !== userInfo.username) {
        userInfoUpdates.username = updatedProfile.username;
      }
      updateUserInfo(userInfoUpdates);

      if (updatedProfile?.slug) onSlugChange?.(updatedProfile.slug);

      toast({ title: "Success", description: "Profile updated successfully." });
    } catch (error) {
      console.error("Error updating profile:", error);
      toast({ title: "Error", description: "Failed to update profile. Please try again.", variant: "destructive" });
    }
    return {};
  };
  const [errors, save, saveLoading] = useActionState(saveProfile, {});

  // Dispatched by hand, not through `<form action>`, which would reset the fields after every submit.
  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => save(form));
  };

  /** Removes the X link from the profile (`updateOwnProfile`). */
  const unlinkX = async () => {
    setUnlinking(true);
    try {
      const saved = await updateOwnProfile({ surface: "settings", patch: { x_handle: null } });
      if (!saved.success) throw new Error(saved.message);
      setProfile(saved.data);
      updateUserInfo({ x_handle: undefined });
      toast({ title: "Success", description: "X connection removed successfully." });
    } catch (error) {
      console.error("Error removing X connection:", error);
      toast({ title: "Error", description: "Failed to remove X connection.", variant: "destructive" });
    } finally {
      setUnlinking(false);
    }
  };

  const getInitials = () => {
    if (profile.first_name && profile.last_name) {
      return `${profile.first_name[0]}${profile.last_name[0]}`.toUpperCase();
    }
    return userInfo?.email?.substring(0, 2).toUpperCase() || "U";
  };

  const handleEmailChange = async () => {
    if (!newEmail) {
      toast({ title: "Invalid email", description: "Please enter a valid email address.", variant: "destructive" });
      return;
    }
    if (newEmail === userInfo?.email) {
      toast({ title: "Invalid email", description: "Please enter a different email address.", variant: "destructive" });
      return;
    }
    setEmailChangeLoading(true);
    try {
      // Supabase mints the confirmation link; our server sends it to the new address (services/auth).
      const token = (await frontendAuthService.getSession()).data.session?.access_token ?? "";
      const sent = await requestEmailChange(token, { email: newEmail });
      if (!sent.success) throw new Error(sent.message);
      toast({ title: "Verification email sent", description: sent.message });
      setShowEmailChange(false);
      setNewEmail("");
    } catch (error: unknown) {
      console.error("Error updating email:", error);
      toast({
        title: "Error",
        description: (error instanceof Error && error.message) || "Failed to update email. Please try again.",
        variant: "destructive",
      });
    } finally {
      setEmailChangeLoading(false);
    }
  };

  // Email change notifications from the auth service.
  useEffect(() => {
    const unsubscribe = frontendAuthService.onEmailChange((changedEmail) => {
      updateUserInfo({ email: changedEmail });
      toast({ title: "Email updated", description: "Your email has been successfully updated to " + changedEmail });
    });
    return () => unsubscribe();
  }, []);

  return (
    <div className="space-y-6">
      <LazyToaster />
      <Card>
        <CardHeader>
          <CardTitle>Profile Picture</CardTitle>
          <CardDescription>Update your profile picture. Supported formats: JPEG, PNG, GIF (max 5MB).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col items-center space-y-4">
            <Avatar className="h-32 w-32">
              <AvatarImage src={previewUrl || avatarUrl || ""} alt="Profile" />
              <AvatarFallback className="text-2xl">{getInitials()}</AvatarFallback>
            </Avatar>
            <div className="space-y-2">
              <input
                type="file"
                id="avatar"
                ref={fileInputRef}
                accept="image/png,image/jpeg,image/gif"
                onChange={handleFileChange}
                className="hidden"
              />
              <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                {uploading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  "Change Picture"
                )}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <form onSubmit={onSubmit}>
        <Card>
          <CardHeader>
            <CardTitle>Profile Information</CardTitle>
            <CardDescription>Update your profile information. Your bio is limited to 500 characters.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <div className="flex justify-between">
                <Label htmlFor="email">Email</Label>
                {!showEmailChange && userInfo?.email && (
                  <Button variant="link" type="button" className="text-xs p-0 h-auto" onClick={() => setShowEmailChange(true)}>
                    Change Email
                  </Button>
                )}
              </div>

              {showEmailChange && userInfo?.email ? (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <Label htmlFor="newEmail" className="sr-only">
                      New Email
                    </Label>
                    <Input
                      id="newEmail"
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="Enter new email address"
                      required
                    />
                    <p className="text-xs text-muted-foreground">
                      You&apos;ll need to verify your new email address before the change takes effect.
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" disabled={emailChangeLoading} onClick={handleEmailChange}>
                      {emailChangeLoading ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Sending...
                        </>
                      ) : (
                        "Send Verification"
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setShowEmailChange(false);
                        setNewEmail("");
                      }}
                      disabled={emailChangeLoading}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : userInfo?.email ? (
                <>
                  <Input
                    id="email"
                    value={userInfo?.email || ""}
                    disabled
                    className="bg-muted cursor-not-allowed"
                    placeholder="your.email@example.com"
                  />
                  <p className="text-xs text-muted-foreground">This email is used for account verification and notifications.</p>
                </>
              ) : (
                <div className="bg-muted p-3 rounded-md">
                  <p className="text-sm font-medium">No email connected</p>
                  <p className="text-xs text-muted-foreground">
                    This account has no email, so dLogos can&apos;t send it notifications.
                  </p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="firstName" className="flex items-center gap-1">
                  First Name
                  <span className="text-red-500">*</span>
                </Label>
                <Input id="firstName" name="first_name" defaultValue={initialProfile.first_name || ""} placeholder="Your first name" required />
                {errors.first_name && <p className="text-sm text-red-500">{errors.first_name}</p>}
              </div>

              <div className="space-y-2">
                <Label htmlFor="lastName" className="flex items-center gap-1">
                  Last Name
                </Label>
                <Input id="lastName" name="last_name" defaultValue={initialProfile.last_name || ""} placeholder="Your last name" />
                {errors.last_name && <p className="text-sm text-red-500">{errors.last_name}</p>}
              </div>
            </div>

            <TwitterHandleCard
              x_handle={userInfo?.x_handle || ""}
              onRemove={unlinkX}
              onConnect={linkTwitter}
              isRemoving={unlinking}
              toast={toast}
            />

            <div className="space-y-2">
              <div className="flex justify-between">
                <Label htmlFor="bio">Bio</Label>
                <span className="text-xs text-muted-foreground">Max 500 characters</span>
              </div>
              <Textarea
                id="bio"
                name="bio"
                defaultValue={initialProfile.bio || ""}
                placeholder="Tell us about yourself"
                rows={4}
                className="resize-none"
              />
              {errors.bio && <p className="text-sm text-red-500">{errors.bio}</p>}
              {isPublic && !profile.bio && (
                <p className="text-xs text-muted-foreground">
                  If you don&apos;t provide a bio, we&apos;ll generate one for you based on your public information.
                </p>
              )}
            </div>
          </CardContent>
          <CardFooter className="flex justify-end">
            <Button type="submit" disabled={saveLoading || !!shownPublicError}>
              {saveLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save Changes"
              )}
            </Button>
          </CardFooter>
        </Card>
      </form>
    </div>
  );
}
