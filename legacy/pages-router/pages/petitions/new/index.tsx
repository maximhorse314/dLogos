"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import useSWRMutation from "swr/mutation";
import { loadProfileByXHandle } from "@/lib/load-profiles";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { captureEvent } from "@/utils/analytics";
import AuthProtectedPage from "@/components/auth/AuthProtectedPage";
import posthog from "posthog-js";
import { Twitter, X, Search, Loader2 } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { MediaGrid } from "@/components/petition/MediaGrid";
import { Badge } from "@/components/ui/badge";
import { fetchYouTubeVideoData, isYouTubeUrl } from "@/utils/youtube";
import { MediaItem } from "@/interfaces/petition";
import { SpeakerLookup, SpeakerData } from "@/components/SpeakerLookup";
import { useAuthState } from "@/hooks/useAuthState";
import { getFEAccessToken } from "@/utils/auth";
import { isDLogosEmail } from "@/utils/utils";

async function createPetition(url: string, { arg }: { arg: any }) {
  const { accessToken, data } = arg;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${accessToken}`,
    },
    body: JSON.stringify(data),
  });

  return response.json();
}

const NewPetitionPage = () => {
  const router = useRouter();
  const { userInfo } = useAuthState();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState("");

  // Check if user has admin access, redirect if not
  useEffect(() => {
    if (userInfo && !isDLogosEmail(userInfo.email)) {
      router.replace("/start-petition");
    }
  }, [userInfo, router]);
  const [formData, setFormData] = useState({
    title: "",
    hook: "",
    description: "",
    image_url: "",
    goal_amount: "",
    beneficiary_name: "",
    beneficiary_description: "",
    beneficiary_image_url: "",
    beneficiary_x_handle: "",
    media_url: "",
    topic: "",
  });
  const [isHotPetition, setIsHotPetition] = useState(false);
  const [speakers, setSpeakers] = useState<Array<{
    name?: string;
    bio?: string;
    image_url?: string;
    relevance?: string;
    x_handle?: string;
  }>>([]);
  const [beneficiaries, setBeneficiaries] = useState<Array<{
    name: string;
    description: string;
    image_url?: string;
    x_handle?: string;
  }>>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [loadingVideoData, setLoadingVideoData] = useState(false);
  const [initialSpeakerXHandle, setInitialSpeakerXHandle] = useState("");

  // Use SWR mutation hook
  const { trigger: triggerCreatePetition, isMutating } = useSWRMutation(
    "/api/v2/petitions",
    createPetition
  );

  // Effect to populate X handle from URL query
  useEffect(() => {
    const { speaker } = router.query;
    if (speaker && typeof speaker === "string") {
      // Decode the URL encoded handle and ensure it starts with @
      const decodedHandle = decodeURIComponent(speaker);
      const formattedHandle = decodedHandle.startsWith("@") ? decodedHandle : `@${decodedHandle}`;
      setInitialSpeakerXHandle(formattedHandle);
    }
  }, [router.query]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSpeakerFound = (speakerData: SpeakerData) => {
    // This callback is triggered when speaker data is found
    console.log("Speaker found:", speakerData);
  };

  const addSpeaker = (speakerData: SpeakerData) => {
    setSpeakers([...speakers, {
      name: speakerData.name,
      bio: speakerData.bio,
      image_url: speakerData.image_url || "",
      relevance: speakerData.relevance || "",
      x_handle: speakerData.x_handle || ""
    }]);
  };

  const addBeneficiary = () => {
    // Check for required fields
    const missingFields = [];
    if (!formData.beneficiary_name.trim()) {
      missingFields.push("Beneficiary Name");
    }
    if (!formData.beneficiary_description.trim()) {
      missingFields.push("Beneficiary Description");
    }

    if (missingFields.length > 0) {
      toast({
        title: "Missing Required Fields",
        description: `Please fill in the following required fields: ${missingFields.join(", ")}`,
        variant: "destructive",
      });
      return;
    }

    setBeneficiaries([...beneficiaries, {
      name: formData.beneficiary_name,
      description: formData.beneficiary_description,
      image_url: formData.beneficiary_image_url || "",
      x_handle: formData.beneficiary_x_handle || ""
    }]);
    
    setFormData(prev => ({
      ...prev,
      beneficiary_name: "",
      beneficiary_description: "",
      beneficiary_image_url: "",
      beneficiary_x_handle: ""
    }));

    toast({
      title: "Beneficiary Added",
      description: "Beneficiary has been successfully added to the petition.",
    });
  };

  const addMedia = async () => {
    if (!formData.media_url || formData.media_url.trim() === "") {
      toast({
        title: "Media URL Required",
        description: "Please enter a valid URL for the media content",
        variant: "destructive",
      });
      return;
    }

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
          // YouTube oEmbed doesn't provide description, so we'll use the author name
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

    const newMediaItem: MediaItem = {
      type: mediaType,
      url: formData.media_url,
      index: media.length,
      title,
      description,
    };

    setMedia(prevMedia => [...prevMedia, newMediaItem]);

    // Clear the input field
    setFormData(prev => ({ ...prev, media_url: "" }));

    toast({
      title: "Media Added",
      description: `${mediaType === "youtube" ? "YouTube video" : mediaType === "tiktok" ? "TikTok video" : mediaType === "instagram" ? "Instagram post" : "Media item"} added successfully`,
    });
  };

  const removeMedia = (index: number) => {
    const updatedMedia = [...media];
    updatedMedia.splice(index, 1);
    
    // Update indices of remaining items
    const reindexedMedia = updatedMedia.map((item, idx) => ({
      ...item,
      index: idx,
    }));
    
    setMedia(reindexedMedia);
  };

  const removeSpeaker = (index: number) => {
    const updatedSpeakers = [...speakers];
    updatedSpeakers.splice(index, 1);
    setSpeakers(updatedSpeakers);
  };

  const editSpeaker = (index: number) => {
    const speakerToEdit = speakers[index];
    
    // Remove the speaker from the list as we're editing it
    const updatedSpeakers = [...speakers];
    updatedSpeakers.splice(index, 1);
    setSpeakers(updatedSpeakers);
    
    // Note: The SpeakerLookup component will need to be updated to handle editing
    // For now, we just remove the speaker and user can re-add with new details
    toast({
      title: "Speaker Removed",
      description: "Speaker removed for editing. Please use the form below to re-add with updated details.",
    });
  };

  const handleTopicKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();

      const newTopic = formData.topic.trim();

      if (newTopic && !topics.includes(newTopic)) {
        setTopics(prev => [...prev, newTopic]);
        setFormData(prev => ({ ...prev, topic: "" }));
      }
    }
    else if (e.key === "Backspace" && formData.topic === "" && topics.length > 0) {
      setTopics(prev => prev.slice(0, -1));
    }
  };

  const removeTopic = (topicToRemove: string) => {
    setTopics(prev => prev.filter(topic => topic !== topicToRemove));
  };

  const handleTopicPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pastedText = e.clipboardData.getData("text");

    const pastedTopics = pastedText.split(",").map(t => t.trim()).filter(t => t !== "");

    if (pastedTopics.length) {
      const uniqueNewTopics = pastedTopics.filter(t => !topics.includes(t));
      if (uniqueNewTopics.length) {
        setTopics(prev => [...prev, ...uniqueNewTopics]);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFormError("");

    try {
      const accessToken = await getFEAccessToken();

      const petitionData = {
        title: formData.title,
        hook: formData.hook,
        description: formData.description,
        image_url: formData.image_url,
        goal_amount: parseFloat(formData.goal_amount),
        status: isHotPetition ? "hot" : "active",
        speakers,
        beneficiaries,
        media,
        topics,
      };

      const result = await triggerCreatePetition({
        accessToken,
        data: petitionData
      });

      if (result.success) {
        // Track petition creation with our safe analytics function
        captureEvent("petition_v1:petition_create", {
          petition_id: result.data.id,
          petition_title: formData.title,
          goal_amount: parseFloat(formData.goal_amount),
        });

        // Redirect to the newly created petition
        router.push(`/petitions/${result.data.slug}`);
      } else {
        setFormError(result.message || result.error || "Failed to create petition. Please try again.");
      }
    } catch (error) {
      console.error("Error creating petition:", error);
      setFormError((error as Error).message || "An unexpected error occurred. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="mb-8">
        <Button variant="ghost" size="sm" asChild className="text-primary hover:text-primary/80">
          <Link href="/petitions" className="flex items-center">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Back to all petitions
          </Link>
        </Button>
      </div>

      <Card className="overflow-hidden">
        <CardHeader className="bg-gradient-to-r from-purple-700 to-purple-900 dark:from-purple-800 dark:to-purple-950 text-white">
          <h1 className="text-3xl font-bold">Start a New Petition</h1>
          <p className="mt-2">Create a petition to bring important conversations to life</p>
        </CardHeader>

        {formError && (
          <div className="bg-destructive/10 border-l-4 border-destructive p-4 mx-6 mt-6">
            <div className="flex">
              <div className="flex-shrink-0">
                <svg className="h-5 w-5 text-destructive" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                </svg>
              </div>
              <div className="ml-3">
                <p className="text-sm text-destructive">{formError}</p>
              </div>
            </div>
          </div>
        )}

        <CardContent className="p-6">
          <form onSubmit={handleSubmit} className="space-y-8">
            {/* Basic Information */}
            <section>
              <h2 className="text-xl font-bold mb-4">Basic Information</h2>
              <div className="space-y-4">
                <div>
                  <label htmlFor="title" className="block text-sm font-medium mb-1">
                    Petition Title *
                  </label>
                  <input
                    type="text"
                    id="title"
                    name="title"
                    value={formData.title}
                    onChange={handleChange}
                    required
                    className="w-full px-4 py-2 border border-input rounded-md focus:ring-ring focus:border-ring bg-background"
                    placeholder="e.g., Climate Change Dialogue"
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
                    placeholder="Describe what this conversation is about and why it matters..."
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

                <div className="flex items-center space-x-2">
                  <input
                    type="checkbox"
                    id="is_hot_petition"
                    checked={isHotPetition}
                    onChange={(e) => setIsHotPetition(e.target.checked)}
                    className="h-4 w-4 text-primary focus:ring-ring border-border rounded"
                  />
                  <label htmlFor="is_hot_petition" className="text-sm font-medium">
                    Is this petition hot?
                  </label>
                  <span className="text-xs text-muted-foreground">
                    (Hot petitions are featured more prominently)
                  </span>
                </div>
              </div>
            </section>

            {/* Speakers */}
            <section>
              <h2 className="text-xl font-bold mb-4">Nominated Speakers</h2>

              {speakers.length > 0 && (
                <div className="mb-4 space-y-3">
                  <h3 className="font-medium">Current Nominees:</h3>
                  {speakers.map((speaker, index) => (
                    <Card key={index} className="bg-secondary/50 relative">
                      <CardContent className="p-3">
                        <div className="font-medium">{speaker.name}</div>
                        <div className="text-muted-foreground text-sm">{speaker.bio}</div>
                        {speaker.image_url && <div className="text-muted-foreground text-sm">Image URL: {speaker.image_url}</div>}
                        {speaker.x_handle && <div className="text-muted-foreground text-sm">X Handle: {speaker.x_handle}</div>}
                        {speaker.relevance && <div className="text-muted-foreground text-sm">Relevance: {speaker.relevance}</div>}
                        <div className="flex space-x-2 mt-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => editSpeaker(index)}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            onClick={() => removeSpeaker(index)}
                          >
                            Remove
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}

              <div className="border-t border-border pt-4">
                <SpeakerLookup
                  onSpeakerFound={handleSpeakerFound}
                  onSpeakerAdd={addSpeaker}
                  initialSearchTerm={initialSpeakerXHandle}
                  showAddButton={true}
                  additionalFields={true}
                />
              </div>
            </section>

            {/* Beneficiaries */}
            <section>
              <h2 className="text-xl font-bold mb-4">Beneficiaries</h2>

              {beneficiaries.length > 0 && (
                <div className="mb-4 space-y-3">
                  <h3 className="font-medium">Current Beneficiaries:</h3>
                  {beneficiaries.map((beneficiary, index) => (
                    <Card key={index} className="bg-secondary/50">
                      <CardContent className="p-3">
                        <div className="font-medium">{beneficiary.name}</div>
                        <div className="text-muted-foreground text-sm">{beneficiary.description}</div>
                        {beneficiary.image_url && <div className="text-muted-foreground text-sm">Image URL: {beneficiary.image_url}</div>}
                        {beneficiary.x_handle && <div className="text-muted-foreground text-sm">X Handle: {beneficiary.x_handle}</div>}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}

              <div className="space-y-4 border-t border-border pt-4">
                <div>
                  <label htmlFor="beneficiary_name" className="block text-sm font-medium mb-1">
                    Beneficiary Name *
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
                    Beneficiary Description *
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

                <Button
                  type="button"
                  variant="secondary"
                  onClick={addBeneficiary}
                >
                  Add Beneficiary
                </Button>
              </div>
            </section>

            {/* Media */}
            <section>
              <h2 className="text-xl font-bold mb-4">Media & Social Content</h2>

              {media.length > 0 && (
                <div className="mb-4 space-y-5">
                  <h3 className="font-medium">Added Media:</h3>
                  <MediaGrid
                    media={media}
                    editable={true}
                    onDelete={removeMedia}
                    maxColumns={2}
                    showDiveDeeper={false}
                  />
                </div>
              )}

              <div className="space-y-4 border-t border-border pt-4">
                <div>
                  <label htmlFor="media_url" className="block text-sm font-medium mb-1">
                    Media URL
                  </label>
                  <input
                    type="url"
                    id="media_url"
                    name="media_url"
                    value={formData.media_url}
                    onChange={handleChange}
                    className="w-full px-4 py-2 border border-input rounded-md focus:ring-ring focus:border-ring bg-background"
                    placeholder="https://www.youtube.com/watch?v=VIDEO_ID, https://www.tiktok.com/@user/video/123, or https://twitter.com/user/status/123"
                  />
                  <p className="text-sm text-muted-foreground mt-1">
                    Add YouTube videos, TikTok videos, or Twitter posts to showcase support for your petition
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

            {/* Submit */}
            <section className="pt-4 border-t border-border">
              <div className="flex justify-end">
                <Button
                  variant="outline"
                  asChild
                  className="mr-4"
                >
                  <Link href="/">
                    Cancel
                  </Link>
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className={isSubmitting ? "opacity-75 cursor-not-allowed" : ""}
                >
                  {isSubmitting ? "Creating..." : "Create Petition"}
                </Button>
              </div>
            </section>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default function NewPetitionPageContainer() {
  return (
    <AuthProtectedPage>
      <NewPetitionPage />
    </AuthProtectedPage>
  );
}
