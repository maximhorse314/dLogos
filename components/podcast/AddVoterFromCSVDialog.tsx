"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/use-toast";
import { Loader2, Upload, FileText, AlertCircle, Info, Download } from "lucide-react";
import { z } from "zod";
import { useAccessToken } from "@/hooks/useAccessToken";
import { VoterAddResultsModal, VoterAddResult } from "./VoterAddResultsModal";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Checkbox } from "@/components/ui/checkbox";
import { delay } from "@/utils/asyncQueue";
import { normalizeXPostDate } from "@/utils/xPostDate";


// X Handle validation schemas
const XHandleSchema = z.string().min(1, "X handle is required");
const XHandlesListSchema = z.array(XHandleSchema).min(1, "At least one voter handle required");

// Podcast URL validation schema
const PodcastUrlSchema = z
  .string()
  .url("Must be a valid URL")
  .refine(
    (url) =>
      /^https:\/\/(testnet\.)?dlogos\.xyz\/podcasts\/[\w-]+$/.test(url),
    "Podcast URL must be from dlogos.xyz or testnet.dlogos.xyz"
  );

// Schema for validating individual tweet URLs
const tweetUrlStringSchema = z
  .string()
  .refine(
    (url) => {
      // Clean URL by removing query parameters and fragments for validation
      const cleanUrl = url.split('?')[0].split('#')[0].trim();
      if (!cleanUrl) return false;
      try {
        new URL(cleanUrl);
        return cleanUrl.includes("x.com/") || cleanUrl.includes("twitter.com/");
      } catch {
        return false;
      }
    },
    "Must be a valid URL from x.com or twitter.com"
  )
  .refine(
    (url) => {
      // Clean URL by removing query parameters and fragments for validation
      const cleanUrl = url.split('?')[0].split('#')[0].trim();
      return /^https?:\/\/(www\.)?(x\.com|twitter\.com)\/\w+\/status\/\d+/.test(cleanUrl);
    },
    "URL must be a valid tweet URL (e.g., https://x.com/username/status/1234567890)"
  );

// Schema for CSV rows
const CSVRowSchema = z.object({
  podcastUrl: PodcastUrlSchema,
  nomineeXHandle: XHandleSchema,
  nominationTweetUrls: z
    .string()
    .optional()
    .transform((val) => {
      // Parse comma-separated tweet URLs
      if (!val || !val.trim()) return [];
      return val
        .split(',')
        .map(url => url.trim())
        .filter(url => url.length > 0);
    })
    .pipe(z.array(tweetUrlStringSchema).optional()),
  voterHandles: XHandlesListSchema.optional(),
  timestamp: z
    .string()
    .optional()
    .transform((val) => {
      // Parse human-readable timestamp formats
      // Returns the parsed ISO 8601 string or null if invalid
      if (!val || !val.trim()) return null;
      return normalizeXPostDate(val);
    })
    .nullable(),
  // Optional original tweet body. When the row has exactly one reply_url, we
  // attach this to that vote so it lands in nomination_signatures.comment.
  // Rows with multiple reply_urls drop this (we'd otherwise need per-URL
  // alignment) and fall back to fetching text from the X API.
  tweetText: z.string().trim().max(10000).optional(),
});

interface AddVoterFromCSVDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface CSVRow {
  podcastUrl: string;
  nominationTweetUrls?: string[]; // Array of tweet URLs
  nomineeXHandle: string;
  voterHandles?: string[];
  timestamp?: string | null; // Optional ISO 8601 datetime (parsed from human-readable format)
  rawTimestamp?: string; // Keep original timestamp string for error messages
  tweetText?: string; // Optional original tweet body, attached to the vote when reply_url has exactly one URL
}

const extractHandleFromTweetUrl = (tweetUrl: string): string | null => {
  try {
    // Remove query parameters and fragments before parsing
    const cleanUrl = tweetUrl.split('?')[0].split('#')[0];
    const url = new URL(cleanUrl);
    const pathParts = url.pathname.split("/").filter(Boolean);
    
    // Tweet URL format: /username/status/123456
    // We want the username part (first segment)
    if (pathParts.length >= 1) {
      const username = pathParts[0];
      return username.startsWith("@") ? username.toLowerCase() : `@${username.toLowerCase()}`;
    }
    return null;
  } catch {
    return null;
  }
};


interface Vote {
  voter: string;
  tweetUrl?: string; // Optional tweet URL for this specific vote
  timestamp?: string; // Optional manual timestamp for this vote
  tweetText?: string; // Optional original tweet body, written to signature.comment server-side
}

interface ProcessedBatch {
  podcastSlug: string;
  nominee: string;
  votes: Vote[]; // Array of votes with their associated tweet URLs and timestamps
}

