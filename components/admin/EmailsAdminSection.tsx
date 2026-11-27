"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Mail, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { getFEAccessToken } from "@/utils/auth";

type EmailEntry = {
  id: string;
  to: string[];
  from: string;
  subject: string;
  last_event: string;
  created_at: string;
};

type EmailListResponse = {
  object: string;
  has_more: boolean;
  data: EmailEntry[];
};

export function EmailsAdminSection() {
  const [emails, setEmails] = useState<EmailEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  // Stack of cursors for back navigation. Each entry is the ID of the first item on that page.
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [afterCursor, setAfterCursor] = useState<string | undefined>(undefined);

  const fetchEmails = useCallback(async (after?: string) => {
    setLoading(true);
    setError(null);
    try {
      const token = await getFEAccessToken();
      const params = new URLSearchParams({ limit: "50" });
      if (after) params.set("after", after);

      const res = await fetch(`/api/v2/admin/emails?${params.toString()}`, {
        headers: {
          "Authorization": `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || body.error || `HTTP ${res.status}`);
      }

      const json = await res.json();
      const resendData: EmailListResponse = json.data;
      setEmails(resendData.data || []);
      setHasMore(resendData.has_more || false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load emails");
      setEmails([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEmails();
  }, [fetchEmails]);

  const handleNextPage = () => {
    if (emails.length === 0) return;
    const lastId = emails[emails.length - 1].id;
    // Push current first item as cursor for going back
    setCursorStack(prev => [...prev, afterCursor || ""]);
    setAfterCursor(lastId);
    fetchEmails(lastId);
  };

  const handlePrevPage = () => {
    if (cursorStack.length === 0) return;
    const prevCursor = cursorStack[cursorStack.length - 1];
    setCursorStack(prev => prev.slice(0, -1));
    const cursor = prevCursor || undefined;
    setAfterCursor(cursor);
    fetchEmails(cursor);
  };

  const handleRefresh = () => {
    setCursorStack([]);
    setAfterCursor(undefined);
    fetchEmails();
  };

  // Format date for display
  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // Status badge color
  const statusColor = (status: string) => {
    switch (status) {
      case "delivered": return "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400";
      case "opened": return "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400";
      case "clicked": return "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400";
      case "bounced": return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400";
      case "complained": return "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400";
      default: return "bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400";
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Mail className="w-4 h-4" />
            Sent Emails
          </CardTitle>
          <Button variant="ghost" size="sm" onClick={handleRefresh} disabled={loading}>
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </CardHeader>
        <CardContent>
          {error && (
            <div className="text-sm text-red-500 mb-4">{error}</div>
          )}

          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : emails.length === 0 ? (
            <p className="text-sm text-muted-foreground">No emails found.</p>
          ) : (
            <>
              {/* Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="pb-2 pr-4 font-medium">Date</th>
                      <th className="pb-2 pr-4 font-medium">To</th>
                      <th className="pb-2 pr-4 font-medium">Subject</th>
                      <th className="pb-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {emails.map((email) => (
                      <tr key={email.id} className="border-b border-border/50 hover:bg-muted/50">
                        <td className="py-2.5 pr-4 whitespace-nowrap text-muted-foreground">
                          {formatDate(email.created_at)}
                        </td>
                        <td className="py-2.5 pr-4 max-w-[200px] truncate" title={email.to?.join(", ")}>
                          {email.to?.join(", ") || "-"}
                        </td>
                        <td className="py-2.5 pr-4 max-w-[300px] truncate" title={email.subject}>
                          {email.subject || "-"}
                        </td>
                        <td className="py-2.5">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${statusColor(email.last_event)}`}>
                            {email.last_event || "sent"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-between mt-4">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handlePrevPage}
                  disabled={cursorStack.length === 0}
                >
                  <ChevronLeft className="w-4 h-4 mr-1" />
                  Previous
                </Button>
                <span className="text-sm text-muted-foreground">
                  {emails.length} emails
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleNextPage}
                  disabled={!hasMore}
                >
                  Next
                  <ChevronRight className="w-4 h-4 ml-1" />
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
