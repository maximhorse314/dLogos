"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2, RefreshCw, Save } from "lucide-react";
import { useAccessToken } from "@/hooks/useAccessToken";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { MilestoneRuleKey } from "@/constants/milestone_registry";
import { formatLadder, ladderChanged, parseLadder } from "@/components/admin/milestones/logic";
import type {
  AdminMilestoneConfig,
  AdminMilestonePost,
  AdminMilestoneRule,
  AdminMilestoneTemplate,
} from "@/components/admin/milestones/types";

/**
 * The GLOBAL milestone settings tab (/admin → Tweets → Podcasts). It replaces
 * the legacy MilestoneTweetsSection, which knew exactly one milestone (a
 * nomination crossing a vote threshold) and edited tables that are now dropped.
 *
 * What is global lives here: the master switches, whether each of the 13
 * registry rules fires and where its rungs are, the default text each one
 * posts, and the post log across every page. What is per-page — mute this rule
 * for this guest, give it its own words — stays in the Admin Hub, on the page it
 * is about.
 *
 * TWO THINGS THIS SCREEN HAS TO SAY OUT LOUD, because neither is visible in a
 * row of switches:
 *
 *  1. TURNING POSTING ON WRITES THE BACKLOG OFF. Every milestone detected while
 *     the system was dark is sitting `pending`. The flip baselines them in the
 *     same transaction, so they become history and never post — which is the
 *     right behaviour and a surprise if nobody said so first. Hence the confirm.
 *  2. MOMENTUM RULES RE-FIRE. "50 votes this week" is a fresh fact each week it
 *     is true, so those rules post again while the level holds. Their registry
 *     description says so and this screen renders it; unlabelled, a run of them
 *     reads as the same post going out twice.
 *
 * TWO SWITCHES, NOT THREE. `milestone_tweet_config.enabled` sits on the same
 * singleton row and the legacy tab had a control for it, but nothing reads that
 * column any more: the detectors, the dispatcher and the poster gate on
 * `x_posting_enabled` + `test_mode`, and its one historical reader lost its
 * trigger in Task 2. A switch captioned "nothing new is queued at all" that
 * queues everything regardless is worse than no switch (g133/g144). The column
 * stays for history; see docs/tech-debt.md.
 */

interface ConfigPayload {
  config: AdminMilestoneConfig;
  posts: AdminMilestonePost[];
}

const STATUS_STYLES: Record<AdminMilestonePost["status"], string> = {
  // `posting` is the row's FIRST state — written before the call to X — so it is
  // the one an admin sees while watching a send, and it needs its own chip
  // rather than falling through to a blank.
  posting: "bg-blue-500/15 text-blue-500 border-blue-500/30",
  sent: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
  failed: "bg-red-500/15 text-red-500 border-red-500/30",
  // Ambiguous means we never learned the outcome. Amber, because it is neither
  // a success to celebrate nor a failure to retry blindly.
  ambiguous: "bg-amber-500/15 text-amber-500 border-amber-500/30",
  test_mode: "bg-muted text-muted-foreground border-border",
};

const STATUS_LABEL: Record<AdminMilestonePost["status"], string> = {
  posting: "Posting",
  sent: "Sent",
  failed: "Failed",
  ambiguous: "Unknown",
  test_mode: "Test mode",
};