const getPodcastSlugFromUrl = (url: string) => {
  try {
    const parts = new URL(url).pathname.split("/");
    const index = parts.findIndex((p) => p === "podcasts");
    if (index !== -1 && parts.length > index + 1) {
      return parts[index + 1]; // slug right after /podcasts/
    }
    return "";
  } catch {
    return "";
  }
};

// Timestamp parsing lives in the shared `normalizeXPostDate` util so the admin
// CSV dialog, /api/v2/add-voters, and /api/v2/external/upload-votes all derive
// the X post date identically (BLD-2206).

// ==================== API Request Helpers ====================

interface ChunkResult {
  success: boolean;
  data?: any;
  error?: string;
  chunk: any[];
}

interface AggregatedResult {
  success: boolean;
  error?: string;
  results: any[];
  nominationUrls: string[];
  warning?: string;
}

/**
 * Sends a single chunk of votes to the API
 */
const sendVoteChunk = async (
  chunk: any[],
  podcastSlug: string,
  accessToken: string | null
): Promise<ChunkResult> => {
  if (!accessToken) {
    return {
      success: false,
      error: "Authentication token not available",
      chunk,
    };
  }

  try {
    const response = await fetch("/api/v2/add-voters", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        podcastSlug,
        votes: chunk,
      }),
    });

    // Check HTTP status first
    if (!response.ok) {
      let errorMessage = `HTTP ${response.status}: ${response.statusText}`;
      try {
        const errorData = await response.json();
        errorMessage = errorData?.message || errorData?.error || errorMessage;
      } catch {
        // If JSON parsing fails, use the status text
      }
      
      console.error("API request failed:", {
        status: response.status,
        statusText: response.statusText,
        errorMessage,
      });
      
      return {
        success: false,
        error: errorMessage,
        chunk,
      };
    }

    const data = await response.json();

    // Check if the response indicates an error (success: false)
    if (!data?.success) {
      const errorMessage = data?.message || data?.error || "Unknown error";
      console.error("API returned error:", {
        data,
        errorMessage,
      });
      
      return {
        success: false,
        error: errorMessage,
        chunk,
        data, // Include data for debugging
      };
    }

    return { success: true, data, chunk };
  } catch (error) {
    console.error("Network or parsing error:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Network error",
      chunk,
    };
  }
};

/**
 * Processes votes in parallel chunks of specified size
 */
const processVotesInChunks = async (
  votes: any[],
  podcastSlug: string,
  accessToken: string | null,
  batchSize: number
): Promise<ChunkResult[]> => {
  const totalChunks = Math.ceil(votes.length / batchSize);
  
  const chunkPromises = Array.from({ length: totalChunks }, (_, chunkIndex) => {
    const startIndex = chunkIndex * batchSize;
    const endIndex = Math.min(startIndex + batchSize, votes.length);
    const chunk = votes.slice(startIndex, endIndex);
    
    return sendVoteChunk(chunk, podcastSlug, accessToken);
  });

  const settledResults = await Promise.allSettled(chunkPromises);
  
  // Convert settled results to ChunkResult format
  return settledResults.map((result, index) => {
    if (result.status === 'fulfilled') {
      return result.value;
    }
    
    // Handle unexpected promise rejection
    console.error("Unexpected promise rejection:", result.reason);
    const chunkStartIndex = index * batchSize;
    const chunkEndIndex = Math.min(chunkStartIndex + batchSize, votes.length);
    const chunk = votes.slice(chunkStartIndex, chunkEndIndex);
    
    return {
      success: false,
      error: result.reason instanceof Error ? result.reason.message : "Unknown error",
      chunk,
    };
  });
};

/**
 * Aggregates results from multiple chunks into a single result
 */
const aggregateChunkResults = (
  chunkResults: ChunkResult[],
  nominee: string
): AggregatedResult => {
  const results: any[] = [];
  const nominationUrls = new Set<string>();
  let hasError = false;
  let errorMessage: string | undefined;

  for (const chunkResult of chunkResults) {
    if (!chunkResult.success || chunkResult.error) {
      // Network error or request failure
      hasError = true;
      errorMessage = chunkResult.error;
      
      chunkResult.chunk.forEach(() => {
        results.push({
          success: false,
          error: errorMessage,
          nomineeHandle: nominee,
          voterHandle: "",
        });
      });
      continue;
    }

    const { data } = chunkResult;
    
    if (data?.success && data?.data) {
      // Successful API response - handle both batch and single vote modes
      if (data.data.results && Array.isArray(data.data.results)) {
        // Batch mode: results array is provided
        results.push(...data.data.results);
      } else if (data.data.message) {
        // Single vote mode or batch mode with summary only
        // Create success results for each vote in the chunk
        chunkResult.chunk.forEach((vote) => {
          results.push({
            success: true,
            nomineeHandle: nominee,
            voterHandle: vote.voter || "",
          });
        });
      }
      
      if (data.data.nominationUrls) {
        const urls = Array.isArray(data.data.nominationUrls) 
          ? data.data.nominationUrls 
          : [data.data.nominationUrls];
        urls.forEach((url: string) => nominationUrls.add(url));
      }
    } else {
      // API returned error
      hasError = true;
      errorMessage = data?.message || data?.error || "Unknown error";
      
      console.error("API response error:", {
        data,
        chunkResult,
        nominee,
      });
      
      chunkResult.chunk.forEach(() => {
        results.push({
          success: false,
          error: errorMessage,
          nomineeHandle: nominee,
          voterHandle: "",
        });
      });
    }
  }

  return {
    success: !hasError,
    error: errorMessage,
    results,
    nominationUrls: Array.from(nominationUrls),
  };
};

