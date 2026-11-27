"use client";

import React, { useState } from "react";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Switch } from "@/components/ui/switch";
import {
  Plus,
  Edit,
  Trash2,
  Copy,
  Loader2,
  Mail,
  ChevronDown,
  ChevronUp,
  Info,
} from "lucide-react";
import { toast } from "sonner";
import { getFEAccessToken } from "@/utils/auth";
import {
  CampaignEmailTemplate,
  CampaignEmailTemplateFormData,
  EMAIL_TEMPLATE_VARIABLES,
} from "@/interfaces/campaignEmailTemplate";

interface PetitionEmailTemplatesManagerProps {
  campaignId: string;
  campaignTitle: string;
}

const fetcher = async (url: string) => {
  const token = await getFEAccessToken();
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Failed to fetch");
  const json = await res.json();
  return json.data;
};

const triggerTypeLabels: Record<CampaignEmailTemplate["trigger_type"], string> = {
  signature: "On Signature",
  milestone: "Milestone",
  manual: "Manual Send",
};

const triggerTypeColors: Record<CampaignEmailTemplate["trigger_type"], string> = {
  signature: "bg-green-500/10 text-green-600 border-green-500/20",
  milestone: "bg-purple-500/10 text-purple-600 border-purple-500/20",
  manual: "bg-blue-500/10 text-blue-600 border-blue-500/20",
};

