"use client";

import { useState, useEffect } from "react";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Settings,
  Target,
  FileText,
  History,
  Plus,
  Trash2,
  Edit2,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  TestTube,
  Eye,
  Star,
  AlertTriangle,
  Megaphone,
} from "lucide-react";
import {
  CampaignMilestoneTweetConfig,
  CampaignMilestoneThreshold,
  CampaignMilestoneTweetTemplate,
  CampaignMilestoneTweetHistory,
  CAMPAIGN_TEMPLATE_VARIABLES,
  CampaignOption,
} from "@/interfaces/campaignMilestoneTweet";

export function CampaignMilestoneTweetsSection() {
  const { accessToken } = useAccessToken();
  const [config, setConfig] = useState<CampaignMilestoneTweetConfig | null>(null);
  const [thresholds, setThresholds] = useState<CampaignMilestoneThreshold[]>([]);
  const [templates, setTemplates] = useState<CampaignMilestoneTweetTemplate[]>([]);
  const [history, setHistory] = useState<CampaignMilestoneTweetHistory[]>([]);
  const [historyPagination, setHistoryPagination] = useState({ total: 0, page: 1, limit: 10, totalPages: 0 });
  const [historyStatus, setHistoryStatus] = useState<string>("all");
  const [loading, setLoading] = useState(true);

  // Campaigns list for selector
  const [campaigns, setCampaigns] = useState<CampaignOption[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>("all");

  // Modal states
  const [showAddThreshold, setShowAddThreshold] = useState(false);
  const [newThreshold, setNewThreshold] = useState("");
  const [showEditTemplate, setShowEditTemplate] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<CampaignMilestoneTweetTemplate | null>(null);
  const [showViewTweet, setShowViewTweet] = useState(false);
  const [viewingTweet, setViewingTweet] = useState<CampaignMilestoneTweetHistory | null>(null);

  // Fetch all data
  const fetchData = async () => {
    if (!accessToken) return;

    setLoading(true);
    try {
      const headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      };

      const [configRes, thresholdsRes, templatesRes, historyRes, campaignsRes] = await Promise.all([
        fetch("/api/v2/admin/campaign-milestone-tweets/config", { headers }),
        fetch("/api/v2/admin/campaign-milestone-tweets/thresholds", { headers }),
        fetch("/api/v2/admin/campaign-milestone-tweets/templates", { headers }),
        fetch("/api/v2/admin/campaign-milestone-tweets/history?page=1&limit=10", { headers }),
        fetch("/api/v2/admin/campaign-milestone-tweets/campaigns", { headers }),
      ]);

      const [configData, thresholdsData, templatesData, historyData, campaignsData] = await Promise.all([
        configRes.json(),
        thresholdsRes.json(),
        templatesRes.json(),
        historyRes.json(),
        campaignsRes.json(),
      ]);

      if (configData.success) setConfig(configData.data);
      if (thresholdsData.success) setThresholds(thresholdsData.data);
      if (templatesData.success) setTemplates(templatesData.data);
      if (historyData.success) {
        setHistory(historyData.data.history);
        setHistoryPagination(historyData.data.pagination);
      }
      if (campaignsData.success) {
        setCampaigns(campaignsData.data);
        // Default to "Justice for Renee" if available
        const justiceForRenee = campaignsData.data.find((c: CampaignOption) => c.slug === "justice-for-renee");
        if (justiceForRenee) {
          setSelectedCampaignId(justiceForRenee.id);
        }
      }
    } catch (error) {
      console.error("Error fetching data:", error);
      toast({ title: "Error", description: "Failed to load data", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [accessToken]);

  // Config handlers
  const updateConfig = async (updates: Partial<CampaignMilestoneTweetConfig>) => {
    if (!accessToken) return;

    try {
      const res = await fetch("/api/v2/admin/campaign-milestone-tweets/config", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(updates),
      });

      const data = await res.json();
      if (data.success) {
        setConfig(data.data);
        toast({ title: "Success", description: "Configuration updated" });
      } else {
        throw new Error(data.message || data.error);
      }
    } catch (error) {
      toast({ title: "Error", description: "Failed to update configuration", variant: "destructive" });
    }
  };

  // Threshold handlers
  const addThreshold = async () => {
    if (!accessToken || !newThreshold) return;

    const signatureCount = parseInt(newThreshold);
    if (isNaN(signatureCount) || signatureCount < 1) {
      toast({ title: "Error", description: "Please enter a valid positive number", variant: "destructive" });
      return;
    }

    try {
      const res = await fetch("/api/v2/admin/campaign-milestone-tweets/thresholds", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ signature_count: signatureCount }),
      });

      const data = await res.json();
      if (data.success) {
        setThresholds((prev) => [...prev, data.data].sort((a, b) => a.signature_count - b.signature_count));
        setShowAddThreshold(false);
        setNewThreshold("");
        toast({ title: "Success", description: `Milestone ${signatureCount} added` });
      } else {
        throw new Error(data.message || data.error);
      }
    } catch (error: any) {
      toast({ title: "Error", description: error.message || "Failed to add milestone", variant: "destructive" });
    }
  };

  const toggleThreshold = async (id: string, enabled: boolean) => {
    if (!accessToken) return;

    try {
      const res = await fetch("/api/v2/admin/campaign-milestone-tweets/thresholds", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ id, enabled }),
      });

      const data = await res.json();
      if (data.success) {
        setThresholds((prev) => prev.map((t) => (t.id === id ? data.data : t)));
      } else {
        throw new Error(data.message || data.error);
      }
    } catch (error) {
      toast({ title: "Error", description: "Failed to update milestone", variant: "destructive" });
    }
  };

  const deleteThreshold = async (id: string) => {
    if (!accessToken) return;

    try {
      const res = await fetch("/api/v2/admin/campaign-milestone-tweets/thresholds", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ id }),
      });

      const data = await res.json();
      if (data.success) {
        setThresholds((prev) => prev.filter((t) => t.id !== id));
        toast({ title: "Success", description: "Milestone deleted" });
      } else {
        throw new Error(data.message || data.error);
      }
    } catch (error) {
      toast({ title: "Error", description: "Failed to delete milestone", variant: "destructive" });
    }
  };

  // Template handlers
  const saveTemplate = async () => {
    if (!accessToken || !editingTemplate) return;

    try {
      const res = await fetch("/api/v2/admin/campaign-milestone-tweets/templates", {
        method: editingTemplate.id ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify(editingTemplate),
      });

      const data = await res.json();
      if (data.success) {
        if (editingTemplate.id) {
          setTemplates((prev) => prev.map((t) => (t.id === data.data.id ? data.data : t)));
        } else {
          setTemplates((prev) => [...prev, data.data]);
        }
        setShowEditTemplate(false);
        setEditingTemplate(null);
        toast({ title: "Success", description: "Template saved" });
        // Refetch to get correct is_default state
        fetchData();
      } else {
        throw new Error(data.message || data.error);
      }
    } catch (error: any) {
      toast({ title: "Error", description: error.message || "Failed to save template", variant: "destructive" });
    }
  };

  const setDefaultTemplate = async (id: string) => {
    if (!accessToken) return;

    try {
      const res = await fetch("/api/v2/admin/campaign-milestone-tweets/templates", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ id, is_default: true }),
      });

      const data = await res.json();
      if (data.success) {
        setTemplates((prev) =>
          prev.map((t) => ({
            ...t,
            is_default: t.id === id,
          }))
        );
        toast({ title: "Success", description: "Default template updated" });
      } else {
        throw new Error(data.message || data.error);
      }
    } catch (error) {
      toast({ title: "Error", description: "Failed to update default template", variant: "destructive" });
    }
  };

  const deleteTemplate = async (id: string) => {
    if (!accessToken) return;

    try {
      const res = await fetch("/api/v2/admin/campaign-milestone-tweets/templates", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ id }),
      });

      const data = await res.json();
      if (data.success) {
        setTemplates((prev) => prev.filter((t) => t.id !== id));
        toast({ title: "Success", description: "Template deleted" });
        fetchData(); // Refetch to get new default
      } else {
        throw new Error(data.message || data.error);
      }
    } catch (error: any) {
      toast({ title: "Error", description: error.message || "Failed to delete template", variant: "destructive" });
    }
  };

  // History handlers
  const fetchHistory = async (page: number, status?: string, campaignId?: string) => {
    if (!accessToken) return;

    try {
      const statusParam = status && status !== "all" ? `&status=${status}` : "";
      const campaignParam = campaignId && campaignId !== "all" ? `&campaign_id=${campaignId}` : "";
      const res = await fetch(`/api/v2/admin/campaign-milestone-tweets/history?page=${page}&limit=10${statusParam}${campaignParam}`, {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
      });

      const data = await res.json();
      if (data.success) {
        setHistory(data.data.history);
        setHistoryPagination(data.data.pagination);
      }
    } catch (error) {
      toast({ title: "Error", description: "Failed to load history", variant: "destructive" });
    }
  };

  const retryTweet = async (id: string) => {
    if (!accessToken) return;

    try {
      const res = await fetch(`/api/v2/admin/campaign-milestone-tweets/retry/${id}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
      });

      const data = await res.json();
      if (data.success) {
        toast({ title: "Success", description: "Tweet retry initiated" });
        fetchHistory(historyPagination.page, historyStatus, selectedCampaignId);
      } else {
        throw new Error(data.message || data.error);
      }
    } catch (error: any) {
      toast({ title: "Error", description: error.message || "Failed to retry tweet", variant: "destructive" });
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "sent":
        return <Badge className="bg-green-500"><CheckCircle2 className="w-3 h-3 mr-1" />Sent</Badge>;
      case "failed":
        return <Badge variant="destructive"><XCircle className="w-3 h-3 mr-1" />Failed</Badge>;
      case "test_mode":
        return <Badge className="bg-yellow-500"><TestTube className="w-3 h-3 mr-1" />Test</Badge>;
      case "pending":
        return <Badge variant="secondary"><Clock className="w-3 h-3 mr-1" />Pending</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  // Get selected campaign info
  const selectedCampaign = campaigns.find((c) => c.id === selectedCampaignId);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i}>
              <CardHeader>
                <Skeleton className="h-6 w-32" />
                <Skeleton className="h-4 w-48" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-20 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Campaign Selector */}
      <Card className="border-2 border-purple-500/30 bg-purple-500/5">
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            <Megaphone className="h-6 w-6 text-purple-500" />
            Campaign Selection
          </CardTitle>
          <CardDescription>Select a campaign to manage milestone tweets</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-4">
            <Select
              value={selectedCampaignId}
              onValueChange={(value) => {
                setSelectedCampaignId(value);
                fetchHistory(1, historyStatus, value);
              }}
            >
              <SelectTrigger className="w-[350px]">
                <SelectValue placeholder="Select a campaign" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Campaigns</SelectItem>
                {campaigns.map((campaign) => (
                  <SelectItem key={campaign.id} value={campaign.id}>
                    {campaign.title} ({campaign.signature_count} signatures)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedCampaign && (
              <div className="text-sm text-muted-foreground">
                <span className="font-medium">{selectedCampaign.signature_count}</span> signatures
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Global Settings */}
      <Card className="border-2 hover:border-primary/50 transition-colors duration-200">
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            <Settings className="h-6 w-6 text-primary" />
            Global Settings
          </CardTitle>
          <CardDescription>Control the campaign milestone tweet system</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <Label className="text-base">Enable Milestone Tweets</Label>
              <p className="text-sm text-muted-foreground">Post tweets when signature milestones are reached</p>
            </div>
            <Switch
              checked={config?.enabled ?? false}
              onCheckedChange={(enabled) => updateConfig({ enabled })}
            />
          </div>

          <div className="flex items-center justify-between">
            <div>
              <Label className="text-base">Test Mode</Label>
              <p className="text-sm text-muted-foreground">Log tweets without posting to Twitter</p>
            </div>
            <Switch
              checked={config?.test_mode ?? true}
              onCheckedChange={(test_mode) => updateConfig({ test_mode })}
            />
          </div>

          {config?.enabled && !config?.test_mode && (
            <div className="flex items-center gap-2 p-3 bg-yellow-50 dark:bg-yellow-900/20 rounded-lg border border-yellow-200 dark:border-yellow-800">
              <AlertTriangle className="h-5 w-5 text-yellow-600" />
              <span className="text-sm text-yellow-700 dark:text-yellow-400">
                Production mode is active. Tweets will be posted to @dlogosxyz
              </span>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Milestone Thresholds */}
        <Card className="border-2 hover:border-primary/50 transition-colors duration-200">
          <CardHeader>
            <CardTitle className="flex items-center gap-3">
              <Target className="h-6 w-6 text-primary" />
              Signature Milestones
            </CardTitle>
            <CardDescription>Signature counts that trigger tweets</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {thresholds.map((threshold) => (
                <div
                  key={threshold.id}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-full border ${
                    threshold.enabled
                      ? "bg-primary/10 border-primary/30"
                      : "bg-muted border-muted-foreground/20 opacity-50"
                  }`}
                >
                  <span className="font-medium">{threshold.signature_count}</span>
                  <Switch
                    className="scale-75"
                    checked={threshold.enabled}
                    onCheckedChange={(enabled) => toggleThreshold(threshold.id, enabled)}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-5 w-5 hover:bg-destructive/20"
                    onClick={() => deleteThreshold(threshold.id)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              ))}
            </div>
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => setShowAddThreshold(true)}
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Milestone
            </Button>
          </CardContent>
        </Card>

        {/* Tweet Templates */}
        <Card className="border-2 hover:border-primary/50 transition-colors duration-200">
          <CardHeader>
            <CardTitle className="flex items-center gap-3">
              <FileText className="h-6 w-6 text-primary" />
              Tweet Templates
            </CardTitle>
            <CardDescription>Customizable tweet messages</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {templates.map((template) => (
              <div
                key={template.id}
                className={`p-3 rounded-lg border ${
                  template.is_default ? "border-primary bg-primary/5" : "border-border"
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{template.name}</span>
                    {template.is_default && (
                      <Badge variant="secondary" className="text-xs">
                        <Star className="h-3 w-3 mr-1" />
                        Default
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {!template.is_default && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        onClick={() => setDefaultTemplate(template.id)}
                        title="Set as default"
                      >
                        <Star className="h-3 w-3" />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => {
                        setEditingTemplate(template);
                        setShowEditTemplate(true);
                      }}
                    >
                      <Edit2 className="h-3 w-3" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 hover:bg-destructive/20"
                      onClick={() => deleteTemplate(template.id)}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground line-clamp-2">{template.template}</p>
              </div>
            ))}
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => {
                setEditingTemplate({ id: "", name: "", template: "", is_default: false, enabled: true, created_at: "", updated_at: "" });
                setShowEditTemplate(true);
              }}
            >
              <Plus className="h-4 w-4 mr-2" />
              Add Template
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Tweet History */}
      <Card className="border-2 hover:border-primary/50 transition-colors duration-200">
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            <History className="h-6 w-6 text-primary" />
            Tweet History
          </CardTitle>
          <CardDescription>Log of all campaign milestone tweet attempts</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between mb-4">
            <Select
              value={historyStatus}
              onValueChange={(value) => {
                setHistoryStatus(value);
                fetchHistory(1, value, selectedCampaignId);
              }}
            >
              <SelectTrigger className="w-[150px]">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="sent">Sent</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
                <SelectItem value="test_mode">Test Mode</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" onClick={() => fetchHistory(historyPagination.page, historyStatus, selectedCampaignId)}>
              <RefreshCw className="h-4 w-4 mr-2" />
              Refresh
            </Button>
          </div>

          {history.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              No tweet history yet
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Campaign</TableHead>
                    <TableHead>Milestone</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="text-sm">
                        {new Date(item.created_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {item.campaign?.hero_image_url && (
                            <img
                              src={item.campaign.hero_image_url}
                              alt=""
                              className="w-6 h-6 rounded-full object-cover"
                            />
                          )}
                          <span className="text-sm truncate max-w-[200px]">{item.campaign?.title || "Unknown"}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{item.milestone_threshold} signatures</Badge>
                      </TableCell>
                      <TableCell>{getStatusBadge(item.status)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => {
                              setViewingTweet(item);
                              setShowViewTweet(true);
                            }}
                          >
                            <Eye className="h-3 w-3" />
                          </Button>
                          {item.status === "failed" && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() => retryTweet(item.id)}
                            >
                              <RefreshCw className="h-3 w-3" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {historyPagination.totalPages > 1 && (
                <div className="flex items-center justify-between mt-4">
                  <span className="text-sm text-muted-foreground">
                    Page {historyPagination.page} of {historyPagination.totalPages}
                  </span>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={historyPagination.page === 1}
                      onClick={() => fetchHistory(historyPagination.page - 1, historyStatus, selectedCampaignId)}
                    >
                      Previous
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={historyPagination.page === historyPagination.totalPages}
                      onClick={() => fetchHistory(historyPagination.page + 1, historyStatus, selectedCampaignId)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Add Threshold Dialog */}
      <Dialog open={showAddThreshold} onOpenChange={setShowAddThreshold}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Signature Milestone</DialogTitle>
            <DialogDescription>Enter the signature count that should trigger a tweet</DialogDescription>
          </DialogHeader>
          <Input
            type="number"
            min="1"
            placeholder="e.g. 500"
            value={newThreshold}
            onChange={(e) => setNewThreshold(e.target.value)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddThreshold(false)}>
              Cancel
            </Button>
            <Button onClick={addThreshold}>Add</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Template Dialog */}
      <Dialog open={showEditTemplate} onOpenChange={setShowEditTemplate}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingTemplate?.id ? "Edit Template" : "New Template"}</DialogTitle>
            <DialogDescription>
              Use variables: {CAMPAIGN_TEMPLATE_VARIABLES.map((v) => v.variable).join(", ")}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Name</Label>
              <Input
                value={editingTemplate?.name || ""}
                onChange={(e) =>
                  setEditingTemplate((prev) => (prev ? { ...prev, name: e.target.value } : null))
                }
                placeholder="Template name"
              />
            </div>
            <div>
              <Label>Template ({(editingTemplate?.template || "").length}/280)</Label>
              <Textarea
                value={editingTemplate?.template || ""}
                onChange={(e) =>
                  setEditingTemplate((prev) => (prev ? { ...prev, template: e.target.value } : null))
                }
                placeholder="{{signature_count}} people have signed..."
                rows={4}
                maxLength={280}
              />
            </div>
            <div className="p-3 bg-muted rounded-lg">
              <p className="text-xs text-muted-foreground mb-2">Preview:</p>
              <p className="text-sm whitespace-pre-wrap">
                {(editingTemplate?.template || "")
                  .replace(/\{\{campaign_title\}\}/g, "Justice for Renee")
                  .replace(/\{\{signature_count\}\}/g, "500")
                  .replace(/\{\{link\}\}/g, "https://dlogos.xyz/campaigns/justice-for-renee")}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditTemplate(false)}>
              Cancel
            </Button>
            <Button onClick={saveTemplate}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Tweet Dialog */}
      <Dialog open={showViewTweet} onOpenChange={setShowViewTweet}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tweet Details</DialogTitle>
          </DialogHeader>
          {viewingTweet && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Status:</span>
                {getStatusBadge(viewingTweet.status)}
              </div>
              <div>
                <span className="text-sm text-muted-foreground">Campaign:</span>
                <p>{viewingTweet.campaign?.title || "Unknown"}</p>
              </div>
              <div>
                <span className="text-sm text-muted-foreground">Milestone:</span>
                <p>{viewingTweet.milestone_threshold} signatures</p>
              </div>
              <div>
                <span className="text-sm text-muted-foreground">Actual Count:</span>
                <p>{viewingTweet.signature_count} signatures</p>
              </div>
              <div>
                <span className="text-sm text-muted-foreground">Tweet Content:</span>
                <p className="p-3 bg-muted rounded-lg text-sm whitespace-pre-wrap">{viewingTweet.tweet_content}</p>
              </div>
              {viewingTweet.tweet_id && (
                <div>
                  <span className="text-sm text-muted-foreground">Tweet ID:</span>
                  <p className="font-mono text-xs">{viewingTweet.tweet_id}</p>
                </div>
              )}
              {viewingTweet.error_message && (
                <div>
                  <span className="text-sm text-muted-foreground">Error:</span>
                  <p className="text-red-500 text-sm">{viewingTweet.error_message}</p>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
