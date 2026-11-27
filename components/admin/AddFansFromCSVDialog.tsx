"use client";

import {
  ChangeEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { z } from "zod";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/use-toast";
import {
  Loader2,
  Upload,
  FileText,
  AlertCircle,
  CheckCircle2,
  Info,
  AlertTriangle,
  XCircle,
  Users,
  ExternalLink,
  Download,
  ChevronDown,
} from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useAccessToken } from "@/hooks/useAccessToken";
import { generateProfileUrl } from "@/utils/utils";

const translateResultError = (error: string): string => {
  if (error.includes("profiles_x_handle_unique") || (error.includes("duplicate key") && error.includes("x_handle"))) {
    return "This X handle is already registered to another user";
  }
  if (error.includes("profiles_email_unique") || (error.includes("duplicate key") && error.includes("email"))) {
    return "This email address is already registered";
  }
  if (error.includes("duplicate key")) {
    return "This record already exists in the system";
  }

  if (error.includes("Fan X handle not found")) {
    return "X handle not found. Please add this user to reserved profiles first";
  }
  if (error.includes("Speaker handles missing in reserved profiles")) {
    return error.replace("Speaker handles missing in reserved profiles: ", "Speaker handles not found: ");
  }

  if (error.includes("violates unique constraint")) {
    return "This information conflicts with an existing record";
  }
  if (error.includes("violates foreign key constraint")) {
    return "Referenced data does not exist";
  }
  if (error.includes("Failed to")) {
    return error.replace("Failed to ", "Unable to ");
  }

  return error;
};