export function MilestonesAdminSection() {
  const { accessToken } = useAccessToken();

  const [config, setConfig] = useState<AdminMilestoneConfig | null>(null);
  const [posts, setPosts] = useState<AdminMilestonePost[]>([]);
  const [rules, setRules] = useState<AdminMilestoneRule[]>([]);
  const [templates, setTemplates] = useState<Record<string, AdminMilestoneTemplate>>({});
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [confirmFlip, setConfirmFlip] = useState(false);

  /** Ladder text is edited as a string so a half-typed "5, 1" is not a parse error yet. */
  const [ladderDraft, setLadderDraft] = useState<Record<string, string>>({});
  const [templateDraft, setTemplateDraft] = useState<Record<string, string>>({});

  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }),
    [accessToken],
  );

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const [configRes, rulesRes, templatesRes] = await Promise.all([
        fetch("/api/v2/admin/milestones/config", { headers: authHeaders }),
        fetch("/api/v2/admin/milestones/rules", { headers: authHeaders }),
        fetch("/api/v2/admin/milestones/templates", { headers: authHeaders }),
      ]);
      const [configJson, rulesJson, templatesJson] = await Promise.all([
        configRes.json(),
        rulesRes.json(),
        templatesRes.json(),
      ]);

      if (!configJson.success || !rulesJson.success || !templatesJson.success) {
        toast({
          title: "Could not load the milestone settings",
          description: configJson.message ?? rulesJson.message ?? templatesJson.message ?? "Try again.",
          variant: "destructive",
        });
        return;
      }

      const payload = configJson.data as ConfigPayload;
      setConfig(payload.config);
      setPosts(payload.posts ?? []);

      const nextRules = (rulesJson.data.rules ?? []) as AdminMilestoneRule[];
      setRules(nextRules);
      setLadderDraft(Object.fromEntries(nextRules.map((r) => [r.ruleKey, formatLadder(r.ladder)])));

      const nextTemplates = (templatesJson.data.templates ?? []) as AdminMilestoneTemplate[];
      setTemplates(Object.fromEntries(nextTemplates.map((t) => [t.ruleKey, t])));
      setTemplateDraft(Object.fromEntries(nextTemplates.map((t) => [t.ruleKey, t.template])));
    } catch {
      toast({ title: "Could not load the milestone settings", description: "Try again.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [accessToken, authHeaders]);

  useEffect(() => {
    void load();
  }, [load]);

  const saveConfig = useCallback(
    async (patch: Partial<Record<"testMode" | "xPostingEnabled", boolean>>, key: string) => {
      setSavingKey(key);
      try {
        const res = await fetch("/api/v2/admin/milestones/config", {
          method: "PUT",
          headers: authHeaders,
          body: JSON.stringify(patch),
        });
        const json = await res.json();
        if (!json.success) {
          toast({ title: "That did not save", description: json.message ?? "Try again.", variant: "destructive" });
          return;
        }
        setConfig(json.data.config as AdminMilestoneConfig);
        toast({ title: json.message ?? "Saved." });
        // A flip that baselined a backlog changed rows this screen shows.
        if (json.data.baselined > 0) void load();
      } catch {
        toast({ title: "That did not save", description: "Try again.", variant: "destructive" });
      } finally {
        setSavingKey(null);
      }
    },
    [authHeaders, load],
  );

  const saveRule = useCallback(
    async (ruleKey: MilestoneRuleKey, patch: { enabled?: boolean; ladder?: number[] }) => {
      setSavingKey(`rule:${ruleKey}`);
      try {
        const res = await fetch("/api/v2/admin/milestones/rules", {
          method: "PUT",
          headers: authHeaders,
          body: JSON.stringify({ ruleKey, ...patch }),
        });
        const json = await res.json();
        if (!json.success) {
          toast({ title: "That did not save", description: json.message ?? "Try again.", variant: "destructive" });
          return;
        }
        setRules((prev) =>
          prev.map((r) =>
            r.ruleKey === ruleKey
              ? { ...r, enabled: patch.enabled ?? r.enabled, ladder: patch.ladder ?? r.ladder }
              : r,
          ),
        );
        if (patch.ladder) setLadderDraft((d) => ({ ...d, [ruleKey]: formatLadder(patch.ladder!) }));
        toast({ title: json.message ?? "Saved." });
      } catch {
        toast({ title: "That did not save", description: "Try again.", variant: "destructive" });
      } finally {
        setSavingKey(null);
      }
    },
    [authHeaders],
  );

  const saveLadder = useCallback(
    (rule: AdminMilestoneRule) => {
      const parsed = parseLadder(ladderDraft[rule.ruleKey] ?? "", rule.ruleKey);
      if (!parsed.ok) {
        toast({ title: "That ladder could not be read", description: parsed.reason, variant: "destructive" });
        return;
      }
      if (!ladderChanged(parsed.ladder, rule.ladder)) {
        toast({ title: "Nothing changed." });
        return;
      }
      void saveRule(rule.ruleKey, { ladder: parsed.ladder });
    },
    [ladderDraft, saveRule],
  );

  const saveTemplate = useCallback(
    async (ruleKey: MilestoneRuleKey) => {
      const template = (templateDraft[ruleKey] ?? "").trim();
      setSavingKey(`tpl:${ruleKey}`);
      try {
        const res = await fetch("/api/v2/admin/milestones/templates", {
          method: "PUT",
          headers: authHeaders,
          body: JSON.stringify({ ruleKey, template }),
        });
        const json = await res.json();
        if (!json.success) {
          // The token check is the server's, and its message names the token.
          toast({ title: "That template did not save", description: json.message ?? "Try again.", variant: "destructive" });
          return;
        }
        setTemplates((prev) => ({ ...prev, [ruleKey]: { ...prev[ruleKey], ruleKey, template } }));
        toast({ title: "Saved." });
      } catch {
        toast({ title: "That template did not save", description: "Try again.", variant: "destructive" });
      } finally {
        setSavingKey(null);
      }
    },
    [authHeaders, templateDraft],
  );

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const grouped: Array<{ entity: AdminMilestoneRule["entity"]; heading: string; rules: AdminMilestoneRule[] }> = [
    { entity: "nomination", heading: "Nomination pages", rules: rules.filter((r) => r.entity === "nomination") },
    { entity: "speaker", heading: "Speaker pages", rules: rules.filter((r) => r.entity === "speaker") },
    { entity: "podcast", heading: "Podcast pages", rules: rules.filter((r) => r.entity === "podcast") },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Milestone posting</CardTitle>
          <CardDescription>
            Milestones are detected for every podcast, speaker and nomination page. These switches govern all of them.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <Label htmlFor="ms-x-posting" className="text-base">
                Post to X
              </Label>
              <p className="text-sm text-muted-foreground">
                The master switch. Off, milestones are still detected and queued; nothing is sent.
              </p>
            </div>
            <Switch
              id="ms-x-posting"
              checked={config?.xPostingEnabled ?? false}
              disabled={savingKey === "xPostingEnabled"}
              onCheckedChange={(next: boolean) => {
                // Turning it ON is the consequential direction: it writes the
                // whole pending backlog off as history. Turning it off takes
                // nothing away, so it needs no ceremony.
                if (next) setConfirmFlip(true);
                else void saveConfig({ xPostingEnabled: false }, "xPostingEnabled");
              }}
            />
          </div>

          <div className="flex items-start justify-between gap-4">
            <div>
              <Label htmlFor="ms-test-mode" className="text-base">
                Test mode
              </Label>
              <p className="text-sm text-muted-foreground">
                Posts are rendered and recorded but never sent. Leave this on until the text reads right.
              </p>
            </div>
            <Switch
              id="ms-test-mode"
              checked={config?.testMode ?? true}
              disabled={savingKey === "testMode"}
              onCheckedChange={(next: boolean) => void saveConfig({ testMode: next }, "testMode")}
            />
          </div>

        </CardContent>
      </Card>

      {grouped.map((group) => (
        <Card key={group.entity}>
          <CardHeader>
            <CardTitle className="text-lg">{group.heading}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {group.rules.map((rule) => {
              const template = templates[rule.ruleKey];
              const draft = templateDraft[rule.ruleKey] ?? "";
              const templateDirty = template ? draft.trim() !== template.template.trim() : draft.length > 0;
              return (
                <div key={rule.ruleKey} className="rounded-lg border border-border p-4 space-y-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium">{rule.label}</span>
                        <code className="text-xs text-muted-foreground">{rule.ruleKey}</code>
                        {rule.trigger === "cadence" && <Badge variant="outline">Every {rule.cadence}</Badge>}
                        {rule.trigger === "event" && <Badge variant="outline">On an event</Badge>}
                      </div>
                      {/* The registry's own words, which is how the momentum
                          rules say they re-fire weekly instead of looking like
                          duplicates in the log below. */}
                      <p className="text-sm text-muted-foreground mt-1">{rule.description}</p>
                    </div>
                    <Switch
                      checked={rule.enabled}
                      disabled={savingKey === `rule:${rule.ruleKey}`}
                      onCheckedChange={(next: boolean) => void saveRule(rule.ruleKey, { enabled: next })}
                    />
                  </div>

                  {rule.trigger === "ladder" && (
                    <div className="space-y-1">
                      <Label htmlFor={`ladder-${rule.ruleKey}`} className="text-xs uppercase text-muted-foreground">
                        {rule.singleRung ? "Rung" : "Ladder"}
                      </Label>
                      <div className="flex gap-2">
                        <Input
                          id={`ladder-${rule.ruleKey}`}
                          value={ladderDraft[rule.ruleKey] ?? ""}
                          placeholder={rule.singleRung ? "5" : "5, 10, 25"}
                          onChange={(e) => setLadderDraft((d) => ({ ...d, [rule.ruleKey]: e.target.value }))}
                        />
                        <Button
                          variant="outline"
                          disabled={savingKey === `rule:${rule.ruleKey}`}
                          onClick={() => saveLadder(rule)}
                        >
                          {savingKey === `rule:${rule.ruleKey}` ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Save className="w-4 h-4" />
                          )}
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {rule.singleRung
                          ? "One rung only. This fires when a new guest reaches their first N votes, so a second rung would announce the same guest as new twice."
                          : "Whole numbers, separated by commas. Rungs already passed are recorded as history, not posted."}
                      </p>
                    </div>
                  )}

                  <div className="space-y-1">
                    <Label htmlFor={`tpl-${rule.ruleKey}`} className="text-xs uppercase text-muted-foreground">
                      Default text
                    </Label>
                    <Textarea
                      id={`tpl-${rule.ruleKey}`}
                      rows={2}
                      value={draft}
                      onChange={(e) => setTemplateDraft((d) => ({ ...d, [rule.ruleKey]: e.target.value }))}
                    />
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <p className="text-xs text-muted-foreground">
                        Tokens: {rule.variables.map((v) => `{{${v}}}`).join(" ")}
                      </p>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!templateDirty || savingKey === `tpl:${rule.ruleKey}`}
                        onClick={() => void saveTemplate(rule.ruleKey)}
                      >
                        {savingKey === `tpl:${rule.ruleKey}` ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          "Save text"
                        )}
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ))}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="text-lg">Recent posts</CardTitle>
            <CardDescription>Every page, newest first.</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="w-4 h-4 mr-2" />
            Refresh
          </Button>
        </CardHeader>
        <CardContent>
          {posts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing has posted yet.</p>
          ) : (
            <div className="space-y-3">
              {posts.map((post) => (
                <div key={post.id} className="rounded-lg border border-border p-3 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="outline" className={STATUS_STYLES[post.status]}>
                      {STATUS_LABEL[post.status]}
                    </Badge>
                    {/* The log is cross-rule, so a row that did not name its own
                        rule would be unreadable beside the next one. */}
                    {post.ruleLabel && <span className="text-sm font-medium">{post.ruleLabel}</span>}
                    {post.entityName && <span className="text-sm text-muted-foreground">{post.entityName}</span>}
                    {post.source === "manual" && <Badge variant="outline">Manual</Badge>}
                    {post.isTest && <Badge variant="outline">Test</Badge>}
                  </div>
                  <p className="text-sm whitespace-pre-wrap">{post.content}</p>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span>{new Date(post.postedAt).toLocaleString("en-US")}</span>
                    {post.tweetUrl && (
                      <a href={post.tweetUrl} target="_blank" rel="noreferrer" className="underline">
                        View on X
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={confirmFlip} onOpenChange={setConfirmFlip}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              Turn milestone posting on
            </DialogTitle>
            <DialogDescription asChild>
              <div className="space-y-2 text-sm">
                <p>
                  Every milestone detected while posting was off is queued. Turning this on records that whole backlog
                  as history in the same step, so none of it posts.
                </p>
                <p>
                  Only milestones crossed from now on will go out. Leave test mode on if you want to read them first.
                </p>
              </div>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmFlip(false)}>
              Cancel
            </Button>
            <Button
              disabled={savingKey === "xPostingEnabled"}
              onClick={() => {
                setConfirmFlip(false);
                void saveConfig({ xPostingEnabled: true }, "xPostingEnabled");
              }}
            >
              Turn on and clear the backlog
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
