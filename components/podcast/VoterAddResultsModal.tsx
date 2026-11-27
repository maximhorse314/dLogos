import React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CheckCircle2, XCircle, Download, ExternalLink, AlertCircle } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useRouter } from "next/navigation";

/**
 * Removes technical path prefixes from error messages
 * e.g., "votes.0.nominee: Invalid handle" -> "Invalid handle"
 */
const cleanErrorMessage = (message: string): string => {
  // Remove Zod-style paths (e.g., "votes.0.nominee:", "podcastId:", etc.)
  return message.replace(/^[\w.]+:\s*/, '').trim();
};

/**
 * Formats error messages to be more user-friendly
 */
const formatErrorMessage = (error: string): { type: string; messages: string[] } => {
  // Check if it's a validation error
  if (error.toLowerCase().includes("validation error")) {
    const rawMessages = error
      .replace(/^validation error:?\s*/i, "")
      .split(/;\s*/)
      .filter(msg => msg.trim());
    
    // Clean each message to remove technical paths
    const messages = rawMessages.map(msg => cleanErrorMessage(msg));
    
    return { type: "Validation Error", messages };
  }
  
  // Check if it's a network error
  if (error.toLowerCase().includes("network error") || error.toLowerCase().includes("fetch failed")) {
    return { type: "Network Error", messages: ["Unable to connect to the server. Please check your internet connection."] };
  }
  
  // Check if it's an authentication error (but be more specific)
  const lowerError = error.toLowerCase();
  if (
    lowerError.includes("authentication failed") || 
    lowerError.includes("authentication required") ||
    lowerError.includes("unauthorized") ||
    lowerError.includes("401") ||
    (lowerError.includes("auth") && (lowerError.includes("required") || lowerError.includes("failed")))
  ) {
    return { type: "Authentication Error", messages: [error.includes("Please log in again") ? error : "Authentication failed. Please log in again."] };
  }
  
  // Check for multiple errors separated by semicolons
  if (error.includes(";")) {
    const rawMessages = error.split(/;\s*/).filter(msg => msg.trim());
    const messages = rawMessages.map(msg => cleanErrorMessage(msg));
    return { type: "Multiple Errors", messages };
  }
  
  // Single generic error - clean it
  return { type: "Error", messages: [cleanErrorMessage(error)] };
};

export interface VoterAddResult {
  podcastSlug?: string;
  tweetUrl?: string;
  nominees?: string[];
  success: boolean;
  error?: string;
  nominationUrls?: string[]; // URLs to nomination pages
  // For individual row tracking
  rowNumber?: number;
  podcastUrl?: string;
  nominationXLink?: string;
  nomineeXHandle?: string;
}

interface VoterAddResultsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  results: VoterAddResult[];
  onClose: () => void;
}