const renderWarnings = (warnings?: string[]) => {
  if (!warnings || warnings.length === 0) return null;

  return (
    <div className="rounded-md border border-amber-200/80 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-950/30 p-3">
      <div className="flex items-start gap-2">
        <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
        <div className="flex-1 space-y-1.5">
          <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
            Warnings
          </p>
          <ul className="space-y-1.5">
            {warnings.map((warning, idx) => (
              <li key={idx} className="text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                {warning}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};

const renderErrors = (errors?: string[]) => {
  if (!errors || errors.length === 0) return null;

  const formattedErrors = errors.map((error) => translateResultError(error));
  const hasMultipleErrors = formattedErrors.length > 1;

  return (
    <div className="space-y-3">
      <details className="group text-destructive" open={false}>
        <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-foreground">
          <XCircle className="h-4 w-4 text-destructive" />
          Issues ({formattedErrors.length})
          <ChevronDown className="ml-auto h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-2 text-xs leading-relaxed pl-5">
          {hasMultipleErrors ? (
            <ul className="list-disc space-y-1 text-foreground">
              {formattedErrors.map((error, idx) => (
                <li key={idx}>{error}</li>
              ))}
            </ul>
          ) : (
            <p className="text-foreground">{formattedErrors[0]}</p>
          )}
        </div>
      </details>
    </div>
  );
};

interface ResultCardRendererProps {
  result: FanImportRowResult;
  sourceRows: FanCSVRow[];
  appOrigin: string;
  openPathInNewTab: (path?: string | null) => void;
}

const renderResultCard = ({
  result,
  sourceRows,
  appOrigin,
  openPathInNewTab,
}: ResultCardRendererProps) => {
  const StatusIcon = result.success ? CheckCircle2 : XCircle;
  const badgeColor = result.success
    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200"
    : "bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200";

  const hasErrors = result.errors && result.errors.length > 0;
  const hasWarnings = result.warnings && result.warnings.length > 0;

  const sourceRow = sourceRows[result.index - 1];
  const userHandle = sourceRow?.x_handle;

  const normalizedCsvHandle = userHandle?.replace(/^@+/, "") || null;

  const profilePathFromResult =
    result.profilePath ??
    (result.profileXHandle
      ? generateProfileUrl({ x_handle: result.profileXHandle })
      : generateProfileUrl({ username: result.profileUsername ?? undefined }));

  const fallbackProfilePath =
    !profilePathFromResult && normalizedCsvHandle
      ? generateProfileUrl({ x_handle: `@${normalizedCsvHandle}` })
      : null;

  const profilePath = profilePathFromResult || fallbackProfilePath;

  const handleFromResult = result.profileXHandle
    ? result.profileXHandle.startsWith("@")
      ? result.profileXHandle
      : `@${result.profileXHandle}`
    : null;

  const fallbackHandleDisplay = normalizedCsvHandle
    ? `@${normalizedCsvHandle}`
    : null;

  const profileDisplayLabel =
    handleFromResult ||
    result.profileUsername?.trim() ||
    fallbackHandleDisplay;
  const profileDisplayUrl = profilePath
    ? appOrigin
      ? `${appOrigin}${profilePath}`
      : profilePath
    : null;

  const speakerHandles = result.favoriteSpeakers?.added || [];
  const podcastSlugs = result.favoritePodcasts?.added || [];

  return (
    <div
      key={`${result.index}-${result.email}`}
      className={`rounded-lg border ${
        hasErrors
          ? "border-red-200 dark:border-red-900/50 bg-red-50/30 dark:bg-red-950/20"
          : hasWarnings
            ? "border-amber-200 dark:border-amber-900/50 bg-amber-50/30 dark:bg-amber-950/20"
            : "border-border bg-card"
      }`}
    >
      <div className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <StatusIcon
              className={`h-5 w-5 flex-shrink-0 mt-0.5 ${
                result.success
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400"
              }`}
            />
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">
                {result.email}
              </p>
              {result.message && (
                <p className="text-xs text-muted-foreground truncate">
                  {result.message}
                </p>
              )}
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${badgeColor} flex-shrink-0`}
          >
            {result.success ? "Success" : "Failed"}
          </span>
        </div>

        {hasErrors && (
          <div className="pt-2 border-t border-red-200/50 dark:border-red-900/30">
            {renderErrors(result.errors)}
          </div>
        )}

        {hasWarnings && (
          <div className={`pt-2 ${hasErrors ? "" : "border-t border-amber-200/50 dark:border-amber-900/30"}`}>
            {renderWarnings(result.warnings)}
          </div>
        )}

        {result.success && (profilePath || speakerHandles.length > 0 || podcastSlugs.length > 0) && (
          <div className="space-y-2.5 pt-2 border-t border-border/50">
            {profilePath && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground min-w-[90px]">
                  Profile:
                </span>
                <button
                  type="button"
                  onClick={() => openPathInNewTab(profilePath)}
                  className="text-xs text-primary hover:underline flex items-center gap-1.5 transition-colors"
                >
                  {profileDisplayLabel ?? profileDisplayUrl ?? profilePath}
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>
            )}

            {speakerHandles.length > 0 && (
              <div className="flex items-start gap-2">
                <span className="text-xs font-medium text-muted-foreground min-w-[90px] pt-0.5">
                  Speakers:
                </span>
                <div className="flex flex-wrap gap-2 flex-1">
                  {speakerHandles.map((handle, idx) => {
                    const cleanHandle = handle.replace(/^@/, "");
                    const displayHandle = handle.startsWith("@") ? handle : `@${handle}`;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => openPathInNewTab(`/${cleanHandle}`)}
                        className="text-xs text-primary hover:underline flex items-center gap-1.5 transition-colors"
                      >
                        {displayHandle}
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {podcastSlugs.length > 0 && (
              <div className="flex items-start gap-2">
                <span className="text-xs font-medium text-muted-foreground min-w-[90px] pt-0.5">
                  Podcasts:
                </span>
                <div className="flex flex-wrap gap-2 flex-1">
                  {podcastSlugs.map((slug, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => openPathInNewTab(`/podcasts/${slug}`)}
                      className="text-xs text-primary hover:underline flex items-center gap-1.5 transition-colors"
                    >
                      {slug}
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const normalizeHandle = (val?: string | null) =>
  val ? val.replace(/^@/, "").toLowerCase().trim() : undefined;

const REQUIRED_COLUMNS = ["email", "first_name"] as const;
const SUPPORTED_COLUMNS = [
  "email",
  "first_name",
  "last_name",
  "x_handle",
  "favorite_speakers",
  "favorite_podcasts",
] as const;

const FanCSVRowSchema = z.object({
  email: z.string().email("Must be a valid email address"),
  first_name: z.string().min(1, "First name is required"),
  last_name: z.string().optional(),
  x_handle: z
    .string()
    .optional()
    .transform(normalizeHandle),
  favorite_speakers: z
    .string()
    .optional()
    .transform((val) =>
      val
        ? val
            .split(",")
            .map((part) => normalizeHandle(part))
            .filter(Boolean)
            .join(",")
        : undefined,
    ),
  favorite_podcasts: z.string().optional(),
});

const formatHandleForApi = (handle?: string) => {
  if (!handle) return undefined;
  const clean = handle.replace(/^@/, "").trim();
  if (!clean) return undefined;
  return `@${clean.toLowerCase()}`;
};

const splitCommaSeparated = (value?: string) =>
  value
    ? value
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
    : [];

const parseSpeakersForApi = (value?: string) =>
  splitCommaSeparated(value)
    .map((handle) => formatHandleForApi(handle))
    .filter((handle): handle is string => Boolean(handle));

/**
 * Extracts podcast slugs from URLs or uses the value directly as a slug.
 * Only treats URLs as podcast URLs if they contain /podcasts/ followed by a slug.
 * Non-URL values are treated as slugs directly.
 * 
 * Examples:
 * - "https://dlogos.xyz/podcasts/shawn-ryan-show-7940235c" -> "shawn-ryan-show-7940235c"
 * - "shawn-ryan-show-7940235c" -> "shawn-ryan-show-7940235c"
 * - "https://dlogos.xyz/speakers/naval" -> "" (not a podcast URL, skipped)
 */
const extractPodcastSlug = (value: string): string => {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;

  // Check if it's actually a URL (starts with http:// or https://)
  const isUrl = /^https?:\/\//i.test(trimmed);
  
  if (isUrl) {
    // Check if it's a URL containing /podcasts/
    const podcastUrlPattern = /\/podcasts\/([^\/\s?#]+)/i;
    const match = trimmed.match(podcastUrlPattern);
    
    if (match && match[1]) {
      // Extract slug from podcast URL
      return match[1];
    }
    
    // It's a URL but not a podcast URL, skip it (return empty string)
    return "";
  }
  
  // Not a URL, treat as slug directly
  return trimmed;
};

const parsePodcastsForApi = (value?: string) => 
  splitCommaSeparated(value).map(extractPodcastSlug);

interface FanCSVRow {
  email: string;
  first_name: string;
  last_name?: string;
  x_handle?: string;
  favorite_speakers?: string;
  favorite_podcasts?: string;
}

interface AddFansFromCSVDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface FavoriteSummary {
  requested: string[];
  added: string[];
  alreadyExists: string[];
  missing: string[];
  invalid?: string[];
  needsReservedProfile?: string[];
}

interface FanImportRowResult {
  index: number;
  email: string;
  success: boolean;
  status: "created" | "updated" | "failed";
  message: string;
  profileId?: string;
  profileUsername?: string | null;
  profileXHandle?: string | null;
  profilePath?: string | null;
  favoritePodcasts?: FavoriteSummary;
  favoriteSpeakers?: FavoriteSummary;
  warnings?: string[];
  errors?: string[];
}

interface FanImportSummary {
  total: number;
  success: number;
  failed: number;
  profiles_created: number;
}

interface FanImportResultsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  results: FanImportRowResult[];
  summary: FanImportSummary | null;
  sourceRows: FanCSVRow[];
  onClose: () => void;
}

const formatHandleForExport = (handle?: string) => {
  if (!handle) return "";
  const clean = handle.replace(/^@/, "").trim();
  if (!clean) return "";
  return `@${clean}`;
};

const formatSpeakersForExport = (value?: string) => {
  if (!value) return "";
  return value
    .split(",")
    .map((handle) => handle.trim())
    .filter(Boolean)
    .map((handle) => formatHandleForExport(handle))
    .join(",");
};

const formatIssuesForExport = (result: FanImportRowResult) => {
  if (result.errors?.length) {
    return result.errors.map((error) => translateResultError(error)).join(" | ");
  }
  if (result.warnings?.length) {
    return result.warnings.join(" | ");
  }
  return "";
};

type CsvColumnId =
  | "email"
  | "first_name"
  | "last_name"
  | "x_handle"
  | "favorite_speakers"
  | "favorite_podcasts"
  | "status"
  | "issue";

interface CsvColumnDefinition {
  id: CsvColumnId;
  label: string;
  getValue: (sourceRow: FanCSVRow | undefined, result: FanImportRowResult) => string;
}

const CSV_COLUMN_DEFINITIONS: CsvColumnDefinition[] = [
  {
    id: "email",
    label: "email",
    getValue: (sourceRow, result) => sourceRow?.email ?? result.email ?? "",
  },
  {
    id: "first_name",
    label: "first_name",
    getValue: (sourceRow) => sourceRow?.first_name ?? "",
  },
  {
    id: "last_name",
    label: "last_name",
    getValue: (sourceRow) => sourceRow?.last_name ?? "",
  },
  {
    id: "x_handle",
    label: "x_handle",
    getValue: (sourceRow) => formatHandleForExport(sourceRow?.x_handle),
  },
  {
    id: "favorite_speakers",
    label: "favorite_speakers",
    getValue: (sourceRow) => formatSpeakersForExport(sourceRow?.favorite_speakers),
  },
  {
    id: "favorite_podcasts",
    label: "favorite_podcasts",
    getValue: (sourceRow) => sourceRow?.favorite_podcasts ?? "",
  },
  {
    id: "status",
    label: "status",
    getValue: (_, result) => (result.success ? "success" : "failure"),
  },
  {
    id: "issue",
    label: "issue",
    getValue: (_, result) => formatIssuesForExport(result),
  },
];

const getDefaultCsvColumnSet = () =>
  new Set<CsvColumnId>(CSV_COLUMN_DEFINITIONS.map((column) => column.id));

const VALIDATION_FIELD_LABELS: Record<string, string> = {
  email: "Email",
  first_name: "First name",
  last_name: "Last name",
  x_handle: "X handle",
  favorite_speakers: "Favorite speakers",
  favorite_podcasts: "Favorite podcasts",
};

const formatValidationPath = (path: string): string => {
  if (!path) return "";
  const parts = path.split(".").filter(Boolean);
  if (parts[0] !== "fans" || parts.length < 2) {
    return path;
  }

  const rowIndex = Number(parts[1]);
  const rowLabel = Number.isFinite(rowIndex)
    ? `Row ${rowIndex + 1}`
    : `Row ${parts[1]}`;

  const remaining = parts.slice(2);
  if (remaining.length === 0) {
    return rowLabel;
  }

  const formattedSegments = remaining.map((segment, idx) => {
    if (!Number.isNaN(Number(segment))) {
      return `entry ${Number(segment) + 1}`;
    }
    return VALIDATION_FIELD_LABELS[segment] || segment.replace(/_/g, " ");
  });

  return `${rowLabel} — ${formattedSegments.join(" → ")}`;
};

const formatValidationToastDescription = (
  message?: string | null,
): string | ReactNode => {
  if (!message) return "";

  const parts = message
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length <= 1) {
    return message;
  }

  const formattedItems = parts.map((part) => {
    const [rawPath, ...rest] = part.split(":");
    if (!rest.length) {
      return { label: null as string | null, text: part };
    }
    const text = rest.join(":").trim();
    const label = formatValidationPath(rawPath.trim());
    return { label, text };
  });

  return (
    <ul className="list-disc pl-5 space-y-1 text-left text-sm leading-relaxed">
      {formattedItems.map((item, idx) => (
        <li key={`validation-error-${idx}`}>
          {item.label ? (
            <>
              <span className="font-medium">{item.label}:</span> {item.text}
            </>
          ) : (
            item.text
          )}
        </li>
      ))}
    </ul>
  );
};

// Helper to parse CSV with proper quote handling
const parseCSVLine = (line: string): string[] => {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === "\"") {
      if (inQuotes && nextChar === "\"") {
        // Escaped quote
        current += "\"";
        i++; // Skip next quote
      } else {
        // Toggle quote state
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      // Field separator
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }

  // Add last field
  result.push(current.trim());
  return result;
};

// Helper functions to count items
const countItems = (value?: string): number => {
  if (!value) return 0;
  return value.split(",").filter((item) => item.trim()).length;
};

export function AddFansFromCSVDialog({
  open,
  onOpenChange,
}: AddFansFromCSVDialogProps) {
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [parsedUsers, setParsedUsers] = useState<FanCSVRow[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [validRows, setValidRows] = useState<FanCSVRow[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [results, setResults] = useState<FanImportRowResult[]>([]);
  const [summary, setSummary] = useState<FanImportSummary | null>(null);
  const [showResults, setShowResults] = useState(false);
  const [submittedRowsSnapshot, setSubmittedRowsSnapshot] = useState<FanCSVRow[]>([]);
  const { accessToken, isLoading: isTokenLoading } = useAccessToken();

  const parseCSV = (csvText: string): FanCSVRow[] => {
    const lines = csvText.split("\n").filter((line) => line.trim());
    const rows: FanCSVRow[] = [];
    const parsedErrors: string[] = [];

    if (lines.length === 0) {
      parsedErrors.push("CSV file is empty");
      setErrors(parsedErrors);
      return rows;
    }

    const headerRow = parseCSVLine(lines[0]);
    const headerMap: Record<string, number> = {};
    headerRow.forEach((col, idx) => {
      const normalized = col.toLowerCase().replace(/\s+/g, "_");
      headerMap[normalized] = idx;
    });

    if (headerRow.length === 0) {
      parsedErrors.push(
        "CSV must include a header row with columns: email, first_name, last_name, x_handle, favorite_speakers, favorite_podcasts",
      );
      setErrors(parsedErrors);
      return rows;
    }

    const invalidColumns = headerRow
      .map((col) => col.toLowerCase().replace(/\s+/g, "_"))
      .filter(
        (col) => col && !SUPPORTED_COLUMNS.includes(col as (typeof SUPPORTED_COLUMNS)[number]),
      );

    if (invalidColumns.length > 0) {
      parsedErrors.push(
        `Unsupported column(s): ${invalidColumns.join(
          ", ",
        )}. Expected column names: email, first_name, last_name, x_handle, favorite_speakers, favorite_podcasts`,
      );
    }

    const missingRequired = REQUIRED_COLUMNS.filter(
      (col) => headerMap[col] === undefined,
    );
    if (missingRequired.length > 0) {
      parsedErrors.push(
        `Missing required column(s): ${missingRequired.join(
          ", ",
        )}. CSV must include header row with: email, first_name, last_name, x_handle, favorite_speakers, favorite_podcasts`,
      );
    }

    if (parsedErrors.length > 0) {
      setErrors(parsedErrors);
      return rows;
    }

    const startIndex = 1;

    for (let i = startIndex; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      try {
        const fields = parseCSVLine(line);

        const getField = (columnName: string): string => {
          const idx = headerMap[columnName];
          if (idx === undefined || idx >= fields.length) {
            return "";
          }
          const value = fields[idx]?.replace(/^"|"$/g, "");
          return value ?? "";
        };

        const email = getField("email");
        const firstName = getField("first_name");
        const lastName = getField("last_name");
        const xHandle = getField("x_handle");
        const favoriteSpeakers = getField("favorite_speakers");
        const favoritePodcasts = getField("favorite_podcasts");
        const validation = FanCSVRowSchema.safeParse({
          email,
          first_name: firstName,
          last_name: lastName || undefined,
          x_handle: xHandle || undefined,
          favorite_speakers: favoriteSpeakers || undefined,
          favorite_podcasts: favoritePodcasts || undefined,
        });

        if (!validation.success) {
          validation.error.issues.forEach((issue) => {
            parsedErrors.push(
              `Row ${i + 1} (${email || "no email"}): ${issue.message}`
            );
          });
          continue;
        }

        rows.push(validation.data);
      } catch (error) {
        parsedErrors.push(
          `Row ${i + 1}: Failed to parse - ${error instanceof Error ? error.message : "Unknown error"}`
        );
      }
    }

    setErrors(parsedErrors);
    setValidRows(rows);
    return rows;
  };

  const handleFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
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
    setParsedUsers([]);
    setResults([]);
    setSummary(null);
    setShowResults(false);
    setSubmittedRowsSnapshot([]);

    try {
      const text = await file.text();
      const rows = parseCSV(text);
      setParsedUsers(rows);
    } catch (error) {
      console.error("Failed to parse CSV:", error);
      toast({
        title: "Error",
        description: "Unable to read the CSV file. Please try again.",
        variant: "destructive",
      });
    } finally {
      event.target.value = "";
    }
  };

  const handleSubmit = async () => {
    if (parsedUsers.length === 0) {
      toast({
        title: "No data",
        description: "Please upload a valid CSV file with fan data.",
        variant: "destructive",
      });
      return;
    }

    if (errors.length > 0 && validRows.length === 0) {
      toast({
        title: "Validation failed",
        description: "All rows have errors. Please fix the CSV and try again.",
        variant: "destructive",
      });
      return;
    }

    if (!accessToken) {
      toast({
        title: "Authentication required",
        description: "Please log in again and retry the upload.",
        variant: "destructive",
      });
      return;
    }

    const rowsToSubmit = validRows.length > 0 ? validRows : parsedUsers;
    setSubmittedRowsSnapshot(rowsToSubmit.map((row) => ({ ...row })));
    const payloadFans = rowsToSubmit.map((row) => ({
      email: row.email,
      first_name: row.first_name,
      last_name: row.last_name,
      x_handle: formatHandleForApi(row.x_handle),
      favorite_speakers: parseSpeakersForApi(row.favorite_speakers),
      favorite_podcasts: parsePodcastsForApi(row.favorite_podcasts),
    }));

    setIsLoading(true);

    try {
      const response = await fetch("/api/v2/profiles/add-fans", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          fans: payloadFans,
        }),
      });

      const result = await response.json().catch(() => null);

      if (!response.ok || !result?.success) {
        const errorMessage = result?.error || "Failed to add fans";
        toast({
          title: response.status === 400 ? "Validation failed" : "Submission failed",
          description: formatValidationToastDescription(errorMessage),
          variant: "destructive",
        });
        return;
      }

      setResults(result.data?.results || []);
      setSummary(result.data?.summary || null);
      setShowResults(false);

      toast({
        title: "Add complete",
        description:
          result.message ||
          "Click \"View results\" to review each processed fan or download failures.",
      });
    } catch (error) {
      console.error("Failed to add fans:", error);
      toast({
        title: "Submission failed",
        description:
          error instanceof Error
            ? error.message
            : "Failed to add fans. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleClose = () => {
    if (isLoading) return;
    setCsvFile(null);
    setParsedUsers([]);
    setErrors([]);
    setValidRows([]);
    setResults([]);
    setSummary(null);
    setShowResults(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    onOpenChange(false);
  };

  const handleResultsClose = () => {
    setShowResults(false);
  };

  return (
    <>
      <FanImportResultsModal
        open={showResults}
        onOpenChange={setShowResults}
        results={results}
        summary={summary}
        sourceRows={submittedRowsSnapshot}
        onClose={handleResultsClose}
      />

      <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent
        className="sm:max-w-[600px] max-h-[90vh] flex flex-col"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="flex-shrink-0">
          <DialogTitle>Add Fans by Email</DialogTitle>
          <DialogDescription>
            Sign up fans with emails and set up their favorite podcasts, and speakers.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col flex-1 gap-y-4 overflow-y-auto">
          {/* File Upload */}
          <div className="space-y-2">
            <TooltipProvider>
              <Tooltip>
                <div className="space-y-1.5">
                  <TooltipTrigger asChild>
                    <Label
                      htmlFor="csv-file"
                      className="inline-flex items-center gap-1 cursor-help select-none text-sm font-medium text-foreground/90"
                    >
                      CSV File
                      <Info className="h-4 w-4 text-muted-foreground cursor-help" />
                    </Label>
                  </TooltipTrigger>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-semibold">Required:</span> email, first_name &middot;{" "}
                    <span className="font-semibold">Optional:</span> last_name, x_handle, favorite_speakers,
                    favorite_podcasts
                  </p>
                </div>
                <TooltipContent className="max-w-xs p-3" side="right">
                  <div className="space-y-2 text-xs">
                    <div>
                      <strong className="font-semibold">Required:</strong> email, first_name
                    </div>
                    <div>
                      <strong className="font-semibold">Optional:</strong> last_name, x_handle, favorite_speakers,
                      favorite_podcasts
                    </div>
                    <div className="pt-2 border-t border-border/50">
                      <strong className="font-semibold">Example:</strong>
                      <div className="mt-1 font-mono text-[10px] bg-background/50 p-1 rounded">
                        email,first_name,last_name,x_handle,<br />
                        favorite_speakers,favorite_podcasts
                      </div>
                    </div>
                    <div className="pt-2 border-t border-border/50 text-[10px]">
                      <strong>Note:</strong> Multiple values in quotes: &quot;value1,value2&quot;
                    </div>
                  </div>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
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

          {/* Errors */}
          {errors.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-destructive">
                <AlertCircle className="h-4 w-4" />
                Issues found ({errors.length})
              </div>
              
              {/* CSV Format Reference on Error */}
              <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/50 rounded-md p-3 space-y-2">
                <div className="flex items-start gap-2">
                  <Info className="h-4 w-4 text-blue-600 dark:text-blue-400 mt-0.5 flex-shrink-0" />
                  <div className="flex-1 space-y-1">
                    <div className="text-xs font-semibold text-blue-900 dark:text-blue-100">
                      Expected CSV Format:
                    </div>
                    <div className="text-[11px] text-blue-800 dark:text-blue-200 font-mono bg-white dark:bg-slate-900/50 p-2 rounded border border-blue-200 dark:border-blue-800">
                      <div className="mb-1 font-semibold">Header row:</div>
                      <div>email,first_name,last_name,x_handle,</div>
                      <div>favorite_speakers,favorite_podcasts</div>
                      <div className="mt-2 mb-1 font-semibold">Example row:</div>
                      <div>alice@example.com,Alice,Johnson,@alicej,</div>
                      <div>&quot;@naval,@sarahai&quot;,&quot;futuretech,founderslife&quot;</div>
                    </div>
                    <div className="text-[11px] text-blue-700 dark:text-blue-300 pt-1">
                      <strong>Required:</strong> email, first_name | <strong>Optional:</strong> All others
                    </div>
                  </div>
                </div>
              </div>

              <div className="max-h-32 overflow-y-auto bg-destructive/10 border border-destructive/20 rounded-md p-3">
                {errors.slice(0, 10).map((error, index) => (
                  <div key={index} className="text-xs text-destructive mb-1 last:mb-0">
                    {error}
                  </div>
                ))}
                {errors.length > 10 && (
                  <div className="text-xs text-destructive mt-2">
                    ... and {errors.length - 10} more errors
                  </div>
                )}
              </div>
              {validRows.length > 0 && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 text-green-600" />
                  {validRows.length} valid row(s) will be processed
                </div>
              )}
            </div>
          )}

          {/* Success Summary */}
              {parsedUsers.length > 0 && errors.length === 0 && (
            <div className="flex items-center gap-2 text-sm text-green-600 bg-green-50 dark:bg-green-950/20 border border-green-200 dark:border-green-900/50 rounded-md p-3">
              <CheckCircle2 className="h-4 w-4" />
              Successfully parsed {parsedUsers.length} fan{parsedUsers.length !== 1 ? "s" : ""}
            </div>
          )}

          {/* Preview Table */}
          {parsedUsers.length > 0 && (
            <div className="space-y-2">
              <div className="text-sm font-medium">
                Preview ({parsedUsers.length} fan{parsedUsers.length !== 1 ? "s" : ""})
              </div>
              <div className="max-h-60 overflow-y-auto border rounded-md">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[200px]">Email</TableHead>
                      <TableHead className="w-[150px]">Name</TableHead>
                      <TableHead className="w-[100px]">X Handle</TableHead>
                      <TableHead className="w-[200px] text-center">Stats</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {parsedUsers.map((user, index) => {
                      const favSpeakersCount = countItems(user.favorite_speakers);
                      const favPodcastsCount = countItems(user.favorite_podcasts);
                      
                      return (
                        <TableRow key={index}>
                          <TableCell className="font-medium text-xs">
                            {user.email}
                          </TableCell>
                          <TableCell className="text-xs">
                            {user.first_name} {user.last_name || ""}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {user.x_handle ? `@${user.x_handle}` : "-"}
                          </TableCell>
                          <TableCell className="text-xs text-center text-muted-foreground">
                            {(() => {
                              const stats: string[] = [];
                              if (favSpeakersCount > 0) {
                                stats.push(`${favSpeakersCount} fav speaker${favSpeakersCount !== 1 ? "s" : ""}`);
                              }
                              if (favPodcastsCount > 0) {
                                stats.push(`${favPodcastsCount} fav pod${favPodcastsCount !== 1 ? "s" : ""}`);
                              }
                              return stats.length > 0 ? stats.join(", ") : (
                                <span className="text-muted-foreground/50">-</span>
                              );
                            })()}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="flex-shrink-0 border-t pt-4">
          <div className="flex gap-2 w-full justify-end">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowResults(true)}
              disabled={results.length === 0}
            >
              View results
            </Button>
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
                isTokenLoading ||
                parsedUsers.length === 0
              }
            >
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isLoading
                ? "Processing"
                : parsedUsers.length === 0
                  ? "Add Fans"
                  : `Add ${parsedUsers.length} Fan${parsedUsers.length !== 1 ? "s" : ""}`}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
      </Dialog>
    </>
  );
}

function FanImportResultsModal({
  open,
  onOpenChange,
  results,
  summary,
  sourceRows,
  onClose,
}: FanImportResultsModalProps) {
  const successResults = results.filter((result) => result.success);
  const failureResults = results.filter((result) => !result.success);
  const router = useRouter();
  const appOrigin = typeof window !== "undefined" ? window.location.origin : "";
  const [activeTab, setActiveTab] = useState<"all" | "success" | "failure">("all");
  const [selectedColumns, setSelectedColumns] = useState<Set<CsvColumnId>>(
    getDefaultCsvColumnSet,
  );
  const [rowFilters, setRowFilters] = useState({
    success: true,
    failure: true,
  });

  useEffect(() => {
    if (!open) {
      setActiveTab("all");
      setSelectedColumns(getDefaultCsvColumnSet());
      setRowFilters({ success: true, failure: true });
    }
  }, [open]);

  const selectedColumnDefinitions = useMemo(
    () => CSV_COLUMN_DEFINITIONS.filter((column) => selectedColumns.has(column.id)),
    [selectedColumns],
  );

  const filteredResults = useMemo(() => {
    if (activeTab === "success") {
      return results.filter((result) => result.success);
    }
    if (activeTab === "failure") {
      return results.filter((result) => !result.success);
    }
    return results.filter(
      (result) =>
        (result.success && rowFilters.success) ||
        (!result.success && rowFilters.failure),
    );
  }, [activeTab, results, rowFilters.failure, rowFilters.success]);

  const canDownload = filteredResults.length > 0 && selectedColumnDefinitions.length > 0;

  const toggleColumnSelection = (columnId: CsvColumnId, checked: boolean) => {
    setSelectedColumns((prev) => {
      const next = new Set(prev);
      if (checked) {
        next.add(columnId);
      } else {
        next.delete(columnId);
      }
      return next;
    });
  };

  const resetColumns = () => {
    setSelectedColumns(getDefaultCsvColumnSet());
  };

const escapeCsvValue = (value: string) => `"${value.replace(/"/g, "\"\"")}"`;

  const handleDownloadCsv = () => {
    if (!canDownload) {
      toast({
        title: "Nothing to export",
        description: "Select at least one column and ensure there are rows to export.",
        variant: "destructive",
      });
      return;
    }

    const header = selectedColumnDefinitions.map((column) => column.label).join(",");
    const rows = filteredResults
      .map((result) => {
        const sourceRow = sourceRows[result.index - 1];
        const values = selectedColumnDefinitions.map((column) =>
          escapeCsvValue(column.getValue(sourceRow, result) ?? ""),
        );
        return values.join(",");
      })
      .filter((line) => Boolean(line));

    if (rows.length === 0) {
      toast({
        title: "No rows available",
        description: "Adjust your filters or column selection and try again.",
        variant: "destructive",
      });
      return;
    }

    const tabSuffix =
      activeTab === "all"
        ? rowFilters.success && rowFilters.failure
          ? "all"
          : rowFilters.success
            ? "success"
            : "failure"
        : activeTab;

    const csvContent = [header, ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `fans-${tabSuffix}-${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const openPathInNewTab = useCallback(
    (path?: string | null) => {
      if (!path) return;
      const isAbsolute = /^https?:\/\//.test(path);
      if (!isAbsolute) {
        router.prefetch?.(path);
      }
      const absoluteUrl = isAbsolute ? path : `${appOrigin}${path}`;
      if (absoluteUrl) {
        window.open(absoluteUrl, "_blank", "noopener,noreferrer");
      }
    },
    [appOrigin, router],
  );

  const renderResultCardWithContext = useCallback(
    (result: FanImportRowResult) =>
      renderResultCard({
        result,
        sourceRows,
        appOrigin,
        openPathInNewTab,
      }),
    [sourceRows, appOrigin, openPathInNewTab],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-[640px] max-h-[90vh] flex flex-col"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader className="flex-shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" />
            Add Fans Results
          </DialogTitle>
          <DialogDescription>
            {summary
              ? `${summary.success} succeeded, ${summary.failed} failed`
              : "Summary of processed fans"}
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(value) =>
            setActiveTab(value as "all" | "success" | "failure")
          }
          className="flex-1 flex flex-col overflow-hidden mt-4"
        >
          <div className="flex flex-wrap gap-3 items-center justify-between flex-shrink-0">
            <TabsList className="grid grid-cols-3 bg-muted flex-shrink-0 w-full sm:w-auto">
              <TabsTrigger
                value="all"
                className="data-[state=active]:bg-background data-[state=active]:shadow-sm"
              >
                All ({results.length})
              </TabsTrigger>
              <TabsTrigger
                value="success"
                className="data-[state=active]:bg-background data-[state=active]:shadow-sm"
              >
                Success ({successResults.length})
              </TabsTrigger>
              <TabsTrigger
                value="failure"
                className="data-[state=active]:bg-background data-[state=active]:shadow-sm"
              >
                Failed ({failureResults.length})
              </TabsTrigger>
            </TabsList>

            <div className="flex items-center gap-2 flex-wrap">
              {activeTab === "all" && (
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <label className="flex items-center gap-2">
                    <Checkbox
                      id="include-success"
                      className="h-3.5 w-3.5"
                      checked={rowFilters.success}
                      onCheckedChange={(checked) =>
                        setRowFilters((prev) => ({
                          ...prev,
                          success: checked === true,
                        }))
                      }
                    />
                    Success rows
                  </label>
                  <label className="flex items-center gap-2">
                    <Checkbox
                      id="include-failure"
                      className="h-3.5 w-3.5"
                      checked={rowFilters.failure}
                      onCheckedChange={(checked) =>
                        setRowFilters((prev) => ({
                          ...prev,
                          failure: checked === true,
                        }))
                      }
                    />
                    Failed rows
                  </label>
                </div>
              )}

              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm">
                    Columns ({selectedColumnDefinitions.length})
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-56">
                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Select columns
                    </p>
                    <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                      {CSV_COLUMN_DEFINITIONS.map((column) => (
                        <label
                          key={column.id}
                          className="flex items-center gap-2 text-sm text-foreground"
                        >
                          <Checkbox
                            checked={selectedColumns.has(column.id)}
                            onCheckedChange={(checked) =>
                              toggleColumnSelection(column.id, checked === true)
                            }
                          />
                          {column.label}
                        </label>
                      ))}
                    </div>
                    <div className="flex justify-between gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={resetColumns}
                        className="text-xs"
                      >
                        Select all
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedColumns(new Set<CsvColumnId>())}
                        className="text-xs"
                      >
                        Clear
                      </Button>
                    </div>
                  </div>
                </PopoverContent>
              </Popover>
              <Button
                size="sm"
                onClick={handleDownloadCsv}
                disabled={!canDownload}
                className="flex items-center gap-2"
              >
                <Download className="h-4 w-4" />
                Download CSV
              </Button>
            </div>
          </div>

          <TabsContent
            value="all"
            className="flex-1 mt-0 overflow-hidden flex flex-col"
          >
            <ScrollArea className="h-[360px] mt-4">
              <div className="space-y-3 pr-4">
                {results.length > 0 ? (
                  results.map(renderResultCardWithContext)
                ) : (
                  <p className="text-center text-sm text-muted-foreground py-10">
                    No fans processed yet.
                  </p>
                )}
              </div>
            </ScrollArea>
          </TabsContent>

          <TabsContent
            value="success"
            className="flex-1 mt-0 overflow-hidden flex flex-col"
          >
            <ScrollArea className="h-[360px] mt-4">
              <div className="space-y-3 pr-4">
                {successResults.length > 0 ? (
                  successResults.map(renderResultCardWithContext)
                ) : (
                  <p className="text-center text-sm text-muted-foreground py-10">
                    No successful fans.
                  </p>
                )}
              </div>
            </ScrollArea>
          </TabsContent>

          <TabsContent
            value="failure"
            className="flex-1 mt-0 overflow-hidden flex flex-col"
          >
            <div className="h-[350px] mt-4">
              <ScrollArea className="h-full">
                <div className="flex justify-between items-center mb-3">
                  <p className="text-sm text-muted-foreground">
                    {failureResults.length} failed {failureResults.length === 1 ? "item" : "items"}
                  </p>
                </div>
              <div className="space-y-3 pr-4">
                {failureResults.length > 0 ? (
                  failureResults.map(renderResultCardWithContext)
                ) : (
                  <p className="text-center text-sm text-muted-foreground py-10">
                    No failed fans.
                  </p>
                )}
              </div>
              </ScrollArea>
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter className="flex-shrink-0 border-t pt-4">
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

