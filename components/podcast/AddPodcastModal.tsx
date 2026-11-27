"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { X, Plus, Loader2, Download, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { copyText } from "@/utils/clipboard";
import { useAccessToken } from "@/hooks/useAccessToken";
import { Alert, AlertDescription } from "@/components/ui/alert";

interface AddPodcastModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPodcastAdded?: () => void;
}

export function AddPodcastModal({
  open,
  onOpenChange,
  onPodcastAdded
}: AddPodcastModalProps) {
  const { accessToken } = useAccessToken();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isParsingRss, setIsParsingRss] = useState(false);
  const [rssParseError, setRssParseError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    image_url: "",
    itunes_id: "",
    rss_url: "",
    website_url: "",
    total_episodes_count: "",
    author_name: "",
    author_email: "",
    categories: [] as string[]
  });
  const [categoryInput, setCategoryInput] = useState("");

  const handleInputChange = (field: string, value: string) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }));
  };

  const addCategory = () => {
    if (categoryInput.trim() && !formData.categories.includes(categoryInput.trim())) {
      setFormData(prev => ({
        ...prev,
        categories: [...prev.categories, categoryInput.trim()]
      }));
      setCategoryInput("");
    }
  };

  const removeCategory = (category: string) => {
    setFormData(prev => ({
      ...prev,
      categories: prev.categories.filter(c => c !== category)
    }));
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && categoryInput.trim()) {
      e.preventDefault();
      addCategory();
    }
  };

  const resetForm = () => {
    setFormData({
      name: "",
      description: "",
      image_url: "",
      itunes_id: "",
      rss_url: "",
      website_url: "",
      total_episodes_count: "",
      author_name: "",
      author_email: "",
      categories: []
    });
    setCategoryInput("");
    setRssParseError(null);
  };

  const parseRssUrl = async () => {
    if (!formData.rss_url.trim()) {
      setRssParseError("Please enter an RSS URL first");
      return;
    }

    setIsParsingRss(true);
    setRssParseError(null);

    try {
      const response = await fetch("/api/v2/parse-rss", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ rss_url: formData.rss_url.trim() }),
      });

      const result = await response.json();

      if (result.success && result.data) {
        const data = result.data;
        
        // Auto-populate form fields with RSS data
        setFormData(prev => ({
          ...prev,
          name: data.name || prev.name,
          description: data.description || prev.description,
          image_url: data.image_url || prev.image_url,
          website_url: data.website_url || prev.website_url,
          total_episodes_count: data.total_episodes_count?.toString() || prev.total_episodes_count,
          author_name: data.author_name || prev.author_name,
          author_email: data.author_email || prev.author_email,
          itunes_id: data.itunes_id?.toString() || prev.itunes_id,
          categories: data.categories?.length > 0 ? data.categories : prev.categories
        }));

        // Check if all required fields are now filled
        const missingRequired = [];
        if (!data.name) missingRequired.push("name");
        if (!data.description) missingRequired.push("description");
        if (!data.image_url) missingRequired.push("cover image");
        if (!data.categories || data.categories.length === 0) missingRequired.push("categories");

        if (missingRequired.length > 0) {
          toast.warning("Partial Success", {
            description: `RSS parsed successfully! Please manually fill in: ${missingRequired.join(", ")}`,
          });
        } else {
          toast.success("Success", {
            description: "Podcast information extracted from RSS feed!",
          });
        }
      } else {
        throw new Error(result.error || "Failed to parse RSS feed");
      }
    } catch (error) {
      console.error("Error parsing RSS:", error);
      const errorMessage = error instanceof Error ? error.message : "Failed to parse RSS feed";
      setRssParseError(errorMessage);
      toast.error("Error", { description: errorMessage });
    } finally {
      setIsParsingRss(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validate required fields
    const requiredFieldErrors = [];
    
    if (!formData.name.trim()) {
      requiredFieldErrors.push("Podcast name is required");
    }
    
    if (!formData.description.trim()) {
      requiredFieldErrors.push("Description is required");
    }
    
    if (!formData.image_url.trim()) {
      requiredFieldErrors.push("Cover image URL is required");
    }
    
    if (formData.categories.length === 0) {
      requiredFieldErrors.push("At least one category is required");
    }
    
    if (requiredFieldErrors.length > 0) {
      toast.error("Error", { description: requiredFieldErrors.join(", ") });
      return;
    }

    setIsSubmitting(true);

    try {
      const payload = {
        name: formData.name.trim(),
        description: formData.description.trim(),
        image_url: formData.image_url.trim(),
        // A string, as the create schema reads it (CreatePodcastSchema); a number was refused with a 400.
        itunes_id: formData.itunes_id.trim() || null,
        rss_url: formData.rss_url.trim() || null,
        website_url: formData.website_url.trim() || null,
        total_episodes_count: formData.total_episodes_count.trim() ? parseInt(formData.total_episodes_count.trim()) : 0,
        author_name: formData.author_name.trim() || null,
        author_email: formData.author_email.trim() || null,
        categories: formData.categories
      };

      // /admin's route (pages/api/v2/admin/podcasts): admins only, so it carries the session token.
      const response = await fetch("/api/v2/admin/podcasts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      // An error status may carry no JSON body (a 405 from a proxy, say): name the status
      // rather than surfacing the parser's "Unexpected end of JSON input".
      const result = await response.json().catch(() => null);
      if (!result) throw new Error(`Failed to add podcast (HTTP ${response.status})`);

      if (result.success) {
        const podcastUrl = result.data?.podcast_url;
        toast.success("Podcast added!", {
          description: podcastUrl
            ? `View at ${podcastUrl}`
            : "Podcast added successfully!",
          ...(podcastUrl && {
            action: {
              label: "Copy URL",
              onClick: async () => {
                if (await copyText(podcastUrl)) toast.success("URL copied");
                else toast.error("Couldn't copy the URL");
              },
            },
          }),
        });
        resetForm();
        onOpenChange(false);
        onPodcastAdded?.();
      } else {
        throw new Error(result.message || result.error || `Failed to add podcast (HTTP ${response.status})`);
      }
    } catch (error) {
      console.error("Error adding podcast:", error);
      toast.error("Error", {
        description: error instanceof Error ? error.message : "Failed to add podcast",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add New Podcast</DialogTitle>
          <DialogDescription>
            Add a new podcast to the dLogos platform. Fields marked with * are required.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* RSS Auto-populate Section */}
          <div className="space-y-4 p-4 bg-purple-50 dark:bg-purple-950/20 rounded-lg border border-purple-200 dark:border-purple-800">
            <div className="flex items-center gap-2 mb-3">
              <Download className="w-5 h-5 text-purple-600" />
              <h3 className="font-semibold text-purple-900 dark:text-purple-100">
                Auto-populate from RSS Feed
              </h3>
            </div>
            <p className="text-sm text-purple-700 dark:text-purple-300 mb-3">
              Enter a podcast RSS URL to automatically extract and fill in the podcast details below.
            </p>
            
            <div className="flex gap-2">
              <div className="flex-1">
                <Input
                  type="url"
                  value={formData.rss_url}
                  onChange={(e) => handleInputChange("rss_url", e.target.value)}
                  placeholder="https://feeds.example.com/podcast.xml"
                  className="border-purple-300 dark:border-purple-600 focus:border-purple-500 dark:focus:border-purple-400"
                />
              </div>
              <Button
                type="button"
                onClick={parseRssUrl}
                disabled={isParsingRss || !formData.rss_url.trim()}
                className="bg-purple-600 hover:bg-purple-700 text-white px-6"
              >
                {isParsingRss ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Parsing...
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4 mr-2" />
                    Extract
                  </>
                )}
              </Button>
            </div>

            {rssParseError && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{rssParseError}</AlertDescription>
              </Alert>
            )}
          </div>

          {/* Required Fields */}
          <div className="space-y-4">
            <div>
              <Label htmlFor="name" className="text-sm font-medium">
                Podcast Name *
              </Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => handleInputChange("name", e.target.value)}
                placeholder="Enter podcast name"
                className="mt-1"
                required
              />
            </div>

            <div>
              <Label htmlFor="description" className="text-sm font-medium">
                Description *
              </Label>
              <Textarea
                id="description"
                value={formData.description}
                onChange={(e) => handleInputChange("description", e.target.value)}
                placeholder="Brief description of the podcast"
                className="mt-1"
                rows={3}
                required
              />
            </div>
          </div>

          {/* Media & Links */}
          <div className="space-y-4">
            <div>
              <Label htmlFor="image_url" className="text-sm font-medium">
                Cover Image URL *
              </Label>
              <Input
                id="image_url"
                type="url"
                value={formData.image_url}
                onChange={(e) => handleInputChange("image_url", e.target.value)}
                placeholder="https://example.com/podcast-cover.jpg"
                className="mt-1"
                required
              />
            </div>

            <div>
              <Label htmlFor="website_url" className="text-sm font-medium">
                Website URL
              </Label>
              <Input
                id="website_url"
                type="url"
                value={formData.website_url}
                onChange={(e) => handleInputChange("website_url", e.target.value)}
                placeholder="https://podcast-website.com"
                className="mt-1"
              />
            </div>
          </div>

          {/* Numbers & IDs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="itunes_id" className="text-sm font-medium">
                iTunes/Apple Podcast ID
              </Label>
              <Input
                id="itunes_id"
                type="number"
                value={formData.itunes_id}
                onChange={(e) => handleInputChange("itunes_id", e.target.value)}
                placeholder="360084272"
                className="mt-1"
              />
            </div>

            <div>
              <Label htmlFor="total_episodes_count" className="text-sm font-medium">
                Total Episodes
              </Label>
              <Input
                id="total_episodes_count"
                type="number"
                min="0"
                value={formData.total_episodes_count}
                onChange={(e) => handleInputChange("total_episodes_count", e.target.value)}
                placeholder="100"
                className="mt-1"
              />
            </div>
          </div>

          {/* Author Information */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label htmlFor="author_name" className="text-sm font-medium">
                Author/Host Name
              </Label>
              <Input
                id="author_name"
                value={formData.author_name}
                onChange={(e) => handleInputChange("author_name", e.target.value)}
                placeholder="John Doe"
                className="mt-1"
              />
            </div>

            <div>
              <Label htmlFor="author_email" className="text-sm font-medium">
                Author Email
              </Label>
              <Input
                id="author_email"
                type="email"
                value={formData.author_email}
                onChange={(e) => handleInputChange("author_email", e.target.value)}
                placeholder="host@podcast.com"
                className="mt-1"
              />
            </div>
          </div>

          {/* Categories */}
          <div>
            <Label htmlFor="categories" className="text-sm font-medium">
              Categories *
            </Label>
            <div className="mt-1 space-y-2">
              <div className="flex gap-2">
                <Input
                  id="categories"
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value)}
                  onKeyPress={handleKeyPress}
                  placeholder="Add a category (press Enter)"
                  className="flex-1"
                />
                <Button
                  type="button"
                  onClick={addCategory}
                  size="sm"
                  variant="outline"
                  disabled={!categoryInput.trim()}
                >
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
              {formData.categories.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {formData.categories.map((category, index) => (
                    <Badge key={index} variant="secondary" className="flex items-center gap-1">
                      {category}
                      <button
                        type="button"
                        onClick={() => removeCategory(category)}
                        className="ml-1 hover:text-red-500"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                isSubmitting || 
                !formData.name.trim() || 
                !formData.description.trim() || 
                !formData.image_url.trim() || 
                formData.categories.length === 0
              }
              className="bg-purple-600 hover:bg-purple-700"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Adding...
                </>
              ) : (
                "Add Podcast"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
