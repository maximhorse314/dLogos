"use client";

import { useState, useEffect } from "react";
import { useAccessToken } from "@/hooks/useAccessToken";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Settings, FileText, AlertTriangle, Save, RotateCcw } from "lucide-react";
import { WhyThisMattersConfig } from "@/interfaces/whyThisMatters";

const TEMPLATE_VARIABLES = [
  { variable: "{{x_handle}}", description: "Guest's Twitter/X handle" },
  { variable: "{{nominee_name}}", description: "Guest's display name" },
  { variable: "{{podcast_name}}", description: "Name of the podcast" },
];

const DEFAULT_PROMPT_TEMPLATE = `You are a researcher explaining why a public figure appearing on a specific podcast matters RIGHT NOW.

GUEST: {{x_handle}} ({{nominee_name}})
PODCAST: {{podcast_name}}

TASK: Search the web for recent news about this person. Find out what makes them relevant today.

Write a compelling 4-5 sentence explanation of why THIS person on THIS podcast matters now.

Requirements:
- Pull from current events and recent news
- Make it urgent. Why should people care TODAY?
- Sound human, not corporate
- NO em dashes (use commas or periods instead)
- Be specific with facts and context
- Add a blank line between every 2 sentences for readability
- End with a call to action urging people to support this nomination

Return ONLY the text, no JSON wrapping.`;

export function WhyThisMattersSection() {
  const { accessToken } = useAccessToken();
  const [config, setConfig] = useState<WhyThisMattersConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editedPrompt, setEditedPrompt] = useState("");
  const [hasChanges, setHasChanges] = useState(false);

  // Fetch config
  const fetchConfig = async () => {
    if (!accessToken) return;

    setLoading(true);
    try {
      const res = await fetch("/api/v2/admin/why-this-matters/config", {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
      });

      const data = await res.json();
      if (data.success) {
        setConfig(data.data);
        setEditedPrompt(data.data.prompt_template || DEFAULT_PROMPT_TEMPLATE);
      }
    } catch (error) {
      console.error("Error fetching config:", error);
      toast({ title: "Error", description: "Failed to load configuration", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConfig();
  }, [accessToken]);

  useEffect(() => {
    if (config) {
      setHasChanges(editedPrompt !== config.prompt_template);
    }
  }, [editedPrompt, config]);

  // Update config (toggle enabled)
  const updateEnabled = async (enabled: boolean) => {
    if (!accessToken) return;

    try {
      const res = await fetch("/api/v2/admin/why-this-matters/config", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ enabled }),
      });

      const data = await res.json();
      if (data.success) {
        setConfig(data.data);
        toast({ title: "Success", description: `AI generation ${enabled ? "enabled" : "disabled"}` });
      } else {
        throw new Error(data.message || data.error);
      }
    } catch (error) {
      toast({ title: "Error", description: "Failed to update configuration", variant: "destructive" });
    }
  };

  // Save prompt template
  const savePromptTemplate = async () => {
    if (!accessToken) return;

    setSaving(true);
    try {
      const res = await fetch("/api/v2/admin/why-this-matters/config", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ prompt_template: editedPrompt }),
      });

      const data = await res.json();
      if (data.success) {
        setConfig(data.data);
        setHasChanges(false);
        toast({ title: "Success", description: "Prompt template saved" });
      } else {
        throw new Error(data.message || data.error);
      }
    } catch (error) {
      toast({ title: "Error", description: "Failed to save prompt template", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  // Reset to default
  const resetToDefault = () => {
    setEditedPrompt(DEFAULT_PROMPT_TEMPLATE);
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-64" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-40 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Global Settings */}
      <Card className="border-2 hover:border-primary/50 transition-colors duration-200">
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            <Settings className="h-6 w-6 text-primary" />
            Why This Matters - AI Generation
          </CardTitle>
          <CardDescription>
            Automatically generate &quot;Why This Matters&quot; content when a speaker is first nominated for a podcast
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <Label className="text-base">Enable AI Generation</Label>
              <p className="text-sm text-muted-foreground">
                Generate content using GPT-5 with web search on first nominations
              </p>
            </div>
            <Switch
              checked={config?.enabled ?? false}
              onCheckedChange={(enabled) => updateEnabled(enabled)}
            />
          </div>

          {config?.enabled && (
            <div className="flex items-center gap-2 p-3 bg-yellow-50 dark:bg-yellow-900/20 rounded-lg border border-yellow-200 dark:border-yellow-800">
              <AlertTriangle className="h-5 w-5 text-yellow-600 flex-shrink-0" />
              <span className="text-sm text-yellow-700 dark:text-yellow-400">
                AI generation is active. Content will be generated for new first-time nominations.
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Prompt Template */}
      <Card className="border-2 hover:border-primary/50 transition-colors duration-200">
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            <FileText className="h-6 w-6 text-primary" />
            Prompt Template
          </CardTitle>
          <CardDescription>
            Customize the prompt sent to GPT-5 for generating &quot;Why This Matters&quot; content
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Template Variables Reference */}
          <div className="p-3 bg-muted rounded-lg">
            <p className="text-sm font-medium mb-2">Available Variables:</p>
            <div className="flex flex-wrap gap-2">
              {TEMPLATE_VARIABLES.map((v) => (
                <div key={v.variable} className="flex items-center gap-1">
                  <Badge variant="secondary" className="font-mono text-xs">
                    {v.variable}
                  </Badge>
                  <span className="text-xs text-muted-foreground">{v.description}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Prompt Editor */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <Label>Prompt ({editedPrompt.length} characters)</Label>
              {hasChanges && (
                <Badge variant="outline" className="text-yellow-600 border-yellow-600">
                  Unsaved changes
                </Badge>
              )}
            </div>
            <Textarea
              value={editedPrompt}
              onChange={(e) => setEditedPrompt(e.target.value)}
              placeholder="Enter your prompt template..."
              rows={16}
              className="font-mono text-sm"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-between">
            <Button
              variant="outline"
              onClick={resetToDefault}
              disabled={editedPrompt === DEFAULT_PROMPT_TEMPLATE}
            >
              <RotateCcw className="h-4 w-4 mr-2" />
              Reset to Default
            </Button>
            <Button
              onClick={savePromptTemplate}
              disabled={!hasChanges || saving}
            >
              <Save className="h-4 w-4 mr-2" />
              {saving ? "Saving..." : "Save Prompt"}
            </Button>
          </div>

          {/* Preview */}
          <div className="p-3 bg-muted rounded-lg">
            <p className="text-sm font-medium mb-2">Preview (with sample data):</p>
            <p className="text-sm whitespace-pre-wrap text-muted-foreground">
              {editedPrompt
                .replace(/\{\{x_handle\}\}/g, "@elonmusk")
                .replace(/\{\{nominee_name\}\}/g, "Elon Musk")
                .replace(/\{\{podcast_name\}\}/g, "The Joe Rogan Experience")
                .substring(0, 500)}
              {editedPrompt.length > 500 && "..."}
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