export function PetitionEmailTemplatesManager({
  campaignId,
  campaignTitle,
}: PetitionEmailTemplatesManagerProps) {
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<CampaignEmailTemplate | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Form state
  const [formData, setFormData] = useState<CampaignEmailTemplateFormData>({
    name: "",
    subject: "",
    html_template: "",
    trigger_type: "signature",
    is_active: true,
  });

  const {
    data: templates,
    error,
    isLoading,
    mutate,
  } = useSWR<CampaignEmailTemplate[]>(
    `/api/v2/admin/petitions/${campaignId}/email-templates`,
    fetcher
  );

  const resetForm = () => {
    setFormData({
      name: "",
      subject: "",
      html_template: "",
      trigger_type: "signature",
      is_active: true,
    });
    setEditingTemplate(null);
  };

  const handleOpenCreate = () => {
    resetForm();
    setIsEditorOpen(true);
  };

  const handleOpenEdit = (template: CampaignEmailTemplate) => {
    setEditingTemplate(template);
    setFormData({
      name: template.name,
      subject: template.subject,
      html_template: template.html_template,
      trigger_type: template.trigger_type,
      is_active: template.is_active,
    });
    setIsEditorOpen(true);
  };

  const handleClose = () => {
    setIsEditorOpen(false);
    resetForm();
  };

  const handleSubmit = async () => {
    if (!formData.name.trim()) {
      toast.error("Template name is required");
      return;
    }
    if (!formData.subject.trim()) {
      toast.error("Email subject is required");
      return;
    }
    if (!formData.html_template.trim()) {
      toast.error("Email template content is required");
      return;
    }

    setIsSubmitting(true);

    try {
      const token = await getFEAccessToken();
      const url = editingTemplate
        ? `/api/v2/admin/petitions/${campaignId}/email-templates/${editingTemplate.id}`
        : `/api/v2/admin/petitions/${campaignId}/email-templates`;

      const res = await fetch(url, {
        method: editingTemplate ? "PUT" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(formData),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to save template");
      }

      toast.success(editingTemplate ? "Template updated" : "Template created");
      mutate();
      handleClose();
    } catch (error) {
      console.error("Error saving template:", error);
      toast.error(error instanceof Error ? error.message : "Failed to save template");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (template: CampaignEmailTemplate) => {
    if (!confirm(`Delete template "${template.name}"?`)) return;

    try {
      const token = await getFEAccessToken();
      const res = await fetch(
        `/api/v2/admin/petitions/${campaignId}/email-templates/${template.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        }
      );

      if (!res.ok) throw new Error("Failed to delete");

      toast.success("Template deleted");
      mutate();
    } catch (error) {
      console.error("Error deleting template:", error);
      toast.error("Failed to delete template");
    }
  };

  const handleToggleActive = async (template: CampaignEmailTemplate) => {
    try {
      const token = await getFEAccessToken();
      const res = await fetch(
        `/api/v2/admin/petitions/${campaignId}/email-templates/${template.id}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ is_active: !template.is_active }),
        }
      );

      if (!res.ok) throw new Error("Failed to update");

      toast.success(template.is_active ? "Template deactivated" : "Template activated");
      mutate();
    } catch (error) {
      console.error("Error toggling template:", error);
      toast.error("Failed to update template");
    }
  };

  const copyVariable = (variable: string) => {
    navigator.clipboard.writeText(variable);
    toast.success(`Copied ${variable}`);
  };

  if (error) {
    return (
      <div className="text-center py-8">
        <p className="text-red-500 mb-4">Failed to load email templates</p>
        <Button onClick={() => mutate()}>Retry</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
            Email Templates
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Configure automated emails for {campaignTitle}
          </p>
        </div>
        <Button onClick={handleOpenCreate} size="sm" className="gap-2">
          <Plus className="w-4 h-4" />
          New Template
        </Button>
      </div>

      {/* Template Variables Reference */}
      <Card className="bg-gray-50 dark:bg-gray-900/50">
        <CardHeader className="py-3">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Info className="w-4 h-4" />
            Available Template Variables
          </CardTitle>
        </CardHeader>
        <CardContent className="py-3 pt-0">
          <div className="flex flex-wrap gap-2">
            {EMAIL_TEMPLATE_VARIABLES.map(({ variable, description }) => (
              <TooltipProvider key={variable}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      onClick={() => copyVariable(variable)}
                      className="px-2 py-1 text-xs font-mono bg-white dark:bg-gray-800 border rounded hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                    >
                      {variable}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>{description}</p>
                    <p className="text-xs text-gray-400">Click to copy</p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Templates List */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        </div>
      ) : templates && templates.length > 0 ? (
        <div className="space-y-3">
          {templates.map((template) => (
            <Card key={template.id}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-2">
                      <h4 className="font-medium text-gray-900 dark:text-white">
                        {template.name}
                      </h4>
                      <Badge
                        variant="outline"
                        className={triggerTypeColors[template.trigger_type]}
                      >
                        {triggerTypeLabels[template.trigger_type]}
                      </Badge>
                      {template.is_active ? (
                        <Badge variant="default" className="bg-green-600">
                          Active
                        </Badge>
                      ) : (
                        <Badge variant="secondary">Inactive</Badge>
                      )}
                    </div>
                    <p className="text-sm text-gray-500 dark:text-gray-400 mb-2">
                      Subject: {template.subject}
                    </p>

                    {/* Expandable preview */}
                    <button
                      onClick={() =>
                        setExpandedId(expandedId === template.id ? null : template.id)
                      }
                      className="text-sm text-blue-600 hover:text-blue-700 flex items-center gap-1"
                    >
                      {expandedId === template.id ? (
                        <>
                          <ChevronUp className="w-4 h-4" />
                          Hide preview
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-4 h-4" />
                          Show preview
                        </>
                      )}
                    </button>

                    {expandedId === template.id && (
                      <div className="mt-3 p-4 bg-gray-50 dark:bg-gray-900/50 rounded-lg border">
                        <pre className="text-xs whitespace-pre-wrap overflow-x-auto max-h-64 overflow-y-auto">
                          {template.html_template}
                        </pre>
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2">
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenEdit(template)}
                          >
                            <Edit className="w-4 h-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Edit template</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>

                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleToggleActive(template)}
                          >
                            {template.is_active ? (
                              <span className="text-yellow-600">Deactivate</span>
                            ) : (
                              <span className="text-green-600">Activate</span>
                            )}
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {template.is_active ? "Deactivate" : "Activate"} template
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>

                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDelete(template)}
                            className="text-red-600 hover:text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Delete template</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="py-12 text-center">
            <Mail className="w-12 h-12 mx-auto mb-4 text-gray-400" />
            <p className="text-gray-500 dark:text-gray-400 mb-4">
              No email templates configured yet
            </p>
            <Button onClick={handleOpenCreate}>
              <Plus className="w-4 h-4 mr-2" />
              Create First Template
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Editor Dialog */}
      <Dialog open={isEditorOpen} onOpenChange={(open) => !open && handleClose()}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingTemplate ? "Edit Email Template" : "Create Email Template"}
            </DialogTitle>
            <DialogDescription>
              Configure the email content and when it should be sent.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="name">Template Name *</Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  placeholder="Welcome Email"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="trigger_type">Trigger Type</Label>
                <Select
                  value={formData.trigger_type}
                  onValueChange={(v) =>
                    setFormData({
                      ...formData,
                      trigger_type: v as CampaignEmailTemplate["trigger_type"],
                    })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="signature">On Signature</SelectItem>
                    <SelectItem value="milestone">Milestone</SelectItem>
                    <SelectItem value="manual">Manual Send</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="subject">Email Subject *</Label>
              <Input
                id="subject"
                value={formData.subject}
                onChange={(e) =>
                  setFormData({ ...formData, subject: e.target.value })
                }
                placeholder="Thank you for signing, {{firstName}}!"
              />
              <p className="text-xs text-gray-500">
                You can use template variables in the subject line
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="html_template">HTML Template *</Label>
              <Textarea
                id="html_template"
                value={formData.html_template}
                onChange={(e) =>
                  setFormData({ ...formData, html_template: e.target.value })
                }
                placeholder="<html>...</html>"
                rows={15}
                className="font-mono text-sm"
              />
              <p className="text-xs text-gray-500">
                Full HTML email template. Use variables like {"{{firstName}}"} which will be replaced at send time.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <Switch
                id="is_active"
                checked={formData.is_active}
                onCheckedChange={(checked) =>
                  setFormData({ ...formData, is_active: checked })
                }
              />
              <Label htmlFor="is_active">Active</Label>
              <p className="text-xs text-gray-500">
                Only one template per trigger type can be active at a time
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={handleClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button onClick={handleSubmit} disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {editingTemplate ? "Save Changes" : "Create Template"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
