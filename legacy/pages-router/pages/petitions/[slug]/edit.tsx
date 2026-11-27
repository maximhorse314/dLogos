"use client";

import { useState, useEffect } from "react";
import { useRouter, useParams } from "next/navigation";
import useSWR from "swr";
import useSWRMutation from "swr/mutation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ReloadIcon, PlusIcon } from "@radix-ui/react-icons";
import { toast } from "@/components/ui/use-toast";
import { X, Save, EyeOff, Loader2 } from "lucide-react";
import { useAuthState } from "@/hooks/useAuthState";
import AuthProtectedPage from "@/components/auth/AuthProtectedPage";
import { MediaGrid } from "@/components/petition/MediaGrid";
import { frontendAuthService } from "@/services/frontendAuthService";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fetchYouTubeVideoData, isYouTubeUrl } from "@/utils/youtube";
import { SpeakerLookup, SpeakerData } from "@/components/SpeakerLookup";
import { getFEAccessToken } from "@/utils/auth";

// Interfaces
import type { Petition, MediaItem } from "@/interfaces/petition";

// Custom interface for speakers with optional id for new items
interface EditablePetitionSpeaker {
  id?: string;
  petition_id?: string;
  name?: string;
  bio?: string;
  image_url?: string;
  relevance?: string;
  x_handle?: string;
}

// Custom interface for beneficiaries with optional id for new items
interface EditablePetitionBeneficiary {
  id?: string;
  petition_id?: string;
  name: string;
  description: string;
  image_url?: string;
  x_handle?: string;
  quote?: string;
}

// Custom interface for media with optional id for new items
interface EditableMediaItem {
  id?: string;
  type: "youtube" | "twitter" | "video" | "audio" | "tiktok" | "instagram";
  url: string;
  index: number;
  title?: string;
  description?: string;
  _delete?: boolean;
}