/**
 * Formats processed results into final VoterAddResult format
 */
const formatBatchResults = (processedResults: any[]) => {
  return processedResults.map((result) => {
    const hasFailures = result.results.some((r: any) => !r.success);
    const errors = result.results
      .filter((r: any) => !r.success)
      .map((r: any) => r.error || "Unknown error");
    
    return {
      rowNumber: result.batchIndex + 1,
      podcastSlug: result.batch.podcastSlug,
      nominees: [result.batch.nominee],
      success: result.success && !hasFailures,
      error: result.error || (errors.length > 0 ? errors.join("; ") : undefined),
      nominationUrls: result.nominationUrls,
      warning: result.warning,
    };
  });
};

export function AddVoterFromCSVDialog({ open, onOpenChange }: AddVoterFromCSVDialogProps) {
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [processedData, setProcessedData] = useState<ProcessedBatch[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [validRows, setValidRows] = useState<CSVRow[]>([]);
  const [rowWarning, setRowWarning] = useState<string | null>(null);
  const [results, setResults] = useState<VoterAddResult[]>([]);
  const [showResults, setShowResults] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { accessToken, isLoading: isTokenLoading, refreshToken } = useAccessToken();
  
  // Queue progress state
  const [queueProgress, setQueueProgress] = useState<{
    currentBatch: number;
    totalBatches: number;
    currentNominee: string;
    completedBatches: number;
    successCount: number;
    failureCount: number;
  } | null>(null);

  // Feature toggles
  const [voteAsDLogos, setVoteAsDLogos] = useState(false);
  const [setDLogosAsNominator, setSetDLogosAsNominator] = useState(false);

  // Auto-check setDLogosAsNominator when voteAsDLogos is enabled
  useEffect(() => {
    if (voteAsDLogos) {
      setSetDLogosAsNominator(true);
    }
  }, [voteAsDLogos]);

  // Helper to parse CSV line with quoted fields
  const parseCSVLine = (line: string): string[] => {
    const fields: string[] = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      const nextChar = line[i + 1];

      if (char === "\"") {
        if (inQuotes && nextChar === "\"") {
          current += "\"";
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

  // Parse CSV and validate using column name mapping
  const parseCSV = (csvText: string): CSVRow[] => {
    const lines = csvText.split("\n").filter((line) => line.trim());
    const rows: CSVRow[] = [];
    const parsedErrors: string[] = [];

    if (lines.length === 0) {
      parsedErrors.push("CSV file is empty");
      setErrors(parsedErrors);
      setValidRows([]);
      return rows;
    }

    // Parse header row to create column name mapping
    const headerLine = lines[0];
    const headerFields = parseCSVLine(headerLine).map(f => f.replace(/^"|"$/g, "").trim());
    
    // Create mapping of column names to indices (case-insensitive, but keeping underscores)
    const columnMap: Record<string, number> = {};
    headerFields.forEach((colName, index) => {
      const normalized = colName.toLowerCase().trim();
      columnMap[normalized] = index;
    });

    // Standard column names (case-insensitive)
    const STANDARD_COLUMNS = {
      podcastUrl: "podcast_url",
      nomineeHandle: "nominee_handle",
      replyUrl: "reply_url", // Preferred - accepts comma-separated URLs
      nominationTweetUrls: "nomination_tweet_urls", // Legacy - for backward compatibility
      nominationTweetUrl: "nomination_tweet_url", // Legacy - for backward compatibility
      voterHandles: "voter_handles",
      timestamp: "timestamp",
      tweetText: "tweet_text", // Optional original tweet body; only honored when reply_url has exactly one URL
    };

    // Validate required columns exist
    const requiredColumns = [STANDARD_COLUMNS.podcastUrl, STANDARD_COLUMNS.nomineeHandle];
    const missingColumns = requiredColumns.filter(col => !(col.toLowerCase() in columnMap));
    
    if (missingColumns.length > 0) {
      parsedErrors.push(
        `Missing required columns: ${missingColumns.join(", ")}`
      );
      setErrors(parsedErrors);
      setValidRows([]);
      return rows;
    }

    // Parse data rows
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const fields = parseCSVLine(line).map(f => f.replace(/^"|"$/g, "").trim());

      // Extract values by column name (using standard names only)
      const getFieldValue = (standardColumnName: string): string | undefined => {
        const index = columnMap[standardColumnName.toLowerCase()];
        if (index === undefined || index >= fields.length) {
          return undefined;
        }
        return fields[index] || undefined;
      };

      const podcastUrl = getFieldValue(STANDARD_COLUMNS.podcastUrl);
      const nomineeXHandle = getFieldValue(STANDARD_COLUMNS.nomineeHandle);
      
      // Support multiple column names for backward compatibility
      // Try reply_url first (preferred), then fall back to legacy names
      let nominationTweetUrls = getFieldValue(STANDARD_COLUMNS.replyUrl);
      if (!nominationTweetUrls) {
        nominationTweetUrls = getFieldValue(STANDARD_COLUMNS.nominationTweetUrls);
      }
      if (!nominationTweetUrls) {
        nominationTweetUrls = getFieldValue(STANDARD_COLUMNS.nominationTweetUrl);
      }
      const voterHandles = getFieldValue(STANDARD_COLUMNS.voterHandles);
      const timestamp = getFieldValue(STANDARD_COLUMNS.timestamp);
      const tweetText = getFieldValue(STANDARD_COLUMNS.tweetText);

      // Validate required fields
      if (!podcastUrl || !nomineeXHandle) {
        parsedErrors.push(
          `Row ${i + 1}: Missing required fields (podcast_url and nominee_handle are required)`
        );
        continue;
      }

      // Parse voter handles string into array
      let voterHandlesArray: string[] | undefined;
      if (voterHandles) {
        let cleaned = voterHandles.trim();
        // Remove surrounding quotes
        if ((cleaned.startsWith("\"") && cleaned.endsWith("\"")) || 
            (cleaned.startsWith("'") && cleaned.endsWith("'"))) {
          cleaned = cleaned.slice(1, -1);
        }
        voterHandlesArray = cleaned.split(",").map((h) => h.trim()).filter((h) => h.length > 0);
      }

      // Parse timestamp (but don't fail yet - we'll validate based on whether votes have tweet URLs)
      let parsedTimestamp: string | undefined = undefined;
      if (timestamp) {
        parsedTimestamp = normalizeXPostDate(timestamp) || undefined;
        // Note: We don't fail here even if parsing fails
        // Votes with tweet URLs can proceed (will use tweet timestamp)
        // Votes without tweet URLs will fail in processCSVData if timestamp is invalid
      }

      const validation = CSVRowSchema.safeParse({
        podcastUrl,
        nominationTweetUrls: nominationTweetUrls, // Can be comma-separated string
        nomineeXHandle,
        voterHandles: voterHandlesArray,
        timestamp: parsedTimestamp || undefined,
        tweetText: tweetText || undefined,
      });

      if (!validation.success) {
        validation.error.issues.forEach((issue) => {
          parsedErrors.push(`Row ${i + 1}: ${issue.message}`);
        });
        continue;
      }

      // Store the validated row with parsed timestamp and raw timestamp
      const validatedRow = validation.data;
      rows.push({
        ...validatedRow,
        timestamp: parsedTimestamp || undefined,
        rawTimestamp: timestamp || undefined, // Keep original for error messages
        tweetText: validatedRow.tweetText || undefined,
      });
    }

    if (rows.length > 200) {
      setRowWarning(`Warning: CSV contains ${rows.length} rows. Max allowed is 200.`);
    } else {
      setRowWarning(null);
    }

    setErrors(parsedErrors);
    setValidRows(rows);
    return rows;
  };

  const processCSVData = (rows: CSVRow[]): ProcessedBatch[] => {
    const batches: ProcessedBatch[] = [];
    
    rows.forEach((row) => {
      const podcastSlug = getPodcastSlugFromUrl(row.podcastUrl);
      if (!podcastSlug) {
        setErrors((prev) => [...prev, `Invalid podcast URL: ${row.podcastUrl}`]);
        return;
      }

      // Track handles with their associated tweet URLs and original case
      const handleToTweetMap = new Map<string, string>(); // lowerHandle -> tweetUrl
      const originalCaseHandles = new Map<string, string>(); // lowerHandle -> originalHandle
      const votes: Vote[] = [];

      // 1. Add @dlogosxyz first if toggle is on (no tweet URL for this vote)
      // Timestamp is applied if provided in CSV (optional)
      if (voteAsDLogos) {
        votes.push({
          voter: "@dlogosxyz",
          timestamp: row.timestamp || undefined,
        });
      }

      // 2. Extract handles from all tweet URLs
      if (row.nominationTweetUrls && row.nominationTweetUrls.length > 0) {
        row.nominationTweetUrls.forEach((tweetUrl) => {
          const handle = extractHandleFromTweetUrl(tweetUrl);
          if (handle) {
            const lowerHandle = handle.toLowerCase();
            // Map handle to tweet URL (if handle appears in multiple tweets, keep the first one)
            if (!handleToTweetMap.has(lowerHandle)) {
              handleToTweetMap.set(lowerHandle, tweetUrl);
            }
            // Store original case handle
            if (!originalCaseHandles.has(lowerHandle)) {
              originalCaseHandles.set(lowerHandle, handle);
            }
          }
        });
      }

      // 3. Create votes from tweet URLs (these have associated tweet URLs).
      // Only attach the row's tweet_text when there's exactly one reply_url —
      // otherwise we can't tell which URL the text belongs to and we let the
      // server fall back to fetching text from the X API per-tweet.
      const rowHasSingleTweetUrl =
        (row.nominationTweetUrls?.length ?? 0) === 1 && handleToTweetMap.size === 1;
      handleToTweetMap.forEach((tweetUrl, lowerHandle) => {
        const originalHandle = originalCaseHandles.get(lowerHandle) || lowerHandle;

        votes.push({
          voter: originalHandle.startsWith("@") ? originalHandle : `@${originalHandle}`,
          tweetUrl,
          timestamp: row.timestamp || undefined,
          tweetText: rowHasSingleTweetUrl ? row.tweetText : undefined,
        });
      });

      // 4. Add votes from voter_handles that weren't already added (deduplicate)
      // These votes don't have tweet URLs but still use the timestamp if provided
      if (row.voterHandles && row.voterHandles.length > 0) {
        row.voterHandles.forEach((handle) => {
          const normalizedHandle = handle.startsWith("@") ? handle : `@${handle}`;
          const lowerHandle = normalizedHandle.toLowerCase();
          
          // Skip if already added (check if vote already exists for this handle)
          const alreadyHasVote = votes.some(v => v.voter.toLowerCase() === lowerHandle);
          if (alreadyHasVote) {
            return; // Skip - already added from tweet URL or dlogos toggle
          }
          
          // Add vote without tweet URL (from voter_handles column)
          // For votes without tweet URLs, timestamp is REQUIRED if provided in CSV
          // If timestamp was provided but is invalid, we'll catch this during validation
          votes.push({
            voter: normalizedHandle,
            timestamp: row.timestamp || undefined,
          });
        });
      }

      // Ensure at least one voter exists
      if (votes.length === 0) {
        setErrors((prev) => [...prev, `Row with nominee ${row.nomineeXHandle}: At least one voter is required (enable "Vote as dLogos", provide reply_url, or include voter_handles)`]);
        return;
      }

      // Validate that votes without tweet URLs have valid timestamps
      // If timestamp was provided in CSV but is invalid, fail those votes
      const votesWithoutTweetUrls = votes.filter(v => !v.tweetUrl);
      if (votesWithoutTweetUrls.length > 0) {
        // Check if timestamp was provided
        if (row.rawTimestamp) {
          // Timestamp was provided - it MUST be valid for votes without tweet URLs
          if (!row.timestamp || row.timestamp === null) {
            // Timestamp was provided but parsing failed
            const voteHandles = votesWithoutTweetUrls.map(v => v.voter).join(", ");
            setErrors((prev) => [...prev, `Row with nominee ${row.nomineeXHandle}: Votes without tweet URLs (${voteHandles}) require a valid timestamp. Invalid timestamp format: "${row.rawTimestamp}". Use format: "12:56 PM · Mar 21 2025" or "Mar 21 2025" (NO COMMAS in dates)`]);
            return; // Skip this batch
          }
        }
        // If no timestamp was provided, votes without tweet URLs will use current time (database default)
      }

      batches.push({
        podcastSlug,
        nominee: row.nomineeXHandle,
        votes,
      });
    });
    
    return batches;
  };

  // Download example CSV
  const downloadExampleCSV = () => {
    // CSV structure: Columns can be in any order, identified by name
    // Required: podcast_url, nominee_handle
    // Optional: reply_url, voter_handles, timestamp
    // Each row must have at least one voter (from reply_url, voter_handles, or dLogos toggle)
    // Timestamp format: "12:56 PM · Mar 21 2025" or "Mar 21 2025" (NO COMMAS)
    const csvContent = `nominee_handle,podcast_url,reply_url,voter_handles,timestamp
@sama,https://dlogos.xyz/podcasts/example-podcast,"https://x.com/johndoe/status/1234567890,https://x.com/user1/status/2345678901","@user2,@user3",10:51 PM · Nov 16 2025
@naval,https://dlogos.xyz/podcasts/example-podcast,,"@user4,@user5",Nov 16 2025
@elonmusk,https://dlogos.xyz/podcasts/example-podcast,https://x.com/janedoe/status/9876543210,,2:30 PM · Dec 25 2024`;

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "voters-example.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".csv")) {
      toast({
        title: "Invalid File",
        description: "Please select a CSV file",
        variant: "destructive",
      });
      return;
    }

    setCsvFile(file);
    setErrors([]);
    setProcessedData([]);
    setValidRows([]);
    setRowWarning(null);

    const reader = new FileReader();
    reader.onload = (e) => {
      const csvText = e.target?.result as string;
      const rows = parseCSV(csvText);
      // Always process valid rows to get accurate count, even if there are errors
      if (rows.length > 0) {
        const batches = processCSVData(rows);
        setProcessedData(batches);
      } else {
        setProcessedData([]);
      }
    };
    reader.readAsText(file);
  };

  const handleSkipErrors = () => {
    if (validRows.length === 0) {
      toast({
        title: "No Valid Rows",
        description: "Cannot continue — all rows have errors.",
        variant: "destructive",
      });
      return;
    }

    const batches = processCSVData(validRows);
    setProcessedData(batches);
    setErrors([]);
    toast({
      title: "Skipped Invalid Rows",
      description: `Processing ${batches.length} processable nomination${batches.length !== 1 ? "s" : ""} only.`,
    });
  };

  const handleUploadAgain = () => {
    setCsvFile(null);
    setProcessedData([]);
    setErrors([]);
    setValidRows([]);
    setRowWarning(null);
    setQueueProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async () => {
    if (rowWarning) {
      toast({
        title: "Too Many Rows",
        description: "CSV contains more than 200 rows. Please upload a smaller CSV.",
        variant: "destructive",
      });
      return;
    }

    // Wait for token if it's still loading
    if (isTokenLoading) {
      toast({
        title: "Please wait",
        description: "Authentication is being verified. Please try again in a moment.",
        variant: "default",
      });
      return;
    }

    // If no token, try refreshing once before failing
    if (!accessToken) {
      console.log("No access token available, attempting to refresh...");
      await refreshToken?.();
      
      // Check again after refresh
      if (!accessToken) {
        toast({
          title: "Error",
          description: "Authentication required. Please log in and try again.",
          variant: "destructive",
        });
        return;
      }
    }
    
    console.log("Submitting with access token:", accessToken ? "present" : "missing");

    if (processedData.length === 0) {
      toast({
        title: "No Data",
        description: "No valid data to process.",
        variant: "destructive",
      });
      return;
    }

    setIsLoading(true);

    try {
      // Group requests by podcast/nominee to use batch API efficiently
      const batchRequests = processedData.map((batch, batchIndex) => ({
        batchIndex,
        batch,
      })).filter(({ batch }) => batch.votes && batch.votes.length > 0);

      if (batchRequests.length === 0) {
        toast({
          title: "No Votes",
          description: "No votes to process. Please add voters to your CSV or enable 'Vote as dLogos'.",
          variant: "destructive",
        });
        setIsLoading(false);
        return;
      }

      const BATCH_SIZE = 100;
      const INTER_BATCH_DELAY_MS = 2000; // 2 second delay between batches to avoid rate limits
      const allProcessedResults: any[] = [];

      // Initialize progress tracking
      setQueueProgress({
        currentBatch: 0,
        totalBatches: batchRequests.length,
        currentNominee: "",
        completedBatches: 0,
        successCount: 0,
        failureCount: 0,
      });

      // SEQUENTIAL queue: process one batch at a time to avoid rate limits
      for (let i = 0; i < batchRequests.length; i++) {
        const { batchIndex, batch } = batchRequests[i];

        // Update progress before processing
        setQueueProgress((prev) =>
          prev
            ? {
                ...prev,
                currentBatch: i + 1,
                currentNominee: batch.nominee,
              }
            : null
        );

        // Convert votes to API format
        const votes = batch.votes.map((vote) => ({
          nominee: batch.nominee,
          voter: vote.voter,
          ...(vote.tweetUrl && { tweetUrl: vote.tweetUrl }),
          ...(vote.timestamp && { timestamp: vote.timestamp }),
        }));

        // Process this single batch (still splits into chunks of 100 if needed)
        const chunkResults = await processVotesInChunks(
          votes,
          batch.podcastSlug,
          accessToken,
          BATCH_SIZE
        );
        const aggregatedResult = aggregateChunkResults(chunkResults, batch.nominee);

        const result = {
          batchIndex,
          batch,
          ...aggregatedResult,
        };

        allProcessedResults.push(result);

        // Update progress after processing
        const batchSuccess = !result.results.some((r: any) => !r.success);
        setQueueProgress((prev) =>
          prev
            ? {
                ...prev,
                completedBatches: i + 1,
                successCount: prev.successCount + (batchSuccess ? 1 : 0),
                failureCount: prev.failureCount + (batchSuccess ? 0 : 1),
              }
            : null
        );

        // Inter-batch delay to avoid overwhelming the backend (skip after last batch)
        if (i < batchRequests.length - 1) {
          await delay(INTER_BATCH_DELAY_MS);
        }
      }

      const batchResults = formatBatchResults(allProcessedResults);

      setResults(batchResults);

      const successCount = batchResults.filter((r) => r.success).length;
      const failureCount = batchResults.length - successCount;

      toast({
        title:
          failureCount === 0
            ? "Success!"
            : failureCount < batchResults.length
            ? "Partial Success"
            : "Failed",
        description: `Processing completed. ${successCount} succeeded, ${failureCount} failed.`,
        variant: failureCount ? "destructive" : undefined,
      });

      // Show results modal
      setShowResults(true);
    } catch (error) {
      console.error("Error processing CSV:", error);
      toast({
        title: "Error",
        description: "Failed to process CSV file",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
      setQueueProgress(null);
    }
  };

  const handleClose = () => {
    if (!isLoading) {
      setVoteAsDLogos(false);
      setSetDLogosAsNominator(false);
      setQueueProgress(null);
      handleUploadAgain();
      onOpenChange(false);
    }
  };

  const handleResultsClose = () => {
    setShowResults(false);
    handleUploadAgain();
    onOpenChange(false);
  };

  return (
    <>
      <VoterAddResultsModal
        open={showResults}
        onOpenChange={setShowResults}
        results={results}
        onClose={handleResultsClose}
      />
      
      <Dialog open={open && !showResults} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[700px] max-h-[90vh] flex flex-col">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle>Add Voters from CSV</DialogTitle>
          <DialogDescription>
            Upload a CSV file to batch add voters to podcasts with optional voter handles.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col flex-1 gap-y-4 overflow-y-auto">
          {/* Feature Toggles */}
          <div className="space-y-3 pb-5">
            {/* Vote as dLogos Toggle */}
            <div className="p-4 border rounded-md bg-muted/20">
              <div className="flex items-center justify-between mb-2">
                <Label htmlFor="vote-as-dlogos" className="text-sm font-medium cursor-pointer">
                  Vote as dLogos
                </Label>
                <Switch
                  id="vote-as-dlogos"
                  checked={voteAsDLogos}
                  onCheckedChange={setVoteAsDLogos}
                  disabled={isLoading}
                />
              </div>
              {voteAsDLogos && (
                <div className="flex items-center gap-2 mt-3 pl-1">
                  <Checkbox
                    id="set-dlogos-nominator"
                    checked={setDLogosAsNominator}
                    onCheckedChange={(checked) => setSetDLogosAsNominator(checked as boolean)}
                    disabled={isLoading}
                  />
                  <Label htmlFor="set-dlogos-nominator" className="text-xs font-medium cursor-pointer">
                    Set dLogos as nominator for new nominations
                  </Label>
                </div>
              )}
            </div>

          </div>

          {/* File Upload */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Label htmlFor="csv-file" className="inline-flex items-center gap-1 cursor-help text-sm font-medium">
                        CSV File
                        <Info className="h-4 w-4 text-muted-foreground" />
                      </Label>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-sm p-3" side="right">
                      <div className="space-y-2 text-xs">
                        <div>
                          <strong>Required:</strong> podcast_url, nominee_handle
                        </div>
                        <div>
                          <strong>Optional:</strong> reply_url (comma-separated), voter_handles, timestamp, tweet_text
                        </div>
                        <div className="pt-2 border-t">
                          <strong>Column Names:</strong> Columns are matched by name, not position. Use the exact column names below:
                          <ul className="list-disc pl-4 mt-1 text-[10px]">
                            <li>podcast_url</li>
                            <li>nominee_handle</li>
                            <li>reply_url (comma-separated, e.g., url1,url2)</li>
                            <li>voter_handles (comma-separated, e.g., @user1,@user2)</li>
                            <li>timestamp (format: &quot;12:56 PM · Mar 21 2025&quot; or &quot;Mar 21 2025&quot; - NO COMMAS)</li>
                            <li>tweet_text (original tweet body — only used when reply_url has exactly one URL; saved as the supporter&apos;s comment)</li>
                          </ul>
                        </div>
                        <div className="pt-2 border-t">
                          <strong>Example:</strong>
                          <div className="mt-1 font-mono text-[10px] bg-background/50 p-1 rounded break-all">
                            nominee_handle,podcast_url,reply_url,voter_handles,timestamp
                          </div>
                          <div className="mt-1 font-mono text-[10px] bg-background/50 p-1 rounded break-all">
                            @elonmusk,https://dlogos.xyz/podcasts/daily,https://x.com/user/status/123,,12:56 PM · Mar 21 2025
                          </div>
                          <div className="mt-1 text-[10px] text-muted-foreground">
                            (Columns can be in any order. Timestamps: NO COMMAS in dates)
                          </div>
                        </div>
                        <div className="pt-2 border-t text-[10px]">
                          <strong>Note:</strong> Each row must have at least one voter. You can either:
                          <ul className="list-disc pl-4 mt-1">
                            <li>Enable &quot;Vote as dLogos&quot; toggle</li>
                            <li>Include reply_url (comma-separated - authors become voters)</li>
                            <li>Include voter_handles column (comma-separated)</li>
                          </ul>
                          <div className="pt-2 border-t text-[10px]">
                            <strong>Note:</strong> Handles are automatically extracted from tweet URLs and combined with voter_handles. Duplicates are removed.
                          </div>
                        </div>
                      </div>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={downloadExampleCSV}
                className="flex items-center gap-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                Download Example
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                id="csv-file"
                type="file"
                accept=".csv"
                onChange={handleFileUpload}
                disabled={isLoading || isTokenLoading}
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading || isTokenLoading}
                className="flex items-center gap-2"
              >
                <Upload className="h-4 w-4" />
                Choose CSV File
              </Button>
              {csvFile && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <FileText className="h-4 w-4" />
                  {csvFile.name}
                </div>
              )}
            </div>
          </div>

          {/* Row Warning */}
          {rowWarning && (
            <div className="text-sm text-yellow-600 bg-yellow-100 p-2 rounded-md">
              {rowWarning} Please upload a smaller CSV.
            </div>
          )}

          {/* Errors */}
          {errors.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-destructive">
                <AlertCircle className="h-4 w-4" />
                Validation Errors ({errors.length})
              </div>
              <div className="max-h-32 overflow-y-auto bg-destructive/10 border border-destructive/20 rounded-md p-3">
                {errors.map((error, index) => (
                  <div key={index} className="text-xs text-destructive">
                    {error}
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={handleSkipErrors}
                  disabled={processedData.length === 0}
                >
                  Skip Invalid Rows ({processedData.length} processable)
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleUploadAgain}
                >
                  Upload Again
                </Button>
              </div>
            </div>
          )}

          {/* Nominations to Add */}
          {!rowWarning && processedData.length > 0 && !queueProgress && (
            <div className="space-y-2">
              <div className="text-sm font-medium">
                Nominations to Add ({processedData.length})
              </div>
              <div className="max-h-40 overflow-y-auto border rounded-md p-3 bg-muted/20">
                {processedData.map((batch, index) => (
                  <div key={index} className="text-xs mb-2 last:mb-0">
                    <div className="font-medium">{batch.podcastSlug}</div>
                    <div className="text-muted-foreground">
                      Nominee: {batch.nominee}
                      {batch.votes && ` • ${batch.votes.length} vote(s)`}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Live Queue Progress */}
          {queueProgress && (
            <div className="space-y-3 p-4 border rounded-md bg-blue-50 dark:bg-blue-950/30">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">Processing Queue</span>
                <span className="text-muted-foreground">
                  {queueProgress.completedBatches} / {queueProgress.totalBatches} batches
                </span>
              </div>

              {/* Progress bar */}
              <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                <div
                  className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                  style={{
                    width: `${(queueProgress.completedBatches / queueProgress.totalBatches) * 100}%`,
                  }}
                />
              </div>

              {/* Current batch info */}
              <div className="text-xs text-muted-foreground">
                {queueProgress.currentBatch <= queueProgress.totalBatches ? (
                  <span>
                    Processing batch {queueProgress.currentBatch}: nominee{" "}
                    <strong>{queueProgress.currentNominee}</strong>
                  </span>
                ) : (
                  <span>Finalizing...</span>
                )}
              </div>

              {/* Running tally */}
              <div className="flex gap-4 text-xs">
                <span className="text-green-600 dark:text-green-400">
                  {queueProgress.successCount} succeeded
                </span>
                {queueProgress.failureCount > 0 && (
                  <span className="text-red-600 dark:text-red-400">
                    {queueProgress.failureCount} failed
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="flex-shrink-0 border-t pt-4">
          <div className="flex gap-2 w-full justify-between">
            <div>
              {results.length > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setShowResults(true)}
                >
                  View Results
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={isLoading}
              >
                Cancel
              </Button>
              <Button
                onClick={handleSubmit}
                disabled={
                  isLoading ||
                  processedData.length === 0 ||
                  isTokenLoading ||
                  !accessToken ||
                  !!rowWarning
                }
              >
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {isLoading
                  ? queueProgress
                    ? `Processing ${queueProgress.completedBatches}/${queueProgress.totalBatches}...`
                    : "Processing..."
                  : `Process ${processedData.length} Batches`}
              </Button>
            </div>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}