export function VoterAddResultsModal({
  open,
  onOpenChange,
  results,
  onClose,
}: VoterAddResultsModalProps) {
  const router = useRouter();
  const successResults = results.filter((r) => r.success);
  const failureResults = results.filter((r) => !r.success);

  // Determine base URL dynamically
  const getBaseUrl = () => {
    if (typeof window !== "undefined") {
      return `${window.location.protocol}//${window.location.host}`;
    }
    return "";
  };

  const downloadCSV = (type: "success" | "failure") => {
    const dataToDownload = type === "success" ? successResults : failureResults;
    
    if (dataToDownload.length === 0) return;

    // Determine if we're dealing with batch results or individual row results
    const isBatchResult = dataToDownload[0].podcastSlug !== undefined;
    const baseUrl = getBaseUrl();

    let csvContent = "";
    
    if (isBatchResult) {
      // CSV for batch results
      csvContent = "PODCAST SLUG,TWEET URL,NOMINEES,NOMINATION URLS,STATUS,ERROR TYPE,ERROR DETAILS\n";
      dataToDownload.forEach((result) => {
        const nomineesStr = result.nominees?.join("; ") || "";
        const nominationUrlsStr = result.nominationUrls?.map(url => `${baseUrl}${url}`).join("; ") || "";
        const status = result.success ? "Success" : "Failed";
        
        if (result.error) {
          const { type, messages } = formatErrorMessage(result.error);
          const errorDetails = messages.join(" | ");
          csvContent += `"${result.podcastSlug}","${result.tweetUrl}","${nomineesStr}","${nominationUrlsStr}","${status}","${type}","${errorDetails}"\n`;
        } else {
          csvContent += `"${result.podcastSlug}","${result.tweetUrl}","${nomineesStr}","${nominationUrlsStr}","${status}","",""\n`;
        }
      });
    } else {
      // CSV for individual row results
      csvContent = "ROW NUMBER,PODCAST URL,NOMINATION X LINK,NOMINEE X HANDLE,NOMINATION URL,STATUS,ERROR TYPE,ERROR DETAILS\n";
      dataToDownload.forEach((result) => {
        const status = result.success ? "Success" : "Failed";
        const nominationUrl = result.nominationUrls?.[0] ? `${baseUrl}${result.nominationUrls[0]}` : "";
        
        if (result.error) {
          const { type, messages } = formatErrorMessage(result.error);
          const errorDetails = messages.join(" | ");
          csvContent += `${result.rowNumber || ""},"${result.podcastUrl || ""}","${result.nominationXLink || ""}","${result.nomineeXHandle || ""}","${nominationUrl}","${status}","${type}","${errorDetails}"\n`;
        } else {
          csvContent += `${result.rowNumber || ""},"${result.podcastUrl || ""}","${result.nominationXLink || ""}","${result.nomineeXHandle || ""}","${nominationUrl}","${status}","",""\n`;
        }
      });
    }

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `voter-add-${type}-${Date.now()}.csv`);
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const renderResult = (result: VoterAddResult, index: number) => {
    const isBatchResult = result.podcastSlug !== undefined;
    
    return (
      <div
        key={index}
        className={`p-3 rounded-lg border min-w-0 ${
          result.success
            ? "bg-green-50 border-green-200 dark:bg-green-950 dark:border-green-800"
            : "bg-red-50 border-red-200 dark:bg-red-950 dark:border-red-800"
        }`}
      >
        <div className="flex items-start gap-2 min-w-0">
          {result.success ? (
            <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400 flex-shrink-0 mt-0.5" />
          ) : (
            <XCircle className="h-5 w-5 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
          )}
          <div className="flex-1 min-w-0 overflow-hidden">
            {isBatchResult ? (
              <>
                <p className="font-medium text-sm">
                  {result.podcastSlug}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {result.tweetUrl}
                </p>
                {result.nominees && result.nominees.length > 0 && (
                  <p className="text-xs text-muted-foreground mt-1">
                    Nominees: {result.nominees.join(", ")}
                  </p>
                )}
                {result.success && result.nominationUrls && result.nominationUrls.length > 0 && (
                  <div className="mt-2 space-y-1">
                    <p className="text-xs font-medium text-green-600 dark:text-green-400">
                      Nomination Page:
                    </p>
                    {Array.from(new Set(result.nominationUrls)).map((url, idx) => {
                      const fullUrl = `${getBaseUrl()}${url}`;
                      return (
                        <button
                          key={idx}
                          onClick={(e) => {
                            e.preventDefault();
                            // Prefetch the route for better performance
                            router.prefetch(url);
                            // Open in new tab
                            window.open(fullUrl, "_blank", "noopener,noreferrer");
                          }}
                          className="text-xs text-blue-600 dark:text-blue-400 hover:underline text-left w-full flex items-center gap-1 min-w-0"
                        >
                          <span className="truncate flex-1 min-w-0">{fullUrl}</span>
                          <ExternalLink className="h-3 w-3 flex-shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="font-medium text-sm">
                  Row {result.rowNumber}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {result.nomineeXHandle}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {result.nominationXLink}
                </p>
                {result.success && result.nominationUrls && result.nominationUrls.length > 0 && (
                  <div className="mt-1 space-y-1">
                    {Array.from(new Set(result.nominationUrls)).map((url, idx) => {
                      const fullUrl = `${getBaseUrl()}${url}`;
                      return (
                        <button
                          key={idx}
                          onClick={(e) => {
                            e.preventDefault();
                            // Prefetch the route for better performance
                            router.prefetch(url);
                            // Open in new tab
                            window.open(fullUrl, "_blank", "noopener,noreferrer");
                          }}
                          className="text-xs text-blue-600 dark:text-blue-400 hover:underline text-left w-full flex items-center gap-1 min-w-0"
                        >
                          <span className="truncate flex-1 min-w-0">{fullUrl}</span>
                          <ExternalLink className="h-3 w-3 flex-shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
            {!result.success && result.error && (
              <div className="mt-2 space-y-1">
                {(() => {
                  const { type, messages } = formatErrorMessage(result.error);
                  return (
                    <div className="space-y-0.5">
                      {messages.map((msg, idx) => (
                        <p key={idx} className="text-xs text-red-600 dark:text-red-400">
                          {msg}
                        </p>
                      ))}
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] flex flex-col">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle>Processing Results</DialogTitle>
          <DialogDescription>
            {successResults.length} succeeded, {failureResults.length} failed
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="all" className="flex-1 flex flex-col overflow-hidden">
          <TabsList className="grid w-full grid-cols-3 flex-shrink-0 bg-muted">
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

          <TabsContent value="all" className="flex-1 mt-0 overflow-hidden flex flex-col">
            <div className="h-[406px] mt-4">
              <ScrollArea className="h-full">
                <div className="space-y-2 pr-4">
                  {results.map((result, index) => renderResult(result, index))}
                </div>
              </ScrollArea>
            </div>
          </TabsContent>

          <TabsContent value="success" className="flex-1 mt-0 overflow-hidden flex flex-col">
            {/* Fixed height header */}
            <div className="h-11 mb-3 mt-4 flex justify-between items-center flex-shrink-0">
              <p className="text-sm text-muted-foreground">
                {successResults.length} successful {successResults.length === 1 ? "item" : "items"}
              </p>
              {successResults.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => downloadCSV("success")}
                  className="h-8"
                >
                  <Download className="h-3 w-3 mr-1" />
                  Download CSV
                </Button>
              )}
            </div>
            <div className="h-[350px]">
              <ScrollArea className="h-full">
                <div className="space-y-2 pr-4">
                  {successResults.length > 0 ? (
                    successResults.map((result, index) => renderResult(result, index))
                  ) : (
                    <p className="text-sm text-muted-foreground text-center py-8">
                      No successful items
                    </p>
                  )}
                </div>
              </ScrollArea>
            </div>
          </TabsContent>

          <TabsContent value="failure" className="flex-1 mt-0 overflow-hidden flex flex-col">
            {/* Fixed height header */}
            <div className="h-11 mb-3 mt-4 flex justify-between items-center flex-shrink-0">
              <p className="text-sm text-muted-foreground">
                {failureResults.length} failed {failureResults.length === 1 ? "item" : "items"}
              </p>
              {failureResults.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => downloadCSV("failure")}
                  className="h-8"
                >
                  <Download className="h-3 w-3 mr-1" />
                  Download CSV
                </Button>
              )}
            </div>
            <div className="h-[350px]">
              <ScrollArea className="h-full">
                <div className="space-y-2 pr-4">
                  {failureResults.length > 0 ? (
                    failureResults.map((result, index) => renderResult(result, index))
                  ) : (
                    <p className="text-sm text-muted-foreground text-center py-8">
                      No failed items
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
