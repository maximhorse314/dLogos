"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { KeyRound, Copy, Check, RefreshCw } from "lucide-react";
import { getFEAccessToken } from "@/utils/auth";

/**
 * Admin management of partner API tokens (bearer tokens for the partner
 * episode API, /api/v2/partner/*). Mint, list, revoke.
 *
 * The plaintext token appears exactly once, in the create response - the
 * server stores only its hash - so the create flow leads with a copy banner
 * and the list can only ever show the display prefix.
 */

type TokenRow = {
  id: string;
  name: string;
  token_prefix: string;
  daily_request_cap: number;
  created_by: string;
  created_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
  requests_24h: number;
};

type CreatedToken = { name: string; token: string };

async function adminFetch(path: string, init?: RequestInit) {
  const token = await getFEAccessToken();
  const res = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.success) {
    throw new Error(body.message || body.error || `HTTP ${res.status}`);
  }
  return body;
}

export function ApiTokensSection() {
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newName, setNewName] = useState("");
  const [newCap, setNewCap] = useState("25");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<CreatedToken | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const fetchTokens = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const body = await adminFetch("/api/v2/admin/api-tokens");
      setTokens(body.data.tokens ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load tokens");
      setTokens([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTokens();
  }, [fetchTokens]);

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) return;
    const cap = parseInt(newCap, 10);
    setCreating(true);
    setError(null);
    try {
      const body = await adminFetch("/api/v2/admin/api-tokens", {
        method: "POST",
        body: JSON.stringify({
          name,
          ...(Number.isFinite(cap) && cap > 0 ? { daily_request_cap: cap } : {}),
        }),
      });
      setCreated({ name: body.data.name, token: body.data.token });
      setCopied(false);
      setNewName("");
      fetchTokens();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create token");
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.token);
      setCopied(true);
    } catch {
      // Clipboard blocked - the token is still visible to copy by hand.
    }
  };

  const handleRevoke = async (row: TokenRow) => {
    if (
      !window.confirm(
        `Revoke "${row.name}" (${row.token_prefix}…)? Callers using it stop working immediately.`
      )
    ) {
      return;
    }
    setRevokingId(row.id);
    setError(null);
    try {
      await adminFetch(`/api/v2/admin/api-tokens/${row.id}`, { method: "DELETE" });
      fetchTokens();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to revoke token");
    } finally {
      setRevokingId(null);
    }
  };

  const formatDate = (iso: string | null) => {
    if (!iso) return "—";
    return new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <KeyRound className="w-4 h-4" />
            Create a partner API token
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Partner tokens authenticate the episode API (submit a podcast episode for
            transcript + breakdown processing, poll for results). Each processing
            request runs paid transcription and LLM work, so every token carries a
            rolling 24-hour request cap.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted-foreground">Name (who is this for?)</span>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Clipping pipeline"
                maxLength={80}
                className="h-9 w-64 rounded-md border border-input bg-background px-3 text-sm"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted-foreground">Daily cap</span>
              <input
                value={newCap}
                onChange={(e) => setNewCap(e.target.value)}
                inputMode="numeric"
                className="h-9 w-24 rounded-md border border-input bg-background px-3 text-sm"
              />
            </label>
            <Button onClick={handleCreate} disabled={creating || !newName.trim()}>
              {creating ? "Creating…" : "Create token"}
            </Button>
          </div>

          {created && (
            <div className="rounded-md border border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-900/20 p-4 space-y-2">
              <p className="text-sm font-medium">
                Token for “{created.name}” — copy it now. It will not be shown again.
              </p>
              <div className="flex items-center gap-2">
                <code className="text-xs break-all rounded bg-background border px-2 py-1.5 flex-1">
                  {created.token}
                </code>
                <Button variant="outline" size="sm" onClick={handleCopy}>
                  {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                </Button>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setCreated(null)}>
                I saved it
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-base">Tokens</CardTitle>
          <Button variant="ghost" size="sm" onClick={fetchTokens} disabled={loading}>
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </CardHeader>
        <CardContent>
          {error && <div className="text-sm text-red-500 mb-4">{error}</div>}

          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : tokens.length === 0 ? (
            <p className="text-sm text-muted-foreground">No tokens yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-2 pr-4 font-medium">Name</th>
                    <th className="pb-2 pr-4 font-medium">Token</th>
                    <th className="pb-2 pr-4 font-medium">24h use / cap</th>
                    <th className="pb-2 pr-4 font-medium">Last used</th>
                    <th className="pb-2 pr-4 font-medium">Created</th>
                    <th className="pb-2 font-medium" />
                  </tr>
                </thead>
                <tbody>
                  {tokens.map((row) => (
                    <tr
                      key={row.id}
                      className={`border-b border-border/50 ${row.revoked_at ? "opacity-50" : ""}`}
                    >
                      <td className="py-2.5 pr-4 max-w-[220px] truncate" title={row.name}>
                        {row.name}
                        <span className="block text-xs text-muted-foreground truncate">
                          by {row.created_by}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        <code className="text-xs">{row.token_prefix}…</code>
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        {row.requests_24h} / {row.daily_request_cap}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap text-muted-foreground">
                        {formatDate(row.last_used_at)}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap text-muted-foreground">
                        {formatDate(row.created_at)}
                      </td>
                      <td className="py-2.5 whitespace-nowrap text-right">
                        {row.revoked_at ? (
                          <span className="text-xs text-muted-foreground">
                            Revoked {formatDate(row.revoked_at)}
                          </span>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleRevoke(row)}
                            disabled={revokingId === row.id}
                          >
                            {revokingId === row.id ? "Revoking…" : "Revoke"}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
