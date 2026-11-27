import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { Profile } from "@/interfaces/petition";

import Image from "next/image";
export interface SpeakerData {
  name: string;
  bio?: string;
  image_url?: string;
  relevance?: string;
  x_handle?: string;
}

interface SpeakerLookupProps {
  onSpeakerFound: (speakerData: SpeakerData) => void;
  onSpeakerAdd?: (speakerData: SpeakerData) => void;
  onSpeakerClear?: () => void;
  initialSearchTerm?: string;
  showAddButton?: boolean;
  showClearButton?: boolean;
  additionalFields?: boolean;
  className?: string;
  placeholder?: string;
  description?: string;
}

export function SpeakerLookup({
  onSpeakerFound,
  onSpeakerAdd,
  onSpeakerClear,
  initialSearchTerm = "",
  showAddButton = false,
  showClearButton = false,
  additionalFields = true,
  className = "",
  placeholder = "e.g. @elonmusk or Elon",
  description = "Enter at least 2 characters for name search or @x_handle (minimum 3 characters) to search by X handle"
}: SpeakerLookupProps) {
  const [formData, setFormData] = useState({
    speaker_name: "",
    speaker_bio: "",
    speaker_image_url: "",
    speaker_relevance: "",
    speaker_x_handle: "",
  });
  const [searchTerm, setSearchTerm] = useState(initialSearchTerm);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [searchResults, setSearchResults] = useState<Profile[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<Profile | null>(null);
  const [showSpeakerFields, setShowSpeakerFields] = useState(false);
  const [abortController, setAbortController] = useState<AbortController | null>(null);
  const [brokenResultImages, setBrokenResultImages] = useState<Set<string>>(new Set());
  const [selectedImageBroken, setSelectedImageBroken] = useState(false);

  useEffect(() => setSelectedImageBroken(false), [selectedProfile?.id]);

  // Effect to populate search term from initial value
  useEffect(() => {
    if (initialSearchTerm) {
      setSearchTerm(initialSearchTerm);
    }
  }, [initialSearchTerm]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSearchTermChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchTerm(value);
    
    // Reset search results and selected profile when search term changes
    setSearchResults([]);
    setSelectedProfile(null);
    setShowSpeakerFields(false);
  };

  // Auto search when searchTerm changes and has value
  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      const trimmedTerm = searchTerm.trim();
      
      // Check if search term is valid
      const isValidSearch = trimmedTerm && 
        (trimmedTerm.startsWith("@") 
          ? trimmedTerm.length >= 3 // @ + at least 2 characters
          : trimmedTerm.length >= 2 // at least 2 characters for name search
        );
      
      if (isValidSearch) {
        handleSearch();
      } else {
        // Cancel any pending requests when search becomes invalid
        if (abortController) {
          abortController.abort();
          setAbortController(null);
        }
        setSearchResults([]);
        setSelectedProfile(null);
        setShowSpeakerFields(false);
      }
    }, 500); // Debounce 500ms to avoid too many requests

    return () => {
      clearTimeout(delayDebounceFn);
    };
  }, [searchTerm]);

  const handleSearch = async () => {
    const trimmedSearchTerm = searchTerm.trim();
    
    if (!trimmedSearchTerm) {
      return;
    }

    // Cancel previous request if it exists
    if (abortController) {
      abortController.abort();
    }

    // Create new abort controller for this request
    const newAbortController = new AbortController();
    setAbortController(newAbortController);

    setIsLookingUp(true);
    setSearchResults([]);
    setSelectedProfile(null);
    setShowSpeakerFields(false);

    try {
      let queryParams = new URLSearchParams();

      // Determine if searching by X handle (starts with @) or by name
      if (trimmedSearchTerm.startsWith("@")) {
        queryParams.append("x_handle", trimmedSearchTerm);
      } else {
        queryParams.append("name", trimmedSearchTerm);
      }

      const response = await fetch(`/api/v2/profiles/search?${queryParams.toString()}`, {
        signal: newAbortController.signal
      });

      if (response.ok) {
        const searchData = await response.json();

        if (searchData.success && searchData.data && searchData.data.length > 0) {
          setSearchResults(searchData.data);
          
          toast({
            title: "Profiles Found",
            description: `Found ${searchData.data.length} profile(s) matching your search.`,
          });
        } else {
          setSearchResults([]);
          setShowSpeakerFields(true);
          
          toast({
            title: "No Profiles Found",
            description: "No profiles found matching your search term. You can manually enter speaker details below.",
            variant: "destructive",
          });
        }
      } else {
        console.error("Error searching profiles:", response.statusText);
        setShowSpeakerFields(true);
        
        toast({
          title: "Search Error",
          description: "Error occurred while searching profiles. You can manually enter speaker details below.",
          variant: "destructive",
        });
      }
    } catch (error) {
      // Don't show error if request was aborted (user is still typing)
      if (error instanceof Error && error.name === "AbortError") {
        return;
      }
      
      console.error("Error searching profiles:", error);
      setShowSpeakerFields(true);
      
      toast({
        title: "Search Error",
        description: "Error occurred while searching profiles. You can manually enter speaker details below.",
        variant: "destructive",
      });
    } finally {
      setIsLookingUp(false);
      setAbortController(null);
    }
  };

  const handleProfileSelect = (profile: Profile) => {
    setSelectedProfile(profile);
    
    const speakerData = {
      name: profile.first_name
        ? (profile.last_name
          ? `${profile.first_name} ${profile.last_name}`
          : profile.first_name)
        : profile.x_handle || "",
      bio: profile.bio || "",
      image_url: profile.image_url || "",
      x_handle: profile.x_handle || "",
    };

    setFormData(prev => ({
      ...prev,
      speaker_name: speakerData.name,
      speaker_bio: speakerData.bio,
      speaker_image_url: speakerData.image_url || "",
      speaker_x_handle: speakerData.x_handle,
    }));

    setShowSpeakerFields(true);
    onSpeakerFound(speakerData);

    toast({
      title: "Profile Selected",
      description: "Speaker details have been filled based on the selected profile.",
    });
  };

  const handleAddSpeaker = () => {
    // only name is required
    const missingFields = [];
    if (!formData.speaker_name.trim()) {
      missingFields.push("Speaker Name");
    }

    if (missingFields.length > 0) {
      toast({
        title: "Missing Required Fields",
        description: `Please fill in the following required fields: ${missingFields.join(", ")}`,
        variant: "destructive",
      });
      return;
    }

    if (onSpeakerAdd) {
      const speakerData: SpeakerData = {
        name: formData.speaker_name,
        bio: formData.speaker_bio ?? "",
        image_url: formData.speaker_image_url || "",
        relevance: formData.speaker_relevance || "",
        x_handle: formData.speaker_x_handle || ""
      };

      onSpeakerAdd(speakerData);

      // Reset form
      setFormData({
        speaker_name: "",
        speaker_bio: "",
        speaker_image_url: "",
        speaker_relevance: "",
        speaker_x_handle: ""
      });
      setSearchTerm("");
      setSearchResults([]);
      setSelectedProfile(null);
      setShowSpeakerFields(false);

      toast({
        title: "Speaker Added",
        description: "Speaker has been successfully added.",
      });
    }
  };

  const clearForm = () => {
    setFormData({
      speaker_name: "",
      speaker_bio: "",
      speaker_image_url: "",
      speaker_relevance: "",
      speaker_x_handle: ""
    });
    setSearchTerm("");
    setSearchResults([]);
    setSelectedProfile(null);
    setShowSpeakerFields(false);
    if (onSpeakerClear) {
      onSpeakerClear();
    }
  };

  return (
    <div className={`space-y-4 ${className}`}>
      <div>
        <Label htmlFor="search_term" className="block text-sm font-medium mb-1">
          Search for Speaker *
        </Label>
        <div className="flex gap-2">
          <Input
            type="text"
            id="search_term"
            name="search_term"
            value={searchTerm}
            onChange={handleSearchTermChange}
            className="w-full"
            placeholder={placeholder}
          />
        </div>
        <p className="text-sm text-muted-foreground mt-1">
          {description}
        </p>
      </div>

      {isLookingUp && (
        <Card className="bg-secondary/30 p-4">
          <div className="flex items-center justify-center space-x-2">
            <div className="animate-spin">
              <Loader2 className="h-5 w-5" />
            </div>
            <div className="text-sm font-medium">Searching for profiles...</div>
          </div>
        </Card>
      )}

      {searchResults.length > 0 && !isLookingUp && !selectedProfile && (
        <div className="space-y-2">
          <Label className="text-sm font-medium">Search Results:</Label>
          <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar pr-2">
            {searchResults.slice(0, 3).map((profile) => (
              <Card 
                key={profile.id} 
                className="cursor-pointer transition-colors hover:bg-secondary/50 bg-secondary/10"
                onClick={() => handleProfileSelect(profile)}
              >
                <div className="flex">
                  {profile.image_url && !brokenResultImages.has(profile.id) && (
                    <div className="h-16 w-16 min-w-16 flex-shrink-0">
                      <Image
                        src={profile.image_url}
                        alt={profile.first_name || profile.x_handle || ""}
                        width={64}
                        height={64}
                        sizes="64px"
                        className="h-full w-full object-cover rounded-l"
                        onError={() => setBrokenResultImages((prev) => new Set(prev).add(profile.id))}
                      />
                    </div>
                  )}
                  <CardContent className="p-3 flex-1">
                    <div className="font-medium">
                      {profile.first_name 
                        ? (profile.last_name 
                          ? `${profile.first_name} ${profile.last_name}` 
                          : profile.first_name)
                        : profile.x_handle}
                    </div>
                    {profile.bio && (
                      <div className="text-muted-foreground text-sm line-clamp-2">{profile.bio}</div>
                    )}
                    {profile.x_handle && (
                      <div className="text-muted-foreground text-sm">{profile.x_handle}</div>
                    )}
                  </CardContent>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {selectedProfile && !isLookingUp && (
        <Card className="bg-primary/5 border-primary/20 overflow-hidden">
          <div className="flex">
            {selectedProfile.image_url && !selectedImageBroken && (
              <div className="h-24 w-24 min-w-24 flex-shrink-0">
                <Image
                  src={selectedProfile.image_url}
                  alt={selectedProfile.first_name || selectedProfile.x_handle || ""}
                  width={96}
                  height={96}
                  sizes="96px"
                  className="h-full w-full object-cover"
                  onError={() => setSelectedImageBroken(true)}
                />
              </div>
            )}
            <CardContent className="p-3">
              <div className="font-medium text-lg">
                {selectedProfile.first_name 
                  ? (selectedProfile.last_name 
                    ? `${selectedProfile.first_name} ${selectedProfile.last_name}` 
                    : selectedProfile.first_name)
                  : selectedProfile.x_handle}
              </div>
              {selectedProfile.bio && (
                <div className="text-muted-foreground text-sm">{selectedProfile.bio}</div>
              )}
              {selectedProfile.x_handle && (
                <div className="text-muted-foreground text-sm">{selectedProfile.x_handle}</div>
              )}
            </CardContent>
          </div>
        </Card>
      )}

      {(showSpeakerFields || selectedProfile) && !isLookingUp && additionalFields && (
        <>
          <div>
            <Label htmlFor="speaker_name" className="block text-sm font-medium mb-1">
              Speaker Name *
            </Label>
            <Input
              type="text"
              id="speaker_name"
              name="speaker_name"
              value={formData.speaker_name}
              onChange={handleChange}
              placeholder="e.g., Dr. Jane Smith"
            />
          </div>

          <div>
            <Label htmlFor="speaker_bio" className="block text-sm font-medium mb-1">
              Speaker Bio
            </Label>
            <Input
              type="text"
              id="speaker_bio"
              name="speaker_bio"
              value={formData.speaker_bio}
              onChange={handleChange}
              placeholder="e.g., Climate scientist with 10 years experience"
            />
          </div>

          <div>
            <Label htmlFor="speaker_image_url" className="block text-sm font-medium mb-1">
              Speaker Image URL
            </Label>
            <Input
              type="url"
              id="speaker_image_url"
              name="speaker_image_url"
              value={formData.speaker_image_url}
              onChange={handleChange}
              placeholder="https://example.com/speaker.jpg"
            />
          </div>

          <div>
            <Label htmlFor="speaker_relevance" className="block text-sm font-medium mb-1">
              Speaker Relevance
            </Label>
            <Input
              type="text"
              id="speaker_relevance"
              name="speaker_relevance"
              value={formData.speaker_relevance}
              onChange={handleChange}
              placeholder="Why they're relevant to this petition"
            />
          </div>

          {(showAddButton || showClearButton) && (
            <div className="flex gap-2">
              {showAddButton && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleAddSpeaker}
                >
                  Add Speaker
                </Button>
              )}
              {showClearButton && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={clearForm}
                >
                  Clear
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
} 
