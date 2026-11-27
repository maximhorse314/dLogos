"use client";

import { useState, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import useSWR from "swr";
import useSWRMutation from "swr/mutation";
import { mutate } from "swr";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ReloadIcon } from "@radix-ui/react-icons";
import { toast } from "@/components/ui/use-toast";
import { LinkIcon, X, Save, Mail } from "lucide-react";
import { useAuthState } from "@/hooks/useAuthState";
import AuthProtectedPage from "@/components/auth/AuthProtectedPage";
import { frontendAuthService } from "@/services/frontendAuthService";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import type { Petition } from "@/interfaces/petition";

// Mutation function for updating a petition schedule
async function updatePetitionSchedule(url: string, { arg }: { arg: any }) {
  const { session, data } = arg;

  const response = await fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(data),
  });

  return response.json();
}

function useRedirectPath() {
  const params = useParams();
  return `/petitions/${params?.slug}`;
}

const SchedulePetitionPage = () => {
  const router = useRouter();
  const params = useParams();
  const petitionSlug = params?.slug as string;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [formData, setFormData] = useState({
    location: "",
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const { userInfo } = useAuthState();
  const [formInitialized, setFormInitialized] = useState(false);
  const [scheduledDate, setScheduledDate] = useState<Date | undefined>(undefined);

  // Use SWR to fetch petition data
  const { data: response, error, isValidating } = useSWR<{ success: boolean, data: Petition }>(
    petitionSlug ? `/api/v2/petitions/${petitionSlug}` : null
  );

  // Use SWR mutation hook for updating
  const { trigger: triggerUpdatePetition, isMutating } = useSWRMutation(
    petitionSlug ? `/api/v2/petitions/${petitionSlug}/schedule` : null,
    updatePetitionSchedule
  );

  // Initialize form data only once when petition data is first loaded
  useEffect(() => {
    const checkAuth = async () => {
      if (!response || !userInfo) return;

      if (response?.success && response.data) {
        const petition = response.data;

        // Only set form data once when petition data is first loaded
        // This prevents overwriting user inputs during editing
        if (!formInitialized) {
          setFormData(prev => ({
            ...prev,
            location: petition.location || "",
          }));

          // Set scheduled date if it exists
          if (petition.scheduled_at) {
            setScheduledDate(new Date(petition.scheduled_at));
          }

          setFormInitialized(true);
        }

        // Authorization check
        try {
          const { data, error } = await frontendAuthService.getSession();
          const isCreator = petition.creator?.supabase_user_id === data.session?.user?.id;
          setIsAuthorized(isCreator);

          if (!isCreator) {
            console.warn("User is not the creator of this petition");
          }
        } catch (error) {
          console.error("Error checking authorization:", error);
          setIsAuthorized(false);
        }

        setIsLoading(false);
      } else if (response && !response.success) {
        toast({
          title: "Error",
          description: "Failed to load petition data. Please try again later.",
          variant: "destructive",
        });
        setIsLoading(false);
      }
    };

    checkAuth();
  }, [response, userInfo, formInitialized]);

  useEffect(() => {
    const shouldRedirect = !isLoading && !isValidating && !isAuthorized && response;

    if (shouldRedirect) {
      toast({
        title: "Unauthorized",
        description: "You do not have permission to schedule this petition.",
        variant: "destructive",
      });
      router.push(`/petitions/${petitionSlug}`);
    }
  }, [isLoading, isAuthorized, petitionSlug, router, isValidating, response]);

  // Handle form input changes
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  // Handle navigation to petition page
  const handleNavigateToPetition = () => {
    // Using window.location for a more direct navigation approach
    window.location.href = `/petitions/${petitionSlug}`;
  };

  // Submit form to update petition schedule
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFormError("");

    try {
      const { data, error: sessionError } = await frontendAuthService.getSession();
      
      if (sessionError || !data.session) {
        throw new Error("Authentication required. Please sign in.");
      }

      // Combine all the data
      const updateData = {
        scheduled_at: scheduledDate ? scheduledDate.toISOString() : null,
        location: formData.location || null,
      };

      // Call the API to update the petition
      const result = await triggerUpdatePetition({
        session: data.session,
        data: updateData
      });

      if (result.success) {
        toast({
          title: "Success",
          description: "Schedule updated successfully",
        });
        
        // Set local storage flag to indicate update was successful
        try {
          localStorage.setItem("petitionUpdated", "true");
          localStorage.setItem("lastUpdatedPetitionSlug", petitionSlug);
        } catch (e) {
          console.error("Failed to set localStorage:", e);
        }
        
        // Navigate back to petition page using window.location
        handleNavigateToPetition();
      } else {
        setFormError(result.message || result.error || "Failed to update petition schedule. Please try again later.");
      }
    } catch (error: any) {
      console.error("Error updating petition schedule:", error);
      setFormError(error.message || "An unexpected error occurred. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Show loading state
  if (isLoading || isValidating) {
    return (
      <div className="max-w-4xl mx-auto flex items-center justify-center py-16">
        <div className="text-center">
          <ReloadIcon className="h-8 w-8 animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground">Loading petition data...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-3xl font-bold">Schedule Conversation</h1>
        <Button 
          variant="ghost" 
          onClick={handleNavigateToPetition}
          className="flex items-center gap-2"
        >
          <X size={16} />
          Cancel
        </Button>
      </div>

      <Card>
        <CardHeader>
          <h2 className="text-xl font-semibold">{response?.data.title}</h2>
        </CardHeader>
        <CardContent>
          {formError && (
            <div className="bg-destructive/10 text-destructive p-4 rounded-md mb-6">
              {formError}
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-8">
            <div className="grid md:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label className="block text-sm font-medium mb-1">
                  Scheduled Date & Time
                </label>
                <DateTimePicker
                  date={scheduledDate}
                  setDate={setScheduledDate}
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="location" className="block text-sm font-medium mb-1">
                  Meeting Location (URL)
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <LinkIcon className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <input
                    type="url"
                    id="location"
                    name="location"
                    value={formData.location}
                    onChange={handleChange}
                    className="w-full pl-10 px-4 py-2 border border-input rounded-md focus:ring-ring focus:border-ring bg-background"
                    placeholder="https://zoom.us/j/123456789"
                  />
                </div>
                <p className="text-sm text-muted-foreground mt-1">
                  Enter a URL where supporters can join the conversation (e.g., Zoom, Google Meet)
                </p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              When a conversation is secheduled, we will send an email to all signers who have opted-in to be notified with event details.
            </p>
            {/* Submit */}
            <div className="pt-4 border-t border-border">
              <div className="flex justify-end">
                <Button
                  variant="outline"
                  type="button"
                  onClick={handleNavigateToPetition}
                  className="mr-4"
                >
                  Cancel
                </Button>
                
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className={isSubmitting ? "opacity-75 cursor-not-allowed" : ""}
                >
                  {isSubmitting ? (
                    <>
                      <ReloadIcon className="h-4 w-4 mr-2 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4 mr-2" />
                      Save
                    </>
                  )}
                </Button>
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

    </div>
  );
};

export default function SchedulePetitionPageContainer() {
  const redirectPath = useRedirectPath();

  return (
    <AuthProtectedPage redirectPath={redirectPath}>
      <SchedulePetitionPage />
    </AuthProtectedPage>
  );
}