// Mutation function for updating a petition
async function updatePetition(url: string, { arg }: { arg: any }) {
  const { accessToken, data } = arg;

  const response = await fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${accessToken}`,
    },
    body: JSON.stringify(data),
  });

  return response.json();
}

function useRedirectPath() {
  const params = useParams();
  return `/petitions/${params?.slug}`;
}

const EditPetitionPage = () => {
  const router = useRouter();
  const params = useParams();
  const petitionSlug = params?.slug as string;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [formData, setFormData] = useState({
    title: "",
    hook: "",
    description: "",
    image_url: "",
    goal_amount: "",
    location: "",
    beneficiary_name: "",
    beneficiary_description: "",
    beneficiary_image_url: "",
    beneficiary_x_handle: "",
    media_url: "",
    topic: "",
  });
  const [speakers, setSpeakers] = useState<Array<EditablePetitionSpeaker>>([]);
  const [beneficiaries, setBeneficiaries] = useState<Array<EditablePetitionBeneficiary>>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [deletedSpeakers, setDeletedSpeakers] = useState<string[]>([]);
  const [deletedBeneficiaries, setDeletedBeneficiaries] = useState<string[]>([]);
  const [deletedMedia, setDeletedMedia] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const { userInfo } = useAuthState();
  const [formInitialized, setFormInitialized] = useState(false);
  const [topics, setTopics] = useState<string[]>([]);
  const [isPetitionHidden, setIsPetitionHidden] = useState(false);
  const [isPetitionHot, setIsPetitionHot] = useState(false);
  const [showHideConfirmation, setShowHideConfirmation] = useState(false);
  const [pendingHideState, setPendingHideState] = useState(false);  
  const [loadingVideoData, setLoadingVideoData] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);

  // Use SWR to fetch petition data by slug first
  const { data: response, error, isValidating } = useSWR<{ success: boolean, data: Petition }>(
    petitionSlug ? `/api/v2/petitions/${petitionSlug}` : null
  );

  // Use SWR mutation hook for updating
  const { trigger: triggerUpdatePetition, isMutating } = useSWRMutation(
    petitionSlug ? `/api/v2/petitions/${petitionSlug}` : null,
    updatePetition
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
            title: petition.title || "",
            hook: petition.hook || "",
            description: petition.description || "",
            image_url: petition.image_url || "",
            goal_amount: petition.goal_amount ? petition.goal_amount.toString() : "",
            location: petition.location || "",
          }));

          // Set speakers and beneficiaries
          if (petition.speakers && petition.speakers.length > 0) {
            setSpeakers(petition.speakers);
          }

          if (petition.beneficiaries && petition.beneficiaries.length > 0) {
            setBeneficiaries(petition.beneficiaries);
          }

          // Set media
          if (petition.media && petition.media.length > 0) {
            setMedia(petition.media);
          }

          // Set topics if they exist
          if (petition.topics && petition.topics.length > 0) {
            setTopics(petition.topics);
          }
          // Set hidden and hot status
          setIsPetitionHidden(petition.status === "hidden");
          setIsPetitionHot(petition.status === "hot");

          setFormInitialized(true);
        }

        // Authorization check
        const isCreator = petition.creator_id === userInfo.id;
        setIsAuthorized(isCreator);

        if (!isCreator) {
          console.warn("User is not the creator of this petition");
        }

        setIsLoading(false);
      } else if (response && !response.success && !isRedirecting) {
        toast({
          title: "Error",
          description: "Failed to load petition data. Please try again later.",
          variant: "destructive",
        });
        setIsLoading(false);
      }
    };

    checkAuth();
  }, [response, userInfo, formInitialized, isRedirecting]);

  useEffect(() => {
    const shouldRedirect = !isLoading && !isValidating && !isAuthorized && response;

    if (shouldRedirect) {
      toast({
        title: "Unauthorized",
        description: "You do not have permission to edit this petition.",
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

  // Add a new speaker to the list
  const addSpeaker = (speakerData: SpeakerData) => {
    const newSpeaker: EditablePetitionSpeaker = {
      name: speakerData.name,
      bio: speakerData.bio,
      image_url: speakerData.image_url || "",
      relevance: speakerData.relevance || "",
      x_handle: speakerData.x_handle || "",
    };

    setSpeakers([...speakers, newSpeaker]);
  };

  const handleSpeakerFound = (speakerData: SpeakerData) => {
    // This callback is triggered when speaker data is found
    console.log("Speaker found:", speakerData);
  };

  // Delete a speaker
  const deleteSpeaker = (index: number) => {
    const speakerToDelete = speakers[index];

    // If speaker has an ID, mark it for deletion on the server
    if (speakerToDelete.id) {
      setDeletedSpeakers([...deletedSpeakers, speakerToDelete.id]);
    }

    // Remove from UI
    const updatedSpeakers = [...speakers];
    updatedSpeakers.splice(index, 1);
    setSpeakers(updatedSpeakers);
  };

  // Update an existing speaker
  const updateSpeaker = (index: number, field: string, value: string) => {
    const updatedSpeakers = [...speakers];
    updatedSpeakers[index] = {
      ...updatedSpeakers[index],
      [field]: value,
    };
    setSpeakers(updatedSpeakers);
  };

  // Add a new beneficiary
  const addBeneficiary = () => {
    if (formData.beneficiary_name) {
      const newBeneficiary: EditablePetitionBeneficiary = {
        name: formData.beneficiary_name,
        description: formData.beneficiary_description || "",
        image_url: formData.beneficiary_image_url || "",
        x_handle: formData.beneficiary_x_handle || "",
      };

      setBeneficiaries([...beneficiaries, newBeneficiary]);

      // Clear beneficiary form fields
      setFormData(prev => ({
        ...prev,
        beneficiary_name: "",
        beneficiary_description: "",
        beneficiary_image_url: "",
        beneficiary_x_handle: "",
      }));
    }
  };

  // Delete a beneficiary
  const deleteBeneficiary = (index: number) => {
    const beneficiaryToDelete = beneficiaries[index];

    // If beneficiary has an ID, mark it for deletion on the server
    if (beneficiaryToDelete.id) {
      setDeletedBeneficiaries([...deletedBeneficiaries, beneficiaryToDelete.id]);
    }

    // Remove from UI
    const updatedBeneficiaries = [...beneficiaries];
    updatedBeneficiaries.splice(index, 1);
    setBeneficiaries(updatedBeneficiaries);
  };

  // Update an existing beneficiary
  const updateBeneficiary = (index: number, field: string, value: string) => {
    const updatedBeneficiaries = [...beneficiaries];
    updatedBeneficiaries[index] = {
      ...updatedBeneficiaries[index],
      [field]: value,
    };
    setBeneficiaries(updatedBeneficiaries);
  };

  // Add function to handle topic input
  const handleTopicKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Add topic when Enter or comma is pressed
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();

      const newTopic = formData.topic.trim();

      if (newTopic && !topics.includes(newTopic)) {
        setTopics(prev => [...prev, newTopic]);
        setFormData(prev => ({ ...prev, topic: "" }));
      }
    }
    // Remove last topic when Backspace is pressed on empty input
    else if (e.key === "Backspace" && formData.topic === "" && topics.length > 0) {
      setTopics(prev => prev.slice(0, -1));
    }
  };

  // Add function to handle topic deletion
  const removeTopic = (topicToRemove: string) => {
    setTopics(prev => prev.filter(topic => topic !== topicToRemove));
  };

  // Handle pasting comma-separated topics
  const handleTopicPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pastedText = e.clipboardData.getData("text");

    // Split by commas and handle each topic
    const pastedTopics = pastedText.split(",").map(t => t.trim()).filter(t => t !== "");

    if (pastedTopics.length) {
      // Add only unique topics
      const uniqueNewTopics = pastedTopics.filter(t => !topics.includes(t));
      if (uniqueNewTopics.length) {
        setTopics(prev => [...prev, ...uniqueNewTopics]);
      }
    }
  };

  // Handler for confirming the hide action
  const confirmHide = () => {
    setIsPetitionHidden(pendingHideState);
    setShowHideConfirmation(false);

    // Show toast notification
    toast({
      title: "Petition Hidden",
      description: "Your petition will no longer appear on the home page but can still be accessed via direct link.",
      duration: 5000,
    });
  };

  // Handler for the hide petition toggle
  const handleHideToggle = (checked: boolean) => {
    // Store the pending state
    setPendingHideState(checked);

    // If toggling to hidden, show confirmation dialog
    if (checked) {
      setShowHideConfirmation(true);
    } else {
      // If making visible, apply directly
      setIsPetitionHidden(checked);

      // Show toast notification
      toast({
        title: "Petition Visible",
        description: "Your petition will now appear on the home page for everyone to see.",
        duration: 5000,
      });
    }
  };

  // Add a media item
  const addMedia = async () => {
    if (formData.media_url) {
      // Basic URL validation
      const urlPattern = /^https?:\/\/.+/i;
      if (!urlPattern.test(formData.media_url)) {
        toast({
          title: "Invalid URL",
          description: "Please enter a valid URL starting with http:// or https://",
          variant: "destructive",
        });
        return;
      }

      // Detect media type based on URL
      let mediaType: "youtube" | "twitter" | "video" | "audio" | "tiktok" | "instagram" = "video";
      let title = "";
      let description = "";

      if (isYouTubeUrl(formData.media_url)) {
        mediaType = "youtube";
        title = "YouTube Video";

        // Set loading state for YouTube videos
        setLoadingVideoData(true);

        try {
          // Fetch YouTube video data
          const videoData = await fetchYouTubeVideoData(formData.media_url);
          if (videoData) {
            title = videoData.title;
            description = `By ${videoData.author_name}`;
          }
        } catch (error) {
          console.error("Error fetching YouTube video data:", error);
          toast({
            title: "Could not fetch video details",
            description: "Video will be added with default title",
            variant: "default",
          });
        } finally {
          setLoadingVideoData(false);
        }
      } else if (/twitter\.com|x\.com/i.test(formData.media_url)) {
        mediaType = "twitter";
        title = "Twitter Post";
      } else if (/tiktok\.com|vm\.tiktok\.com/i.test(formData.media_url)) {
        mediaType = "tiktok";
        title = "TikTok Video";
      } else if (/instagram\.com/i.test(formData.media_url)) {
        mediaType = "instagram";
        title = "Instagram Post";
      }

      const newMediaItem: EditableMediaItem = {
        type: mediaType,
        url: formData.media_url,
        index: media.length,
        title,
        description,
      };

      setMedia([...media, newMediaItem]);
      setFormData(prev => ({
        ...prev,
        media_url: "",
      }));

      toast({
        title: "Media Added",
        description: `${mediaType === "youtube" ? "YouTube video" : mediaType === "tiktok" ? "TikTok video" : mediaType === "instagram" ? "Instagram post" : "Media item"} added successfully`,
      });
    }
  };

  // Delete a media item
  const deleteMedia = (index: number) => {
    const mediaToDelete = media[index];

    // If media has an ID, mark it for deletion on the server
    if (mediaToDelete.id) {
      setDeletedMedia([...deletedMedia, mediaToDelete.id]);
    }

    // Remove from UI
    const updatedMedia = [...media];
    updatedMedia.splice(index, 1);

    // Update indices of remaining items
    const reindexedMedia = updatedMedia.map((item, idx) => ({
      ...item,
      index: idx,
    }));

    setMedia(reindexedMedia);
  };

  // Update an existing media item
  const updateMedia = (index: number, field: string, value: string | number) => {
    const updatedMedia = [...media];
    updatedMedia[index] = {
      ...updatedMedia[index],
      [field]: value,
    };
    setMedia(updatedMedia);
  };

  // Move media item up or down for reordering
  const moveMedia = (index: number, direction: "up" | "down") => {
    const newIndex = direction === "up" ? index - 1 : index + 1;

    if (newIndex < 0 || newIndex >= media.length) return;

    const updatedMedia = [...media];
    const [movedItem] = updatedMedia.splice(index, 1);
    updatedMedia.splice(newIndex, 0, movedItem);

    // Update indices
    const reindexedMedia = updatedMedia.map((item, idx) => ({
      ...item,
      index: idx,
    }));

    setMedia(reindexedMedia);
  };

  // Submit form to update petition
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFormError("");
    console.log("Form submission started:", new Date().toISOString());

    try {
      const accessToken = await getFEAccessToken();

      // Validate goal amount is a number
      const goalAmount = parseFloat(formData.goal_amount);
      if (isNaN(goalAmount) || goalAmount <= 0) {
        setFormError("Goal amount must be a positive number");
        setIsSubmitting(false);
        return;
      }

      // Combine all the data
      console.log("Preparing update data...");
      const updateData = {
        title: formData.title,
        hook: formData.hook,
        description: formData.description,
        image_url: formData.image_url,
        goal_amount: goalAmount,
        status: isPetitionHidden ? "hidden" : (isPetitionHot ? "hot" : "active"),
        topics,
        location: formData.location || null,
        speakers: speakers.map(speaker => {
          if (speaker.id) {
            return {
              id: speaker.id,
              name: speaker.name,
              bio: speaker.bio,
              image_url: speaker.image_url,
              relevance: speaker.relevance,
              x_handle: speaker.x_handle,
            };
          }
          return {
            name: speaker.name,
            bio: speaker.bio,
            image_url: speaker.image_url,
            relevance: speaker.relevance,
            x_handle: speaker.x_handle,
          };
        }),
        deletedSpeakers,
        beneficiaries: beneficiaries.map(beneficiary => {
          if (beneficiary.id) {
            return {
              id: beneficiary.id,
              name: beneficiary.name,
              description: beneficiary.description,
              image_url: beneficiary.image_url,
              x_handle: beneficiary.x_handle,
            };
          }
          return {
            name: beneficiary.name,
            description: beneficiary.description,
            image_url: beneficiary.image_url,
            x_handle: beneficiary.x_handle,
          };
        }),
        deletedBeneficiaries,
        media: media.map(item => ({
          id: item.id,
          type: item.type,
          url: item.url,
          index: item.index,
          title: item.title,
          description: item.description,
        })),
        deletedMedia,
      };
      console.log("Update data prepared:", new Date().toISOString());
      console.log("Data summary:", {
        speakers: updateData.speakers.length,
        deletedSpeakers: updateData.deletedSpeakers.length,
        beneficiaries: updateData.beneficiaries.length,
        deletedBeneficiaries: updateData.deletedBeneficiaries.length,
        media: updateData.media.length,
        deletedMedia: updateData.deletedMedia.length,
        hasLocation: !!updateData.location
      });

      // Call the API to update the petition
      console.log("Calling API to update petition...");
      const result = await triggerUpdatePetition({
        accessToken,
        data: updateData
      });
      console.log("API call completed:", new Date().toISOString());

      if (result.success) {
        console.log("Update successful, redirecting to petition page");

        // Get the updated slug from the API response
        const updatedSlug = result.data?.slug || petitionSlug;

        // Set local storage flag to indicate update was successful
        try {
          localStorage.setItem("petitionUpdated", "true");
          localStorage.setItem("lastUpdatedPetitionSlug", updatedSlug);
          console.log("Set localStorage flags for petition update");
        } catch (e) {
          console.error("Failed to set localStorage:", e);
        }

        // Set redirecting state to prevent error toast on redirect
        setIsRedirecting(true);

        // Use router.push with the updated slug from API response
        router.push(`/petitions/${updatedSlug}`);
      } else {
        console.error("API returned error:", result.error);
        setFormError(result.message || result.error || "Failed to update petition. Please try again later.");
      }
    } catch (error: any) {
      console.error("Error updating petition:", error);
      setFormError(error.message || "An unexpected error occurred. Please try again.");
    } finally {
      console.log("Form submission ended:", new Date().toISOString());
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
        <h1 className="text-3xl font-bold">Edit Petition</h1>
        <Button
          variant="ghost"
          onClick={() => {
            router.push(`/petitions/${petitionSlug}`);
          }}
          className="flex items-center gap-2"
        >
          <X size={16} />
          Cancel
        </Button>
      </div>

      <Card>
        <CardHeader>
          <h2 className="text-xl font-semibold">Update your petition</h2>
          <p className="text-muted-foreground">Make changes to your petition details below</p>
        </CardHeader>
        <CardContent>
          {formError && (
            <div className="bg-destructive/10 text-destructive p-4 rounded-md mb-6">
              {formError}
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-8">
            {/* Basic Information */}
            <section>
              <h3 className="text-lg font-medium mb-4">Basic Information</h3>
              <div className="space-y-4">
                <div>
                  <label htmlFor="title" className="block text-sm font-medium mb-1">
                    Title *
                  </label>
                  <input
                    type="text"
                    id="title"
                    name="title"
                    value={formData.title}
                    onChange={handleChange}
                    required
                    className="w-full px-4 py-2 border border-input rounded-md focus:ring-ring focus:border-ring bg-background"
                    placeholder="Petition title"
                    minLength={5}
                    maxLength={100}
                  />
                </div>

                <div>
                  <label htmlFor="hook" className="block text-sm font-medium mb-1">
                    Hook *
                  </label>
                  <input
                    type="text"
                    id="hook"
                    name="hook"
                    value={formData.hook}
                    onChange={handleChange}
                    required
                    className="w-full px-4 py-2 border border-input rounded-md focus:ring-ring focus:border-ring bg-background"
                    placeholder="A concise, compelling statement about the petition"
                    minLength={10}
                    maxLength={500}
                  />
                  <p className="text-sm text-muted-foreground mt-1">
                    Briefly explain the urgency or impact of your petition in a single sentence
                  </p>
                </div>

                <div>
                  <label htmlFor="description" className="block text-sm font-medium mb-1">
                    Description *
                  </label>
                  <textarea
                    id="description"
                    name="description"
                    value={formData.description}
                    onChange={handleChange}
                    required
                    rows={6}
                    className="w-full px-4 py-2 border border-input rounded-md focus:ring-ring focus:border-ring bg-background"
                    placeholder="Explain why this petition matters"
                    minLength={20}
                  />
                </div>

                <div>
                  <label htmlFor="image_url" className="block text-sm font-medium mb-1">
                    Cover Image URL *
                  </label>
                  <input
                    type="url"
                    id="image_url"
                    name="image_url"
                    value={formData.image_url}
                    onChange={handleChange}
                    required
                    className="w-full px-4 py-2 border border-input rounded-md focus:ring-ring focus:border-ring bg-background"
                    placeholder="https://example.com/image.jpg"
                  />
                  <p className="text-sm text-muted-foreground mt-1">
                    Enter a valid URL for the petition cover image
                  </p>
                </div>

                <div>
                  <label htmlFor="goal_amount" className="block text-sm font-medium mb-1">
                    Target Number of Signatures *
                  </label>
                  <input
                    type="number"
                    id="goal_amount"
                    name="goal_amount"
                    value={formData.goal_amount}
                    onChange={handleChange}
                    required
                    min="1"
                    step="1"
                    className="w-full px-4 py-2 border border-input rounded-md focus:ring-ring focus:border-ring bg-background"
                    placeholder="e.g., 10000"
                  />
                </div>

                <div>
                  <label htmlFor="topic" className="block text-sm font-medium mb-1">
                    Topics
                  </label>
                  <div className="flex flex-wrap items-center gap-2 w-full px-4 py-2 border border-input rounded-md focus-within:ring-ring focus-within:border-ring bg-background">
                    {topics.map((topic, index) => (
                      <Badge
                        key={index}
                        className="flex items-center gap-1"
                        variant="secondary"
                      >
                        {topic}
                        <button
                          type="button"
                          onClick={() => removeTopic(topic)}
                          className="rounded-full ml-1 hover:bg-muted p-0.5"
                        >
                          <X size={14} />
                        </button>
                      </Badge>
                    ))}
                    <input
                      type="text"
                      id="topic"
                      name="topic"
                      value={formData.topic}
                      onChange={handleChange}
                      onKeyDown={handleTopicKeyDown}
                      onPaste={handleTopicPaste}
                      className="flex-grow bg-transparent focus:outline-none"
                      placeholder={topics.length ? "" : "Add topics separated by commas or press Enter"}
                    />
                  </div>
                  <p className="text-sm text-muted-foreground mt-1">
                    Add topics to help categorize your petition (e.g., technology, climate, education)
                  </p>
                </div>
              </div>
            </section>

            {/* Speakers */}
            <section>
              <h3 className="text-lg font-medium mb-4">Nominated Speakers</h3>

              {speakers.length > 0 && (
                <div className="mb-4 space-y-3">
                  <h4 className="font-medium">Current Nominees:</h4>
                  {speakers.map((speaker, index) => (
                    <Card key={index} className="bg-secondary/20 relative">
                      <Button
                        variant="destructive"
                        size="icon"
                        className="absolute top-2 right-2 h-6 w-6"
                        type="button"
                        onClick={() => deleteSpeaker(index)}
                      >
                        <X size={14} />
                      </Button>
                      <CardContent className="p-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs mb-1">Name</label>
                            <input
                              type="text"
                              value={speaker.name}
                              onChange={(e) => updateSpeaker(index, "name", e.target.value)}
                              className="w-full px-3 py-1 text-sm border border-input rounded-md"
                              required
                            />
                          </div>
                          <div>
                            <label className="block text-xs mb-1">Bio</label>
                            <input
                              type="text"
                              value={speaker.bio || ""}
                              onChange={(e) => updateSpeaker(index, "bio", e.target.value)}
                              className="w-full px-3 py-1 text-sm border border-input rounded-md"
                            />
                          </div>
                          <div>
                            <label className="block text-xs mb-1">Image URL</label>
                            <input
                              type="url"
                              value={speaker.image_url || ""}
                              onChange={(e) => updateSpeaker(index, "image_url", e.target.value)}
                              className="w-full px-3 py-1 text-sm border border-input rounded-md"
                            />
                          </div>
                          <div>
                            <label className="block text-xs mb-1">X Handle</label>
                            <input
                              type="text"
                              value={speaker.x_handle || ""}
                              onChange={(e) => updateSpeaker(index, "x_handle", e.target.value)}
                              className="w-full px-3 py-1 text-sm border border-input rounded-md"
                            />
                          </div>
                          <div>
                            <label className="block text-xs mb-1">Relevance</label>
                            <input
                              type="text"
                              value={speaker.relevance || ""}
                              onChange={(e) => updateSpeaker(index, "relevance", e.target.value)}
                              className="w-full px-3 py-1 text-sm border border-input rounded-md"
                            />
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}

              <div className="space-y-4 border-t border-border pt-4">
                <SpeakerLookup
                  onSpeakerFound={handleSpeakerFound}
                  onSpeakerAdd={addSpeaker}
                  showAddButton={true}
                  additionalFields={true}
                />
              </div>
            </section>

            {/* Beneficiaries */}
            <section>
              <h3 className="text-lg font-medium mb-4">Beneficiaries</h3>

              {beneficiaries.length > 0 && (
                <div className="mb-4 space-y-3">
                  <h4 className="font-medium">Current Beneficiaries:</h4>
                  {beneficiaries.map((beneficiary, index) => (
                    <Card key={index} className="bg-secondary/20 relative">
                      <Button
                        variant="destructive"
                        size="icon"
                        className="absolute top-2 right-2 h-6 w-6"
                        type="button"
                        onClick={() => deleteBeneficiary(index)}
                      >
                        <X size={14} />
                      </Button>
                      <CardContent className="p-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs mb-1">Name</label>
                            <input
                              type="text"
                              value={beneficiary.name}
                              onChange={(e) => updateBeneficiary(index, "name", e.target.value)}
                              className="w-full px-3 py-1 text-sm border border-input rounded-md"
                              required
                            />
                          </div>
                          <div>
                            <label className="block text-xs mb-1">Description</label>
                            <input
                              type="text"
                              value={beneficiary.description || ""}
                              onChange={(e) => updateBeneficiary(index, "description", e.target.value)}
                              className="w-full px-3 py-1 text-sm border border-input rounded-md"
                            />
                          </div>
                          <div>
                            <label className="block text-xs mb-1">Image URL</label>
                            <input
                              type="url"
                              value={beneficiary.image_url || ""}
                              onChange={(e) => updateBeneficiary(index, "image_url", e.target.value)}
                              className="w-full px-3 py-1 text-sm border border-input rounded-md"
                            />
                          </div>
                          <div>
                            <label className="block text-xs mb-1">X Handle</label>
                            <input
                              type="text"
                              value={beneficiary.x_handle || ""}
                              onChange={(e) => updateBeneficiary(index, "x_handle", e.target.value)}
                              className="w-full px-3 py-1 text-sm border border-input rounded-md"
                            />
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}

              <div className="space-y-4 border-t border-border pt-4">
                <h4 className="font-medium">Add New Beneficiary:</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="beneficiary_name" className="block text-sm font-medium mb-1">
                      Beneficiary Name
                    </label>
                    <input
                      type="text"
                      id="beneficiary_name"
                      name="beneficiary_name"
                      value={formData.beneficiary_name}
                      onChange={handleChange}
                      className="w-full px-4 py-2 border border-input rounded-md focus:ring-ring focus:border-ring bg-background"
                      placeholder="e.g., Climate Education Fund"
                    />
                  </div>

                  <div>
                    <label htmlFor="beneficiary_description" className="block text-sm font-medium mb-1">
                      Beneficiary Description
                    </label>
                    <input
                      type="text"
                      id="beneficiary_description"
                      name="beneficiary_description"
                      value={formData.beneficiary_description}
                      onChange={handleChange}
                      className="w-full px-4 py-2 border border-input rounded-md focus:ring-ring focus:border-ring bg-background"
                      placeholder="e.g., Supporting climate education in schools"
                    />
                  </div>

                  <div>
                    <label htmlFor="beneficiary_image_url" className="block text-sm font-medium mb-1">
                      Beneficiary Image URL
                    </label>
                    <input
                      type="url"
                      id="beneficiary_image_url"
                      name="beneficiary_image_url"
                      value={formData.beneficiary_image_url}
                      onChange={handleChange}
                      className="w-full px-4 py-2 border border-input rounded-md focus:ring-ring focus:border-ring bg-background"
                      placeholder="https://example.com/beneficiary.jpg"
                    />
                  </div>

                  <div>
                    <label htmlFor="beneficiary_x_handle" className="block text-sm font-medium mb-1">
                      Beneficiary X Handle
                    </label>
                    <input
                      type="text"
                      id="beneficiary_x_handle"
                      name="beneficiary_x_handle"
                      value={formData.beneficiary_x_handle}
                      onChange={handleChange}
                      className="w-full px-4 py-2 border border-input rounded-md focus:ring-ring focus:border-ring bg-background"
                      placeholder="@organization"
                    />
                  </div>
                </div>

                <Button
                  type="button"
                  variant="secondary"
                  onClick={addBeneficiary}
                  className="mt-2"
                  disabled={!formData.beneficiary_name}
                >
                  <PlusIcon className="h-4 w-4 mr-2" />
                  Add Beneficiary
                </Button>
              </div>
            </section>

            {/* Media */}
            <section>
              <h3 className="text-lg font-medium mb-4">Media & Social Content</h3>

              {media.length > 0 && (
                <div className="mb-4 space-y-5">
                  <h4 className="font-medium">Current Media:</h4>
                  {/* Media container with same styling as index page */}
                  <div className="w-full overflow-hidden">
                    <div className="bg-white dark:bg-gray-950/60">
                      <div className="px-0">
                        <MediaGrid
                          key={media.map(item => item.id || item.url).join(",")}
                          media={media}
                          editable={true}
                          onDelete={deleteMedia}
                          onMove={(index: number, direction: "up" | "down") => moveMedia(index, direction)}
                          onUpdate={(index: number, field: string, value: string) => updateMedia(index, field, value)}
                          maxColumns={2}
                          showDiveDeeper={false}
                          className="tweet-container"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-4 border-t border-border pt-4">
                <div>
                  <label htmlFor="media_url" className="block text-sm font-medium mb-1">
                    YouTube or Media URL
                  </label>
                  <input
                    type="url"
                    id="media_url"
                    name="media_url"
                    value={formData.media_url}
                    onChange={handleChange}
                    className="w-full px-4 py-2 border border-input rounded-md focus:ring-ring focus:border-ring bg-background"
                    placeholder="https://www.youtube.com/watch?v=VIDEO_ID, https://www.tiktok.com/@user/video/123, or https://youtu.be/VIDEO_ID"
                  />
                  <p className="text-sm text-muted-foreground mt-1">
                    Add YouTube videos, TikTok videos, or other media to the &quot;What People Are Saying&quot; section. YouTube and TikTok URLs are recommended for best experience.
                  </p>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  onClick={addMedia}
                  disabled={loadingVideoData}
                >
                  {loadingVideoData ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Fetching video data...
                    </>
                  ) : (
                    "Add Media"
                  )}
                </Button>
              </div>
            </section>

            {/* Visibility Settings */}
            <section>
              <h3 className="text-lg font-medium mb-4">Visibility Settings</h3>
              <div className="bg-muted/50 p-5 rounded-lg">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="hide-petition" className="text-base font-medium">Hide Petition</Label>
                    <p className="text-sm text-muted-foreground">
                      When enabled, this petition will not appear on the home page, but can still be accessed via direct link.
                    </p>
                  </div>
                  <Switch
                    id="hide-petition"
                    checked={isPetitionHidden}
                    onCheckedChange={handleHideToggle}
                  />
                </div>
              </div>
            </section>

            {/* Hot Status Settings */}
            <section>
              <h3 className="text-lg font-medium mb-4">Hot Status</h3>
              <div className="bg-muted/50 p-5 rounded-lg">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label htmlFor="hot-petition" className="text-base font-medium">Is This Petition Hot?</Label>
                    <p className="text-sm text-muted-foreground">
                      When enabled, this petition will be highlighted on the home page.
                    </p>
                  </div>
                  <Switch
                    id="hot-petition"
                    checked={isPetitionHot}
                    onCheckedChange={(checked) => setIsPetitionHot(checked)}
                  />
                </div>
              </div>
            </section>

            {/* Submit */}
            <section className="pt-4 border-t border-border">
              <div className="flex justify-end">
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => {
                    router.push(`/petitions/${petitionSlug}`);
                  }}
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
                      Save Changes
                    </>
                  )}
                </Button>
              </div>
            </section>
          </form>
        </CardContent>
      </Card>

      {/* Hide Confirmation Dialog */}
      <Dialog open={showHideConfirmation} onOpenChange={setShowHideConfirmation}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center">
              <EyeOff className="h-5 w-5 mr-2 text-amber-500" />
              Hide Petition Confirmation
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to hide this petition? Hidden petitions will:
              <ul className="list-disc pl-5 mt-2 space-y-1">
                <li>No longer appear on the petitions home page</li>
                <li>Still be accessible via direct link</li>
                <li>Still collect signatures if shared</li>
              </ul>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex space-x-2 justify-end">
            <Button
              variant="outline"
              onClick={() => setShowHideConfirmation(false)}
            >
              Cancel
            </Button>
            <Button
              onClick={confirmHide}
              className="bg-amber-500 hover:bg-amber-600 text-white"
            >
              Hide Petition
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default function EditPetitionPageContainer() {
  const redirectPath = useRedirectPath();

  return (
    <AuthProtectedPage redirectPath={redirectPath}>
      <EditPetitionPage />
    </AuthProtectedPage>
  );
}
