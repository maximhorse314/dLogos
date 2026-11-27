"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/use-toast";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Loader2,
  Upload,
  FileText,
  AlertCircle,
  Plus,
  Trash2,
  Download,
  CheckCircle2,
  XCircle,
  Search,
} from "lucide-react";
import { useAccessToken } from "@/hooks/useAccessToken";
import { Profile } from "@/interfaces/petition";
import { Podcast as PodcastType } from "@/interfaces/podcast";
import { PostAsDlogosToggle } from "@/components/admin/PostAsDlogosToggle";

interface AddTopicsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type SelectedSpeaker = Pick<Profile, "id" | "first_name" | "last_name" | "image_url"> & {
  x_handle: string;
};

type SelectedPodcast = Pick<PodcastType, "id" | "name" | "slug" | "image_url">;

interface QueuedTopic {
  podcast: SelectedPodcast;
  speaker: SelectedSpeaker;
  title: string;
  description: string;
  type: "auto" | "statement" | "question";
  source_url: string;
  asked_by: string;
}

interface TopicResult {
  index: number;
  status: "pending" | "processing" | "success" | "failed";
  title: string;
  podcastName: string;
  speakerHandle: string;
  askedBy?: string;
  error?: string;
}

// CSV row parsed from file
interface ParsedCSVRow {
  podcastUrl: string;
  podcastSlug: string;
  speakerXHandle: string;
  title: string;
  sourceUrl?: string;
  type?: string;
  description?: string;
  askedBy?: string;
}

// Helper to parse CSV line with quoted fields
const parseCSVLine = (line: string): string[] => {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  fields.push(current.trim());
  return fields;
};

