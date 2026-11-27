/**
 * Infographic Generator Admin Component
 *
 * Allows admins to generate infographics for podcast nominations
 * with customizable templates, themes, and settings.
 * Shows preview after generation and history of past infographics.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Loader2,
  Download,
  Image as ImageIcon,
  Palette,
  LayoutGrid,
  Settings,
  Clock,
  RefreshCw,
  ExternalLink,
  Figma,
  Link,
  Bug,
  Users,
  Search,
  X
} from 'lucide-react';
import { toast } from '@/components/ui/use-toast';
import { useAccessToken } from '@/hooks/useAccessToken';
import { Profile } from '@/interfaces/petition';

interface InfographicGeneratorProps {
  podcastId: string;
  podcastName: string;
}

interface GeneratedInfographic {
  id: string;
  template: string;
  theme: string;
  asset_url: string;
  width: number;
  height: number;
  created_at: string;
  config: {
    title?: string;
    subtitle?: string;
    maxNominees?: number;
  };
}

type TemplateName = 'leaderboard' | 'podium' | 'grid' | 'bento' | 'minimal' | 'social-story' | 'twitter-card' | 'og-image';
type ThemeName = 'gold' | 'violet' | 'light' | 'dark';

const TEMPLATES: { id: TemplateName; name: string; description: string; icon: string; dimensions: string; bestFor: string[] }[] = [
  { id: 'leaderboard', name: 'Leaderboard', description: 'Championship horizontal row', icon: '🏆', dimensions: '1920x1080', bestFor: ['Twitter/X', 'Blog headers'] },
  { id: 'podium', name: 'Podium', description: 'Award ceremony podium', icon: '🥇', dimensions: '1920x1080', bestFor: ['Winners', 'Social'] },
  { id: 'grid', name: 'Grid', description: 'Premium glass cards', icon: '⊞', dimensions: '1920x1080', bestFor: ['All nominees', 'Breakdowns'] },
  { id: 'bento', name: 'Bento', description: 'Apple-style modules', icon: '📱', dimensions: '1920x1080', bestFor: ['LinkedIn', 'Websites'] },
  { id: 'minimal', name: 'Minimal', description: 'Clean editorial', icon: '✨', dimensions: '1920x1080', bestFor: ['Email', 'OG images'] },
  { id: 'social-story', name: 'Spotlight', description: 'Cinematic gradient', icon: '🔦', dimensions: '1920x1080', bestFor: ['Social', 'Hero images'] },
  { id: 'twitter-card', name: 'Cards', description: 'Floating depth cards', icon: '🃏', dimensions: '1920x1080', bestFor: ['Twitter/X', 'Sharing'] },
  { id: 'og-image', name: 'Editorial', description: 'Magazine layout', icon: '📰', dimensions: '1920x1080', bestFor: ['Link previews', 'SEO'] },
];

const THEMES: { id: ThemeName; name: string; colors: { bg: string; accent: string } }[] = [
  { id: 'gold', name: 'Gold Championship', colors: { bg: '#1A1A1A', accent: '#FFCC5F' } },
  { id: 'violet', name: 'Violet Brand', colors: { bg: '#272630', accent: '#826BFF' } },
  { id: 'light', name: 'Light Clean', colors: { bg: '#FFFFFF', accent: '#826BFF' } },
  { id: 'dark', name: 'Dark Minimal', colors: { bg: '#0A0A0A', accent: '#FFFFFF' } },
];

type InfographicType = 'nominees' | 'topics';

export function InfographicGenerator({ podcastId, podcastName }: InfographicGeneratorProps) {
  const { accessToken } = useAccessToken();
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);

  // History state
  const [history, setHistory] = useState<GeneratedInfographic[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Config state
  const [template, setTemplate] = useState<TemplateName>('leaderboard');
  const [theme, setTheme] = useState<ThemeName>('gold');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [maxNominees, setMaxNominees] = useState(5);
  const [showStats, setShowStats] = useState(true);
  const [showBranding, setShowBranding] = useState(true);

  // Figma template state
  const [useFigmaTemplate, setUseFigmaTemplate] = useState(false);
  const [figmaUrl, setFigmaUrl] = useState('');
  const [debugMode, setDebugMode] = useState(false);
  const [templateIds, setTemplateIds] = useState<any[] | null>(null);

  // Infographic type (nominees vs topics) - only for Figma templates
  const [infographicType, setInfographicType] = useState<InfographicType>('nominees');
  const [topicsFigmaUrl, setTopicsFigmaUrl] = useState('https://www.figma.com/design/bPzWSFXgjInPm3JkdcETDq/Marketing-Assets?node-id=216-185&t=DZs6kw8xKOk6yLng-4');
  const [maxTopics, setMaxTopics] = useState(5);

  // Speaker selection for topics mode
  const [speakerSearchQuery, setSpeakerSearchQuery] = useState('');
  const [speakerSuggestions, setSpeakerSuggestions] = useState<Profile[]>([]);
  const [loadingSpeakers, setLoadingSpeakers] = useState(false);
  const [speakerDropdownOpen, setSpeakerDropdownOpen] = useState(false);
  const [selectedSpeaker, setSelectedSpeaker] = useState<{
    id: string;
    x_handle: string;
    first_name?: string;
    last_name?: string;
    image_url?: string;
  } | null>(null);
  const speakerDropdownRef = useRef<HTMLDivElement>(null);

  // Nomination lookup for topics (use xHandle since nominations are aggregated from signatures)
  const [nominationXHandle, setNominationXHandle] = useState<string | null>(null);
  const [loadingNomination, setLoadingNomination] = useState(false);
  const [topicsCount, setTopicsCount] = useState<number | null>(null);
  const [signaturesCount, setSignaturesCount] = useState<number | null>(null);

  // Load saved Figma URLs from localStorage
  useEffect(() => {
    const savedUrl = localStorage.getItem(`figma-url-${podcastId}`);
    if (savedUrl) {
      setFigmaUrl(savedUrl);
    }
    const savedTopicsUrl = localStorage.getItem(`figma-topics-url-${podcastId}`);
    if (savedTopicsUrl) {
      setTopicsFigmaUrl(savedTopicsUrl);
    }
  }, [podcastId]);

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
        if (speakerSearchQuery.startsWith('@')) {
          queryParams.append('x_handle', speakerSearchQuery);
        } else {
          queryParams.append('name', speakerSearchQuery);
        }

        const response = await fetch(`/api/v2/profiles/search?${queryParams.toString()}`);
        const result = await response.json();

        if (result.success && result.data) {
          setSpeakerSuggestions(result.data);
        }
      } catch (error) {
        console.error('Error fetching speaker suggestions:', error);
      } finally {
        setLoadingSpeakers(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [speakerSearchQuery]);

  // Look up nomination when speaker is selected
  useEffect(() => {
    if (!selectedSpeaker || !podcastId) {
      setNominationXHandle(null);
      setTopicsCount(null);
      setSignaturesCount(null);
      return;
    }

    const lookupNomination = async () => {
      setLoadingNomination(true);
      try {
        const handle = selectedSpeaker.x_handle.replace(/^@/, '').toLowerCase();
        // Use the nominations API with x_handle query param (nominations are aggregated from nomination_signatures)
        const response = await fetch(
          `/api/v2/podcasts/${podcastId}/nominations?x_handle=@${handle}&limit=1`
        );
        const result = await response.json();

        // Response has { nominations: [...], pagination: {...} }
        if (result.success && result.data?.nominations?.length > 0) {
          const nomination = result.data.nominations[0];
          setNominationXHandle(nomination.x_handle);
          setSignaturesCount(nomination.signatures_count || nomination.votes_count || 0);

          // Also fetch topics count by speaker_x_handle
          const topicsResponse = await fetch(
            `/api/v2/topics?podcast_id=${podcastId}&speaker_x_handle=@${handle}&limit=1`
          );
          const topicsResult = await topicsResponse.json();
          if (topicsResult.success) {
            setTopicsCount(topicsResult.data?.pagination?.total_count || 0);
          }
        } else {
          setNominationXHandle(null);
          setTopicsCount(null);
          setSignaturesCount(null);
          toast({
            title: 'Nomination not found',
            description: `No nomination found for ${selectedSpeaker.x_handle} on this podcast`,
            variant: 'destructive',
          });
        }
      } catch (error) {
        console.error('Error looking up nomination:', error);
        setNominationXHandle(null);
        setTopicsCount(null);
        setSignaturesCount(null);
      } finally {
        setLoadingNomination(false);
      }
    };

    lookupNomination();
  }, [selectedSpeaker, podcastId]);

  // Click outside to close speaker dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (speakerDropdownRef.current && !speakerDropdownRef.current.contains(event.target as Node)) {
        setSpeakerDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSpeakerSelect = (speaker: Profile) => {
    if (!speaker.x_handle) {
      toast({
        title: 'Invalid Speaker',
        description: 'Selected speaker must have an X handle',
        variant: 'destructive',
      });
      return;
    }

    setSelectedSpeaker({
      id: speaker.id,
      x_handle: speaker.x_handle,
      first_name: speaker.first_name || undefined,
      last_name: speaker.last_name || undefined,
      image_url: speaker.image_url || undefined,
    });
    setSpeakerDropdownOpen(false);
    setSpeakerSearchQuery('');
  };

  const handleClearSpeaker = () => {
    setSelectedSpeaker(null);
    setSpeakerSearchQuery('');
    setNominationXHandle(null);
    setTopicsCount(null);
    setSignaturesCount(null);
  };

  // Fetch history
  const fetchHistory = useCallback(async () => {
    if (!accessToken) return;
    setLoadingHistory(true);
    try {
      const response = await fetch(
        `/api/v2/podcasts/${podcastId}/infographic?history=true`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      );
      const data = await response.json();
      if (data.success) {
        setHistory(data.data.infographics || []);
      }
    } catch (error) {
      console.error('Failed to fetch history:', error);
    } finally {
      setLoadingHistory(false);
    }
  }, [podcastId, accessToken]);

  // Fetch history on mount
  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const handleGenerate = async () => {
    if (!accessToken) {
      toast({
        title: 'Authentication required',
        description: 'Please sign in to generate infographics',
        variant: 'destructive',
      });
      return;
    }

    // Validate Figma URL if using Figma template
    if (useFigmaTemplate) {
      const urlToValidate = infographicType === 'topics' ? topicsFigmaUrl : figmaUrl;
      if (!urlToValidate) {
        toast({
          title: 'Figma URL required',
          description: 'Please enter a Figma frame URL',
          variant: 'destructive',
        });
        return;
      }
      if (!urlToValidate.includes('figma.com')) {
        toast({
          title: 'Invalid Figma URL',
          description: 'Please enter a valid Figma URL',
          variant: 'destructive',
        });
        return;
      }
      if (!urlToValidate.includes('node-id')) {
        toast({
          title: 'Missing node ID',
          description: 'Select a frame in Figma and copy the link (must include node-id)',
          variant: 'destructive',
        });
        return;
      }
    }

    setIsGenerating(true);
    setGeneratedUrl(null);
    setTemplateIds(null);

    try {
      let response: Response;

      if (useFigmaTemplate) {
        if (infographicType === 'topics') {
          // Validate nomination is selected
          if (!nominationXHandle) {
            toast({
              title: 'No nomination selected',
              description: 'Please select a speaker with a valid nomination',
              variant: 'destructive',
            });
            setIsGenerating(false);
            return;
          }

          // Use Figma topics template endpoint
          response = await fetch(`/api/v2/podcasts/${podcastId}/infographic-figma-topics`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({
              figmaUrl: topicsFigmaUrl,
              xHandle: nominationXHandle,
              title: title || undefined,
              subtitle: subtitle || undefined,
              maxTopics,
              debug: debugMode,
            }),
          });
        } else {
          // Use Figma nominees template endpoint
          response = await fetch(`/api/v2/podcasts/${podcastId}/infographic-figma`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({
              figmaUrl,
              title: title || undefined,
              subtitle: subtitle || undefined,
              maxNominees,
              debug: debugMode,
            }),
          });
        }
      } else {
        // Use standard template endpoint
        response = await fetch(`/api/v2/podcasts/${podcastId}/infographic`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            template,
            theme,
            title: title || undefined,
            subtitle: subtitle || undefined,
            maxNominees,
            showStats,
            showBranding,
          }),
        });
      }

      const data = await response.json();

      if (data.success) {
        // Debug mode - show text fields from Figma
        if (data.data?.debug) {
          const fields = data.data.textFields || data.data.templateIds || [];
          setTemplateIds(fields);
          toast({
            title: 'Debug: Text Fields Found',
            description: `Found ${fields.length} text fields in Figma frame`,
          });
          return;
        }

        // Normal mode - show generated image
        if (data.data?.url) {
          setGeneratedUrl(data.data.url);
          toast({
            title: 'Infographic generated!',
            description: `${data.data.dimensions.width}x${data.data.dimensions.height}px`,
          });

          // Save successful Figma URL to localStorage
          if (useFigmaTemplate) {
            if (infographicType === 'topics' && topicsFigmaUrl) {
              localStorage.setItem(`figma-topics-url-${podcastId}`, topicsFigmaUrl);
            } else if (figmaUrl) {
              localStorage.setItem(`figma-url-${podcastId}`, figmaUrl);
            }
          }

          // Refresh history to include new infographic
          fetchHistory();
        }
      } else {
        throw new Error(data.message || data.error || 'Generation failed');
      }
    } catch (error) {
      console.error('Generation error:', error);
      toast({
        title: 'Generation failed',
        description: error instanceof Error ? error.message : 'Unknown error',
        variant: 'destructive',
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = (url: string, templateName: string) => {
    const link = document.createElement('a');
    link.href = url;
    link.download = `${podcastName.toLowerCase().replace(/\s+/g, '-')}-${templateName}.png`;
    link.click();
  };

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ImageIcon className="w-5 h-5" />
          Generate Infographic
        </CardTitle>
        <CardDescription>
          Create shareable graphics for {podcastName}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Mode Toggle: Code Templates vs Figma Templates */}
        <div className="flex items-center justify-between p-4 rounded-lg border bg-muted/30">
          <div className="flex items-center gap-3">
            <Figma className="w-5 h-5 text-muted-foreground" />
            <div>
              <Label htmlFor="useFigma" className="font-medium">
                Use Figma Template
              </Label>
              <p className="text-xs text-muted-foreground">
                Generate from your custom Figma design
              </p>
            </div>
          </div>
          <Switch
            id="useFigma"
            checked={useFigmaTemplate}
            onCheckedChange={setUseFigmaTemplate}
          />
        </div>

        {/* Figma Template Config */}
        {useFigmaTemplate && (
          <div className="space-y-4 p-4 rounded-lg border border-dashed">
            {/* Infographic Type Toggle */}
            <div className="space-y-2">
              <Label className="text-sm font-medium">Infographic Type</Label>
              <div className="flex gap-2">
                <button
                  onClick={() => setInfographicType('nominees')}
                  className={`flex-1 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                    infographicType === 'nominees'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground hover:bg-muted/80'
                  }`}
                >
                  Guest Nominees
                </button>
                <button
                  onClick={() => setInfographicType('topics')}
                  className={`flex-1 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                    infographicType === 'topics'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground hover:bg-muted/80'
                  }`}
                >
                  Topics / Questions
                </button>
              </div>
            </div>

            {/* Figma URL - conditional based on type */}
            {infographicType === 'nominees' ? (
              <div className="space-y-2">
                <Label htmlFor="figmaUrl" className="flex items-center gap-2">
                  <Link className="w-4 h-4" />
                  Nominees Figma Frame URL
                </Label>
                <Input
                  id="figmaUrl"
                  placeholder="https://www.figma.com/design/xxx/File?node-id=1-2"
                  value={figmaUrl}
                  onChange={(e) => setFigmaUrl(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Select a frame in Figma, right-click, and choose &quot;Copy link to selection&quot;
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Speaker Selection for Topics */}
                <div className="space-y-2 relative" ref={speakerDropdownRef}>
                  <Label className="flex items-center gap-2">
                    <Users className="w-4 h-4" />
                    Select Speaker <span className="text-destructive">*</span>
                  </Label>
                  {selectedSpeaker ? (
                    <div className="flex items-center gap-3 p-3 border rounded-md bg-muted/50">
                      <Avatar className="h-10 w-10">
                        <AvatarImage src={selectedSpeaker.image_url} alt={selectedSpeaker.x_handle} />
                        <AvatarFallback>
                          <Users className="h-5 w-5" />
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1">
                        <div className="font-medium text-sm">
                          {selectedSpeaker.first_name && selectedSpeaker.last_name
                            ? `${selectedSpeaker.first_name} ${selectedSpeaker.last_name}`
                            : selectedSpeaker.x_handle}
                        </div>
                        <div className="text-xs text-muted-foreground">{selectedSpeaker.x_handle}</div>
                      </div>
                      {loadingNomination ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : nominationXHandle ? (
                        <Badge variant="secondary" className="text-xs">
                          {topicsCount !== null ? `${topicsCount} topics` : signaturesCount ? `${signaturesCount} votes` : 'Found'}
                        </Badge>
                      ) : (
                        <Badge variant="destructive" className="text-xs">No nomination</Badge>
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleClearSpeaker}
                        className="h-8 w-8 p-0"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          placeholder="Search by name or @handle..."
                          value={speakerSearchQuery}
                          onChange={(e) => {
                            setSpeakerSearchQuery(e.target.value);
                            setSpeakerDropdownOpen(true);
                          }}
                          onFocus={() => setSpeakerDropdownOpen(true)}
                          className="pl-9"
                        />
                        {loadingSpeakers && (
                          <div className="absolute right-3 top-1/2 -translate-y-1/2">
                            <Loader2 className="h-4 w-4 animate-spin text-primary" />
                          </div>
                        )}
                      </div>
                      {speakerDropdownOpen && speakerSearchQuery && (
                        <div className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-md max-h-[300px] overflow-auto">
                          {loadingSpeakers ? (
                            <div className="p-4 flex items-center justify-center">
                              <Loader2 className="h-5 w-5 animate-spin text-primary" />
                            </div>
                          ) : speakerSuggestions.length === 0 ? (
                            <div className="p-4 text-sm text-muted-foreground text-center">
                              No speakers found
                            </div>
                          ) : null}
                          {!loadingSpeakers && speakerSuggestions.map((speaker) => (
                            <button
                              key={speaker.id}
                              onClick={() => handleSpeakerSelect(speaker)}
                              className="w-full flex items-center gap-3 p-3 hover:bg-accent transition-colors text-left"
                            >
                              <Avatar className="h-8 w-8">
                                <AvatarImage src={speaker.image_url || undefined} alt={speaker.x_handle || 'Speaker'} />
                                <AvatarFallback>
                                  <Users className="h-4 w-4" />
                                </AvatarFallback>
                              </Avatar>
                              <div className="flex-1 min-w-0">
                                <div className="font-medium text-sm truncate">
                                  {speaker.first_name && speaker.last_name
                                    ? `${speaker.first_name} ${speaker.last_name}`
                                    : speaker.x_handle || 'Unknown'}
                                </div>
                                {speaker.x_handle && (
                                  <div className="text-xs text-muted-foreground truncate">
                                    {speaker.x_handle}
                                  </div>
                                )}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Topics Figma URL */}
                <div className="space-y-2">
                  <Label htmlFor="topicsFigmaUrl" className="flex items-center gap-2">
                    <Link className="w-4 h-4" />
                    Topics Figma Frame URL
                  </Label>
                  <Input
                    id="topicsFigmaUrl"
                    placeholder="https://www.figma.com/design/xxx/File?node-id=216-185"
                    value={topicsFigmaUrl}
                    onChange={(e) => setTopicsFigmaUrl(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    Figma layers: title, subtitle, nom-name, nom-avatar, pod-image, topic-1 through topic-5
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bug className="w-4 h-4 text-muted-foreground" />
                <Label htmlFor="debugMode" className="text-sm">
                  Debug Mode
                </Label>
              </div>
              <Switch
                id="debugMode"
                checked={debugMode}
                onCheckedChange={setDebugMode}
              />
            </div>
            {debugMode && (
              <p className="text-xs text-muted-foreground">
                Debug mode will show all layer IDs found in the template instead of generating an image.
              </p>
            )}

            {/* Debug Output: Template IDs */}
            {templateIds && (
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">
                  Found {templateIds.length} text fields in Figma:
                </Label>
                <div className="max-h-60 overflow-y-auto p-2 bg-black/5 rounded text-xs font-mono space-y-1">
                  {templateIds.map((field: any, i: number) => (
                    <div key={i} className="flex justify-between py-0.5 border-b border-border/30 last:border-0">
                      <span className="font-medium">{typeof field === 'string' ? field : field.name}</span>
                      {typeof field === 'object' && field.currentText && (
                        <span className="text-muted-foreground truncate max-w-[150px]">&quot;{field.currentText}&quot;</span>
                      )}
                    </div>
                  ))}
                </div>
                <div className="text-xs text-muted-foreground space-y-1">
                  <p className="font-medium">Expected layer names:</p>
                  <div className="flex flex-wrap gap-1">
                    {infographicType === 'nominees'
                      ? ['title', 'subtitle', 'nominee-1-name', 'nominee-1-handle', 'nominee-1-votes', 'stats-nominees', 'stats-votes'].map(name => (
                          <code key={name} className="bg-muted px-1 rounded">{name}</code>
                        ))
                      : ['title', 'subtitle', 'nom-name', 'nom-avatar', 'pod-image', 'topic-1', 'topic-2', 'topic-3', 'topic-4', 'topic-5'].map(name => (
                          <code key={name} className="bg-muted px-1 rounded">{name}</code>
                        ))
                    }
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Template Selection (hidden when using Figma) */}
        {!useFigmaTemplate && (
        <>
        <div className="space-y-3">
          <Label className="flex items-center gap-2">
            <LayoutGrid className="w-4 h-4" />
            Template
          </Label>
          <div className="grid grid-cols-4 gap-2">
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                onClick={() => setTemplate(t.id)}
                className={`p-3 rounded-lg border text-center transition-all relative ${
                  template === t.id
                    ? 'border-primary bg-primary/10 ring-2 ring-primary/20'
                    : 'border-border hover:border-primary/50'
                }`}
              >
                <div className="text-2xl mb-1">{t.icon}</div>
                <div className="text-xs font-medium">{t.name}</div>
              </button>
            ))}
          </div>
          {/* Template info */}
          <div className="text-xs text-muted-foreground flex items-center gap-3">
            <span>{TEMPLATES.find(t => t.id === template)?.description}</span>
            <span className="text-muted-foreground/50">•</span>
            <span>{TEMPLATES.find(t => t.id === template)?.dimensions}</span>
          </div>
        </div>

        {/* Template Preview */}
        <div className="space-y-3">
          <Label className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4" />
            Preview
          </Label>
          <div className="rounded-lg border overflow-hidden bg-muted/30">
            <img
              src={`/api/v2/infographic-preview?template=${template}&theme=${theme}`}
              alt={`${template} template preview`}
              className="w-full h-auto"
              key={`${template}-${theme}`}
            />
          </div>
          <div className="flex flex-wrap gap-1">
            {TEMPLATES.find(t => t.id === template)?.bestFor.map((use) => (
              <Badge key={use} variant="secondary" className="text-[10px]">
                {use}
              </Badge>
            ))}
          </div>
        </div>

        {/* Theme Selection */}
        <div className="space-y-3">
          <Label className="flex items-center gap-2">
            <Palette className="w-4 h-4" />
            Theme
          </Label>
          <div className="grid grid-cols-4 gap-2">
            {THEMES.map((t) => (
              <button
                key={t.id}
                onClick={() => setTheme(t.id)}
                className={`p-3 rounded-lg border transition-all ${
                  theme === t.id
                    ? 'ring-2 ring-primary/20'
                    : 'hover:border-primary/50'
                }`}
                style={{
                  backgroundColor: t.colors.bg,
                  borderColor: theme === t.id ? t.colors.accent : undefined,
                }}
              >
                <div
                  className="w-full h-2 rounded-full mb-2"
                  style={{ backgroundColor: t.colors.accent }}
                />
                <div
                  className="text-xs font-medium"
                  style={{ color: t.id === 'light' ? '#000' : '#fff' }}
                >
                  {t.name}
                </div>
              </button>
            ))}
          </div>
        </div>
        </>
        )}

        {/* Customization */}
        <div className="space-y-4">
          <Label className="flex items-center gap-2">
            <Settings className="w-4 h-4" />
            Customize
          </Label>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="title" className="text-xs text-muted-foreground">
                Custom Title (optional)
              </Label>
              <Input
                id="title"
                placeholder={useFigmaTemplate && infographicType === 'topics' ? 'Top topics and questions' : '🏆 Top Nominated Guests'}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="subtitle" className="text-xs text-muted-foreground">
                Custom Subtitle (optional)
              </Label>
              <Input
                id="subtitle"
                placeholder={podcastName}
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
              />
            </div>
          </div>

          <div className={`grid gap-4 ${useFigmaTemplate ? 'grid-cols-1' : 'grid-cols-3'}`}>
            <div className="space-y-2">
              <Label htmlFor="maxItems" className="text-xs text-muted-foreground">
                {useFigmaTemplate && infographicType === 'topics' ? 'Max Topics' : 'Max Nominees'}
              </Label>
              <Select
                value={useFigmaTemplate && infographicType === 'topics' ? maxTopics.toString() : maxNominees.toString()}
                onValueChange={(v) => {
                  if (useFigmaTemplate && infographicType === 'topics') {
                    setMaxTopics(parseInt(v));
                  } else {
                    setMaxNominees(parseInt(v));
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[3, 4, 5, 6, 7, 8].map((n) => (
                    <SelectItem key={n} value={n.toString()}>
                      {n} {useFigmaTemplate && infographicType === 'topics' ? 'topics' : 'nominees'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {!useFigmaTemplate && (
            <>
            <div className="flex items-center justify-between space-x-2 pt-6">
              <Label htmlFor="showStats" className="text-xs">Show Stats</Label>
              <Switch
                id="showStats"
                checked={showStats}
                onCheckedChange={setShowStats}
              />
            </div>

            <div className="flex items-center justify-between space-x-2 pt-6">
              <Label htmlFor="showBranding" className="text-xs">Branding</Label>
              <Switch
                id="showBranding"
                checked={showBranding}
                onCheckedChange={setShowBranding}
              />
            </div>
            </>
            )}
          </div>
        </div>

        {/* Generate Button */}
        <div className="flex gap-3">
          <Button
            onClick={handleGenerate}
            disabled={isGenerating}
            className="flex-1"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Generating...
              </>
            ) : (
              <>
                <ImageIcon className="w-4 h-4 mr-2" />
                Generate Infographic
              </>
            )}
          </Button>

          {generatedUrl && (
            <Button variant="outline" onClick={() => handleDownload(generatedUrl, template)}>
              <Download className="w-4 h-4 mr-2" />
              Download
            </Button>
          )}
        </div>

        {/* Preview */}
        {generatedUrl && (
          <div className="mt-4 rounded-lg border overflow-hidden">
            <img
              src={generatedUrl}
              alt="Generated infographic"
              className="w-full h-auto"
            />
          </div>
        )}

        {/* History Section */}
        <div className="mt-6 pt-6 border-t space-y-4">
          <div className="flex items-center justify-between">
            <Label className="flex items-center gap-2">
              <Clock className="w-4 h-4" />
              Generation History
            </Label>
            <Button
              variant="ghost"
              size="sm"
              onClick={fetchHistory}
              disabled={loadingHistory}
            >
              <RefreshCw className={`w-4 h-4 ${loadingHistory ? 'animate-spin' : ''}`} />
            </Button>
          </div>

          {loadingHistory ? (
            <div className="grid grid-cols-3 gap-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-24 rounded-lg" />
              ))}
            </div>
          ) : history.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground text-sm">
              No infographics generated yet
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-h-[300px] overflow-y-auto">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="relative group rounded-lg border overflow-hidden cursor-pointer hover:border-primary transition-colors"
                  onClick={() => setGeneratedUrl(item.asset_url)}
                >
                  <img
                    src={item.asset_url}
                    alt={`${item.template} infographic`}
                    className="w-full h-auto aspect-video object-cover"
                  />
                  <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={(e) => {
                        e.stopPropagation();
                        window.open(item.asset_url, '_blank');
                      }}
                    >
                      <ExternalLink className="w-3 h-3 mr-1" />
                      Open
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDownload(item.asset_url, item.template);
                      }}
                    >
                      <Download className="w-3 h-3 mr-1" />
                      Save
                    </Button>
                  </div>
                  <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-2">
                    <div className="text-white text-xs font-medium capitalize">{item.template}</div>
                    <div className="text-white/70 text-xs">
                      {new Date(item.created_at).toLocaleDateString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default InfographicGenerator;