const getPodcastSlugFromUrl = (url: string): string => {
  try {
    // Add protocol if missing so new URL() can parse it
    const normalizedUrl = url.match(/^https?:\/\//) ? url : `https://${url}`;
    const parts = new URL(normalizedUrl).pathname.split("/");
    const index = parts.findIndex((p) => p === "podcasts");
    if (index !== -1 && parts.length > index + 1) {
      return parts[index + 1];
    }
    return "";
  } catch {
    return "";
  }
};

const EXAMPLE_CSV = `podcast_url,speaker_x_handle,title,source_url,asked_by,type,description
https://dlogos.xyz/podcasts/lex-fridman,@elonmusk,What's your vision for Mars colonization?,https://x.com/user/status/123456,@fan_user,question,
https://dlogos.xyz/podcasts/lex-fridman,@elonmusk,Neural interface safety concerns,https://x.com/user/status/789012,,statement,Discussion of Neuralink safety protocols
https://dlogos.xyz/podcasts/huberman-lab,@naval,Role of wealth in happiness,,,,`;

export function AddTopicsDialog({ open, onOpenChange }: AddTopicsDialogProps) {
  const { accessToken } = useAccessToken();

  // Tab state
  const [activeTab, setActiveTab] = useState<"manual" | "csv">("manual");

  // --- Manual Entry State ---
  const [selectedPodcast, setSelectedPodcast] = useState<SelectedPodcast | null>(null);
  const [selectedSpeaker, setSelectedSpeaker] = useState<SelectedSpeaker | null>(null);
  const [topicTitle, setTopicTitle] = useState("");
  const [topicDescription, setTopicDescription] = useState("");
  const [topicType, setTopicType] = useState<"auto" | "statement" | "question">("auto");
  const [topicSourceUrl, setTopicSourceUrl] = useState("");
  const [topicAskedBy, setTopicAskedBy] = useState("");
  const [queuedTopics, setQueuedTopics] = useState<QueuedTopic[]>([]);

  // Podcast search
  const [podcastSearchQuery, setPodcastSearchQuery] = useState("");
  const [podcastSuggestions, setPodcastSuggestions] = useState<PodcastType[]>([]);
  const [loadingPodcasts, setLoadingPodcasts] = useState(false);
  const [podcastDropdownOpen, setPodcastDropdownOpen] = useState(false);
  const podcastDropdownRef = useRef<HTMLDivElement>(null);

  // Speaker search
  const [speakerSearchQuery, setSpeakerSearchQuery] = useState("");
  const [speakerSuggestions, setSpeakerSuggestions] = useState<Profile[]>([]);
  const [loadingSpeakers, setLoadingSpeakers] = useState(false);
  const [speakerDropdownOpen, setSpeakerDropdownOpen] = useState(false);
  const speakerDropdownRef = useRef<HTMLDivElement>(null);

  // --- CSV State ---
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedCSVRow[]>([]);
  const [csvErrors, setCsvErrors] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // --- Shared State ---
  const [postAsDlogos, setPostAsDlogos] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [results, setResults] = useState<TopicResult[]>([]);
  const [showResults, setShowResults] = useState(false);
  const resultsEndRef = useRef<HTMLDivElement>(null);

  // Fetch podcast suggestions
  useEffect(() => {
    if (!podcastSearchQuery || podcastSearchQuery.length < 2) {
      setPodcastSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoadingPodcasts(true);
      try {
        const response = await fetch(
          `/api/v2/podcasts?search=${encodeURIComponent(podcastSearchQuery)}&limit=10`
        );
        const result = await response.json();
        if (result.success && result.data?.podcasts) {
          setPodcastSuggestions(result.data.podcasts);
        }
      } catch (error) {
        console.error("Error fetching podcast suggestions:", error);
      } finally {
        setLoadingPodcasts(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [podcastSearchQuery]);

  // Fetch speaker suggestions
  useEffect(() => {
    if (!speakerSearchQuery || speakerSearchQuery.length < 2) {
      setSpeakerSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoadingSpeakers(true);
      try {
        const queryParams = new URLSearchParams();
        if (speakerSearchQuery.startsWith("@")) {
          queryParams.append("x_handle", speakerSearchQuery);
        } else {
          queryParams.append("name", speakerSearchQuery);
        }

        const response = await fetch(`/api/v2/profiles/search?${queryParams.toString()}`);
        const result = await response.json();
        if (result.success && result.data) {
          setSpeakerSuggestions(result.data);
        }
      } catch (error) {
        console.error("Error fetching speaker suggestions:", error);
      } finally {
        setLoadingSpeakers(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [speakerSearchQuery]);

  // Click outside to close dropdowns
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (podcastDropdownRef.current && !podcastDropdownRef.current.contains(event.target as Node)) {
        setPodcastDropdownOpen(false);
      }
      if (speakerDropdownRef.current && !speakerDropdownRef.current.contains(event.target as Node)) {
        setSpeakerDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleAddToQueue = () => {
    if (!selectedPodcast || !selectedSpeaker || !topicTitle.trim()) {
      toast({
        title: "Missing fields",
        description: "Podcast, speaker, and title are required.",
        variant: "destructive",
      });
      return;
    }

    setQueuedTopics((prev) => [
      ...prev,
      {
        podcast: selectedPodcast,
        speaker: selectedSpeaker,
        title: topicTitle.trim(),
        description: topicDescription.trim(),
        type: topicType,
        source_url: topicSourceUrl.trim(),
        asked_by: topicAskedBy.trim(),
      },
    ]);

    // Clear form fields but keep podcast/speaker selected for convenience
    setTopicTitle("");
    setTopicDescription("");
    setTopicType("auto");
    setTopicSourceUrl("");
    setTopicAskedBy("");
  };

  const handleRemoveFromQueue = (index: number) => {
    setQueuedTopics((prev) => prev.filter((_, i) => i !== index));
  };

  const handleCSVFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setCsvFile(file);
    setCsvErrors([]);
    setParsedRows([]);

    const reader = new FileReader();
    reader.onload = (event) => {
      const csvText = event.target?.result as string;
      parseCSV(csvText);
    };
    reader.readAsText(file);
  };

  const parseCSV = (csvText: string) => {
    const lines = csvText.split("\n").filter((line) => line.trim());
    const rows: ParsedCSVRow[] = [];
    const errors: string[] = [];

    if (lines.length === 0) {
      errors.push("CSV file is empty");
      setCsvErrors(errors);
      setParsedRows([]);
      return;
    }

    // Parse header row
    const headerFields = parseCSVLine(lines[0]).map((f) =>
      f.replace(/^"|"$/g, "").trim().toLowerCase()
    );

    const columnMap: Record<string, number> = {};
    headerFields.forEach((colName, index) => {
      columnMap[colName] = index;
    });

    // Validate required columns
    const requiredColumns = ["podcast_url", "title"];
    const missingColumns = requiredColumns.filter((col) => !(col in columnMap));
    if (missingColumns.length > 0) {
      errors.push(`Missing required columns: ${missingColumns.join(", ")}`);
      setCsvErrors(errors);
      setParsedRows([]);
      return;
    }

    // Parse data rows
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const fields = parseCSVLine(line).map((f) => f.replace(/^"|"$/g, "").trim());

      const getField = (name: string): string | undefined => {
        const idx = columnMap[name];
        if (idx === undefined || idx >= fields.length) return undefined;
        return fields[idx] || undefined;
      };

      const podcastUrl = getField("podcast_url");
      const speakerXHandle = getField("speaker_x_handle");
      const title = getField("title");

      if (!podcastUrl || !title) {
        errors.push(`Row ${i + 1}: Missing required fields (podcast_url, title)`);
        continue;
      }

      // Skip rows without speaker_x_handle (required for topic creation)
      if (!speakerXHandle) {
        errors.push(`Row ${i + 1}: Skipped — no speaker_x_handle provided`);
        continue;
      }

      // Validate podcast URL
      const podcastSlug = getPodcastSlugFromUrl(podcastUrl);
      if (!podcastSlug) {
        errors.push(`Row ${i + 1}: Invalid podcast URL: ${podcastUrl}`);
        continue;
      }

      if (title.length > 500) {
        errors.push(`Row ${i + 1}: Title exceeds 500 characters`);
        continue;
      }

      // Validate type if provided
      const type = getField("type");
      if (type && type !== "statement" && type !== "question") {
        errors.push(`Row ${i + 1}: Type must be "statement" or "question", got "${type}"`);
        continue;
      }

      // Validate source_url if provided
      const sourceUrl = getField("source_url");
      if (sourceUrl) {
        try {
          new URL(sourceUrl);
        } catch {
          errors.push(`Row ${i + 1}: Invalid source URL: ${sourceUrl}`);
          continue;
        }
      }

      const description = getField("description");
      if (description && description.length > 2000) {
        errors.push(`Row ${i + 1}: Description exceeds 2000 characters`);
        continue;
      }

      // Validate asked_by if provided
      const askedBy = getField("asked_by");
      let normalizedAskedBy: string | undefined;
      if (askedBy) {
        normalizedAskedBy = askedBy.startsWith("@")
          ? askedBy.toLowerCase()
          : `@${askedBy.toLowerCase()}`;
      }

      // Normalize handle
      const handle = speakerXHandle.startsWith("@")
        ? speakerXHandle.toLowerCase()
        : `@${speakerXHandle.toLowerCase()}`;

      rows.push({
        podcastUrl,
        podcastSlug,
        speakerXHandle: handle,
        title,
        sourceUrl: sourceUrl || undefined,
        type: type || undefined,
        description: description || undefined,
        askedBy: normalizedAskedBy,
      });
    }

    if (rows.length > 200) {
      errors.push(`CSV contains ${rows.length} valid rows. Maximum allowed is 200.`);
    }

    setCsvErrors(errors);
    setParsedRows(rows.slice(0, 200));
  };

  const resolvePodcastSlugs = async (
    slugs: string[]
  ): Promise<Map<string, string>> => {
    const slugToId = new Map<string, string>();
    const uniqueSlugs = Array.from(new Set(slugs));

    for (const slug of uniqueSlugs) {
      try {
        const response = await fetch(
          `/api/v2/podcasts?search=${encodeURIComponent(slug)}&limit=5`
        );
        const result = await response.json();
        if (result.success && result.data?.podcasts) {
          const match = result.data.podcasts.find(
            (p: PodcastType) => p.slug === slug
          );
          if (match) {
            slugToId.set(slug, match.id);
          }
        }
      } catch (error) {
        console.error(`Error resolving podcast slug: ${slug}`, error);
      }
    }

    return slugToId;
  };

  const submitTopicOneByOne = async (
    topicsPayload: Array<{
      podcast_id: string;
      speaker_x_handle: string;
      title: string;
      type?: string;
      description?: string;
      source_url?: string;
      asked_by?: string;
    }>,
    topicMeta: Array<{ title: string; podcastName: string; speakerHandle: string; askedBy?: string }>,
    postAsDlogos: boolean
  ) => {
    // Initialize all as pending
    const initialResults: TopicResult[] = topicMeta.map((meta, idx) => ({
      index: idx,
      status: "pending" as const,
      title: meta.title,
      podcastName: meta.podcastName,
      speakerHandle: meta.speakerHandle,
      askedBy: meta.askedBy,
    }));
    setResults(initialResults);
    setShowResults(true);
    setIsSubmitting(true);

    let succeeded = 0;
    let failed = 0;

    for (let i = 0; i < topicsPayload.length; i++) {
      // Mark current as processing
      setResults((prev) =>
        prev.map((r) => (r.index === i ? { ...r, status: "processing" as const } : r))
      );

      try {
        const response = await fetch("/api/v2/admin/topics/bulk", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ topics: [topicsPayload[i]], post_as_dlogos: postAsDlogos }),
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
          failed++;
          setResults((prev) =>
            prev.map((r) =>
              r.index === i
                ? { ...r, status: "failed" as const, error: data.message || data.error || "Failed to create topic" }
                : r
            )
          );
        } else {
          const result = data.data.results[0];
          if (result.success) {
            succeeded++;
            setResults((prev) =>
              prev.map((r) => (r.index === i ? { ...r, status: "success" as const } : r))
            );
          } else {
            failed++;
            setResults((prev) =>
              prev.map((r) =>
                r.index === i ? { ...r, status: "failed" as const, error: result.message || result.error } : r
              )
            );
          }
        }
      } catch (error) {
        failed++;
        setResults((prev) =>
          prev.map((r) =>
            r.index === i
              ? { ...r, status: "failed" as const, error: (error as Error).message }
              : r
          )
        );
      }

      // Auto-scroll to latest result
      setTimeout(() => resultsEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }

    setIsSubmitting(false);
    toast({
      title: "Topics Created",
      description: `${succeeded}/${topicsPayload.length} topics created successfully.${failed > 0 ? ` ${failed} failed.` : ""}`,
    });
  };

  const handleSubmitManual = async () => {
    if (queuedTopics.length === 0) {
      toast({ title: "No topics", description: "Add at least one topic to the queue.", variant: "destructive" });
      return;
    }

    const topicsPayload = queuedTopics.map((qt) => ({
      podcast_id: qt.podcast.id,
      speaker_x_handle: qt.speaker.x_handle,
      title: qt.title,
      type: qt.type === "auto" ? undefined : qt.type,
      description: qt.description || undefined,
      source_url: qt.source_url || undefined,
      asked_by: qt.asked_by || undefined,
    }));

    const topicMeta = queuedTopics.map((qt) => ({
      title: qt.title,
      podcastName: qt.podcast.name,
      speakerHandle: qt.speaker.x_handle,
      askedBy: qt.asked_by || undefined,
    }));

    await submitTopicOneByOne(topicsPayload, topicMeta, postAsDlogos);
    setQueuedTopics([]);
  };

  const handleSubmitCSV = async () => {
    if (parsedRows.length === 0) {
      toast({ title: "No valid rows", description: "Upload a CSV with valid rows first.", variant: "destructive" });
      return;
    }

    // Resolve podcast slugs to IDs first
    setIsSubmitting(true);
    const slugs = parsedRows.map((r) => r.podcastSlug);
    const slugToId = await resolvePodcastSlugs(slugs);

    const unresolvedSlugs = Array.from(new Set(slugs)).filter(
      (s) => !slugToId.has(s)
    );
    if (unresolvedSlugs.length > 0) {
      toast({
        title: "Warning",
        description: `Could not find podcasts for: ${unresolvedSlugs.join(", ")}`,
        variant: "destructive",
      });
    }

    const filteredRows = parsedRows.filter((row) => slugToId.has(row.podcastSlug));

    if (filteredRows.length === 0) {
      toast({ title: "Error", description: "No valid topics to submit after resolving podcasts.", variant: "destructive" });
      setIsSubmitting(false);
      return;
    }

    const topicsPayload = filteredRows.map((row) => ({
      podcast_id: slugToId.get(row.podcastSlug)!,
      speaker_x_handle: row.speakerXHandle,
      title: row.title,
      type: row.type as "statement" | "question" | undefined,
      description: row.description || undefined,
      source_url: row.sourceUrl || undefined,
      asked_by: row.askedBy || undefined,
    }));

    const topicMeta = filteredRows.map((row) => ({
      title: row.title,
      podcastName: row.podcastSlug,
      speakerHandle: row.speakerXHandle,
      askedBy: row.askedBy || undefined,
    }));

    setIsSubmitting(false); // submitTopicOneByOne will set it back
    await submitTopicOneByOne(topicsPayload, topicMeta, postAsDlogos);

    setParsedRows([]);
    setCsvFile(null);
    setCsvErrors([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const downloadExampleCSV = () => {
    const blob = new Blob([EXAMPLE_CSV], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "topics_example.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleReset = () => {
    setResults([]);
    setShowResults(false);
    setQueuedTopics([]);
    setParsedRows([]);
    setCsvFile(null);
    setCsvErrors([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const succeededCount = results.filter((r) => r.status === "success").length;
  const failedCount = results.filter((r) => r.status === "failed").length;
  const processedCount = succeededCount + failedCount;
  const pendingCount = results.filter((r) => r.status === "pending" || r.status === "processing").length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add Topics / Questions</DialogTitle>
          <DialogDescription>
            Add discussion topics and questions for podcast nominations. Topics will be created on behalf of dLogos.
          </DialogDescription>
        </DialogHeader>

        <div className="px-1 pb-3">
          <PostAsDlogosToggle
            value={postAsDlogos}
            onChange={setPostAsDlogos}
            label="Post fallback author as @dlogosxyz"
          />
          <p className="mt-1.5 text-xs text-muted-foreground">
            Topic rows with an <code>asked_by</code> handle keep that attribution.
          </p>
        </div>

        {showResults ? (
          // --- Progress / Results View ---
          <div className="space-y-4">
            {/* Progress bar */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">
                  {isSubmitting
                    ? `Processing ${processedCount + 1} of ${results.length}...`
                    : `Done — ${succeededCount} of ${results.length} succeeded`}
                </span>
                <span className="font-mono text-xs">
                  {Math.round((processedCount / results.length) * 100)}%
                </span>
              </div>
              <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    failedCount > 0 && !isSubmitting
                      ? "bg-yellow-500"
                      : "bg-teal-600"
                  }`}
                  style={{ width: `${(processedCount / results.length) * 100}%` }}
                />
              </div>
            </div>

            {/* Summary badges */}
            <div className="flex items-center gap-3 flex-wrap">
              {succeededCount > 0 && (
                <Badge variant="default" className="bg-green-600 text-sm">
                  {succeededCount} created
                </Badge>
              )}
              {failedCount > 0 && (
                <Badge variant="destructive" className="text-sm">
                  {failedCount} failed
                </Badge>
              )}
              {pendingCount > 0 && (
                <Badge variant="outline" className="text-sm">
                  {pendingCount} remaining
                </Badge>
              )}
            </div>

            {/* Live results list */}
            <div className="max-h-[350px] overflow-y-auto space-y-1.5">
              {results.map((r) => (
                <div
                  key={r.index}
                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border text-sm ${
                    r.status === "success"
                      ? "border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-950"
                      : r.status === "failed"
                      ? "border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950"
                      : r.status === "processing"
                      ? "border-teal-200 bg-teal-50 dark:border-teal-800 dark:bg-teal-950"
                      : "border-border bg-muted/30"
                  }`}
                >
                  {r.status === "success" ? (
                    <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" />
                  ) : r.status === "failed" ? (
                    <XCircle className="h-4 w-4 text-red-600 mt-0.5 flex-shrink-0" />
                  ) : r.status === "processing" ? (
                    <Loader2 className="h-4 w-4 text-teal-600 mt-0.5 flex-shrink-0 animate-spin" />
                  ) : (
                    <div className="h-4 w-4 rounded-full border-2 border-muted-foreground/30 mt-0.5 flex-shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium truncate">{r.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.podcastName} &middot; {r.speakerHandle}
                      {r.askedBy && (
                        <span className="text-purple-600 ml-1">by {r.askedBy}</span>
                      )}
                    </p>
                    {r.error && (
                      <p className="text-xs text-red-600 mt-0.5">{r.error}</p>
                    )}
                  </div>
                </div>
              ))}
              <div ref={resultsEndRef} />
            </div>

            {!isSubmitting && (
              <div className="flex gap-2">
                <Button onClick={handleReset} variant="outline">
                  Add More
                </Button>
                <Button onClick={() => onOpenChange(false)}>Done</Button>
              </div>
            )}
          </div>
        ) : (
          // --- Input View ---
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as "manual" | "csv")}
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="manual">Manual Entry</TabsTrigger>
              <TabsTrigger value="csv">CSV Upload</TabsTrigger>
            </TabsList>

            {/* === Manual Entry Tab === */}
            <TabsContent value="manual" className="space-y-4 mt-4">
              {/* Podcast Search */}
              <div className="space-y-2" ref={podcastDropdownRef}>
                <Label>Podcast</Label>
                {selectedPodcast ? (
                  <div className="flex items-center gap-2 p-2 border rounded-lg bg-muted/50">
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={selectedPodcast.image_url || ""} />
                      <AvatarFallback>{selectedPodcast.name?.[0]}</AvatarFallback>
                    </Avatar>
                    <span className="text-sm font-medium flex-1">{selectedPodcast.name}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedPodcast(null);
                        setPodcastSearchQuery("");
                      }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                ) : (
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search podcasts..."
                      value={podcastSearchQuery}
                      onChange={(e) => {
                        setPodcastSearchQuery(e.target.value);
                        setPodcastDropdownOpen(true);
                      }}
                      onFocus={() => podcastSuggestions.length > 0 && setPodcastDropdownOpen(true)}
                      className="pl-9"
                    />
                    {podcastDropdownOpen && (podcastSuggestions.length > 0 || loadingPodcasts) && (
                      <div className="absolute z-50 w-full mt-1 bg-background border rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {loadingPodcasts ? (
                          <div className="flex items-center justify-center p-3">
                            <Loader2 className="h-4 w-4 animate-spin" />
                          </div>
                        ) : (
                          podcastSuggestions.map((p) => (
                            <button
                              key={p.id}
                              className="flex items-center gap-2 w-full p-2 hover:bg-accent text-left"
                              onClick={() => {
                                setSelectedPodcast({
                                  id: p.id,
                                  name: p.name,
                                  slug: p.slug,
                                  image_url: p.image_url,
                                });
                                setPodcastSearchQuery("");
                                setPodcastDropdownOpen(false);
                              }}
                            >
                              <Avatar className="h-6 w-6">
                                <AvatarImage src={p.image_url || ""} />
                                <AvatarFallback>{p.name?.[0]}</AvatarFallback>
                              </Avatar>
                              <span className="text-sm">{p.name}</span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Speaker Search */}
              <div className="space-y-2" ref={speakerDropdownRef}>
                <Label>Speaker / Guest</Label>
                {selectedSpeaker ? (
                  <div className="flex items-center gap-2 p-2 border rounded-lg bg-muted/50">
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={selectedSpeaker.image_url || ""} />
                      <AvatarFallback>
                        {selectedSpeaker.first_name?.[0]}
                        {selectedSpeaker.last_name?.[0]}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1">
                      <span className="text-sm font-medium">
                        {selectedSpeaker.first_name} {selectedSpeaker.last_name}
                      </span>
                      <span className="text-xs text-muted-foreground ml-2">
                        {selectedSpeaker.x_handle}
                      </span>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSelectedSpeaker(null);
                        setSpeakerSearchQuery("");
                      }}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                ) : (
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search by name or @handle..."
                      value={speakerSearchQuery}
                      onChange={(e) => {
                        setSpeakerSearchQuery(e.target.value);
                        setSpeakerDropdownOpen(true);
                      }}
                      onFocus={() => speakerSuggestions.length > 0 && setSpeakerDropdownOpen(true)}
                      className="pl-9"
                    />
                    {speakerDropdownOpen && (speakerSuggestions.length > 0 || loadingSpeakers) && (
                      <div className="absolute z-50 w-full mt-1 bg-background border rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {loadingSpeakers ? (
                          <div className="flex items-center justify-center p-3">
                            <Loader2 className="h-4 w-4 animate-spin" />
                          </div>
                        ) : (
                          speakerSuggestions.map((s) => (
                            <button
                              key={s.id}
                              className="flex items-center gap-2 w-full p-2 hover:bg-accent text-left"
                              onClick={() => {
                                setSelectedSpeaker({
                                  id: s.id,
                                  first_name: s.first_name,
                                  last_name: s.last_name,
                                  image_url: s.image_url,
                                  x_handle: s.x_handle || "",
                                });
                                setSpeakerSearchQuery("");
                                setSpeakerDropdownOpen(false);
                              }}
                            >
                              <Avatar className="h-6 w-6">
                                <AvatarImage src={s.image_url || ""} />
                                <AvatarFallback>
                                  {s.first_name?.[0]}
                                  {s.last_name?.[0]}
                                </AvatarFallback>
                              </Avatar>
                              <div>
                                <span className="text-sm">
                                  {s.first_name} {s.last_name}
                                </span>
                                {s.x_handle && (
                                  <span className="text-xs text-muted-foreground ml-1">
                                    {s.x_handle}
                                  </span>
                                )}
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Topic Title */}
              <div className="space-y-2">
                <Label>Title</Label>
                <Input
                  placeholder="Enter topic or question..."
                  value={topicTitle}
                  onChange={(e) => setTopicTitle(e.target.value)}
                  maxLength={500}
                />
                <p className="text-xs text-muted-foreground">{topicTitle.length}/500</p>
              </div>

              {/* Source URL */}
              <div className="space-y-2">
                <Label>Source URL (optional)</Label>
                <Input
                  placeholder="https://x.com/user/status/..."
                  value={topicSourceUrl}
                  onChange={(e) => setTopicSourceUrl(e.target.value)}
                />
              </div>

              {/* Asked By */}
              <div className="space-y-2">
                <Label>Asked By (optional)</Label>
                <Input
                  placeholder="@username — original submitter's X handle"
                  value={topicAskedBy}
                  onChange={(e) => setTopicAskedBy(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  If set, this user will be shown as the topic creator (triggers Apify profile scrape).
                </p>
              </div>

              {/* Type */}
              <div className="space-y-2">
                <Label>Type</Label>
                <Select value={topicType} onValueChange={(v) => setTopicType(v as "auto" | "statement" | "question")}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Auto-detect</SelectItem>
                    <SelectItem value="statement">Topic</SelectItem>
                    <SelectItem value="question">Question</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Description */}
              <div className="space-y-2">
                <Label>Description (optional)</Label>
                <Textarea
                  placeholder="Additional context..."
                  value={topicDescription}
                  onChange={(e) => setTopicDescription(e.target.value)}
                  maxLength={2000}
                  rows={2}
                />
              </div>

              {/* Add to Queue Button */}
              <Button
                onClick={handleAddToQueue}
                disabled={!selectedPodcast || !selectedSpeaker || !topicTitle.trim()}
                className="w-full"
                variant="outline"
              >
                <Plus className="w-4 h-4 mr-2" />
                Add to Queue
              </Button>

              {/* Queue Preview */}
              {queuedTopics.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label>Queued Topics ({queuedTopics.length})</Label>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setQueuedTopics([])}
                      className="text-xs text-muted-foreground"
                    >
                      Clear All
                    </Button>
                  </div>
                  <div className="max-h-[200px] overflow-y-auto space-y-2">
                    {queuedTopics.map((qt, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-2 p-2 border rounded-lg text-sm"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="font-medium truncate">{qt.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {qt.podcast.name} &middot; {qt.speaker.x_handle}
                            {qt.type !== "auto" && (
                              <Badge variant="outline" className="ml-1 text-[10px]">
                                {qt.type}
                              </Badge>
                            )}
                          </p>
                          {qt.source_url && (
                            <p className="text-xs text-blue-600 truncate">{qt.source_url}</p>
                          )}
                          {qt.asked_by && (
                            <p className="text-xs text-purple-600">Asked by: {qt.asked_by}</p>
                          )}
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveFromQueue(idx)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    ))}
                  </div>

                  <Button
                    onClick={handleSubmitManual}
                    disabled={isSubmitting}
                    className="w-full bg-gradient-to-r from-teal-600 to-teal-700 hover:from-teal-700 hover:to-teal-800 text-white"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Creating Topics...
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4 mr-2" />
                        Submit {queuedTopics.length} Topic{queuedTopics.length !== 1 ? "s" : ""}
                      </>
                    )}
                  </Button>
                </div>
              )}
            </TabsContent>

            {/* === CSV Upload Tab === */}
            <TabsContent value="csv" className="space-y-4 mt-4">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  onClick={downloadExampleCSV}
                  size="sm"
                >
                  <Download className="w-4 h-4 mr-2" />
                  Download Example CSV
                </Button>
              </div>

              <div className="space-y-2">
                <Label>CSV File</Label>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv"
                    onChange={handleCSVFileChange}
                    className="hidden"
                  />
                  <Button
                    variant="outline"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full"
                  >
                    <FileText className="w-4 h-4 mr-2" />
                    {csvFile ? csvFile.name : "Choose CSV File"}
                  </Button>
                </div>
              </div>

              <p className="text-xs text-muted-foreground">
                Required columns: <code>podcast_url</code>, <code>title</code>, <code>speaker_x_handle</code> (rows without speaker are skipped)
                <br />
                Optional columns: <code>source_url</code>, <code>asked_by</code>, <code>type</code>, <code>description</code>
              </p>

              {/* Errors */}
              {csvErrors.length > 0 && (
                <div className="space-y-1 p-3 border border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-950 rounded-lg">
                  <div className="flex items-center gap-2 text-red-600 text-sm font-medium">
                    <AlertCircle className="h-4 w-4" />
                    {csvErrors.length} error{csvErrors.length !== 1 ? "s" : ""} found
                  </div>
                  <div className="max-h-[150px] overflow-y-auto">
                    {csvErrors.map((err, idx) => (
                      <p key={idx} className="text-xs text-red-600">
                        {err}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              {/* Valid rows preview */}
              {parsedRows.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-sm">
                      {parsedRows.length} valid row{parsedRows.length !== 1 ? "s" : ""}
                    </Badge>
                  </div>

                  <div className="max-h-[200px] overflow-y-auto space-y-1">
                    {parsedRows.slice(0, 20).map((row, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-2 p-2 border rounded text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-medium truncate">{row.title}</p>
                          <p className="text-muted-foreground">
                            {row.podcastSlug} &middot; {row.speakerXHandle}
                            {row.type && (
                              <Badge variant="outline" className="ml-1 text-[10px]">
                                {row.type}
                              </Badge>
                            )}
                          </p>
                          {row.sourceUrl && (
                            <p className="text-blue-600 truncate">{row.sourceUrl}</p>
                          )}
                          {row.askedBy && (
                            <p className="text-purple-600">Asked by: {row.askedBy}</p>
                          )}
                        </div>
                      </div>
                    ))}
                    {parsedRows.length > 20 && (
                      <p className="text-xs text-muted-foreground text-center py-1">
                        ...and {parsedRows.length - 20} more
                      </p>
                    )}
                  </div>

                  <Button
                    onClick={handleSubmitCSV}
                    disabled={isSubmitting}
                    className="w-full bg-gradient-to-r from-teal-600 to-teal-700 hover:from-teal-700 hover:to-teal-800 text-white"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        Creating Topics...
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4 mr-2" />
                        Submit {parsedRows.length} Topic{parsedRows.length !== 1 ? "s" : ""}
                      </>
                    )}
                  </Button>
                </div>
              )}
            </TabsContent>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
