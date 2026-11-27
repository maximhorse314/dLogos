"use client";

import { useEffect, useState, useRef } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { isAdminLinkableTab } from "@/lib/admin/adminLinks";
import { useAuthState } from "@/hooks/useAuthState";
import AdminProtectedPage from "@/components/auth/AdminProtectedPage";
import { Podcast, Plus, Users, FileText, BarChart3, Link2, Twitter, Sparkles, FileSignature, Image as ImageIcon, MessageSquarePlus, Newspaper, DollarSign, ClipboardCheck, Mail, Share2, Crown, TrendingUp, ListChecks, LayoutGrid, KeyRound, Mic } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AddPodcastModal } from "@/components/podcast/AddPodcastModal";
import { AddVoterFromTweetDialog } from "@/components/podcast/AddVoterFromTweetDialog";
import { AddVoterFromCSVDialog } from "@/components/podcast/AddVoterFromCSVDialog";
import { PodcastEmbeddedMediaManager } from "@/components/podcast/PodcastEmbeddedMediaManager";
import { toast } from "@/components/ui/use-toast";
import MetricsSection from "@/legacy/to-port/components/admin/metrics/MetricsSection";
import KpisSection from "@/components/admin/kpis/KpisSection";
import { AddSpeakersDialog } from "@/components/admin/AddSpeakersDialog";
import { AddFansFromCSVDialog } from "@/components/admin/AddFansFromCSVDialog";
import { PodcastNominationsTool } from "@/components/admin/PodcastNominationsTool";
import { BulkNominationsTool } from "@/components/admin/BulkNominationsTool";
import { MilestonesAdminSection } from "@/components/admin/MilestonesAdminSection";
import { CampaignMilestoneTweetsSection } from "@/components/admin/CampaignMilestoneTweetsSection";
import { WhyThisMattersSection } from "@/components/admin/WhyThisMattersSection";
import { WhyThisMattersGeneratorSection } from "@/components/admin/WhyThisMattersGeneratorSection";
import { NominationSeedingSection } from "@/components/admin/NominationSeedingSection";
import { PetitionsAdminSection } from "@/components/admin/PetitionsAdminSection";
import { NominationsAdminSection } from "@/components/admin/NominationsAdminSection";
import { SponsorsAdminSection } from "@/components/admin/SponsorsAdminSection";
import { InfographicGenerator } from "@/components/admin/InfographicGenerator";
import { AddTopicsDialog } from "@/components/admin/AddTopicsDialog";
import { BlogAdminSection } from "@/components/admin/BlogAdminSection";
import { PledgesAdminSection } from "@/legacy/to-port/components/admin/PledgesAdminSection";
import { SeedingTrackerSection } from "@/components/admin/SeedingTrackerSection";
import { PollsAdminSection } from "@/components/admin/PollsAdminSection";
import { PodcastIndexAdminSection } from "@/components/admin/podcastIndex/PodcastIndexAdminSection";
import { EmailsAdminSection } from "@/components/admin/EmailsAdminSection";
import { ApiTokensSection } from "@/components/admin/ApiTokensSection";

// The Admin Hub (spec §2.2). Lazy + client-only: the hub carries the candidates
// gallery and its canvas draw, which nothing else on this page needs.
const HubAdminTab = dynamic(() => import("@/components/admin/HubAdminTab").then((m) => m.HubAdminTab), {
  ssr: false,
  loading: () => null,
});

function AdminDashboard() {
  const { userInfo } = useAuthState();
  const [activeTab, setActiveTab] = useState("metrics");
  const searchParams = useSearchParams();
  const tabParam = searchParams?.get("tab") ?? null;
  const pledgesParam = searchParams?.get("pledges") ?? null;

  // A deep link (lib/admin/adminLinks.ts) names the tab to open on, e.g. ?tab=pledges.
  useEffect(() => {
    if (isAdminLinkableTab(tabParam)) setActiveTab(tabParam);
  }, [tabParam]);
  const [tweetsSubTab, setTweetsSubTab] = useState<"podcasts" | "campaigns">("campaigns");

  // Modal states
  const [showAddPodcastModal, setShowAddPodcastModal] = useState(false);
  const [showAddVoterModal, setShowAddVoterModal] = useState(false);
  const [showAddVoterCSVModal, setShowAddVoterCSVModal] = useState(false);
  const [showAddSpeakersModal, setShowAddSpeakersModal] = useState(false);
  const [showImportUsersCSVModal, setShowImportUsersCSVModal] = useState(false);
  const [showNominationMediaModal, setShowNominationMediaModal] = useState(false);
  const [embeddedMediaMode, setEmbeddedMediaMode] = useState<"add" | "manage">("add");
  const [showDeepDiveLinksModal, setShowDeepDiveLinksModal] = useState(false);
  const [deepDiveLinksMode, setDeepDiveLinksMode] = useState<"add" | "manage">("add");
  const [showAddTopicsModal, setShowAddTopicsModal] = useState(false);

  return (
    <div className="container mx-auto px-4 sm:px-6 py-6 sm:py-8 md:py-10">
      <div className="max-w-6xl mx-auto relative">
        <div className="w-full">
            {/* Custom Tab Headers - Mobile Optimized */}
          <div className="mb-8 sm:mb-10">
              {/* Mobile: Horizontal scroll tabs */}
            <div className="sm:hidden overflow-x-auto scrollbar-hide">
              <div className="flex items-center gap-3 overflow-x-auto scrollbar-hide pb-3">
                <button
                  onClick={() => setActiveTab("metrics")}
                  className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                    activeTab === "metrics"
                      ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <BarChart3 className="h-4 w-4" />
                  Metrics
                </button>
                <button
                  onClick={() => setActiveTab("hub")}
                  className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                    activeTab === "hub"
                      ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" />
                  Hub
                </button>
                <button
                  onClick={() => setActiveTab("kpis")}
                  className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                    activeTab === "kpis"
                      ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <TrendingUp className="h-4 w-4" />
                  KPIs
                </button>
                <button
                  onClick={() => setActiveTab("podcasts")}
                  className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                    activeTab === "podcasts"
                      ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                  }`}
                >
                  <Podcast className="h-4 w-4" />
                  Podcasts
                </button>
                  <button
                    onClick={() => setActiveTab("profiles")}
                    className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      activeTab === "profiles"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <Users className="h-4 w-4" />
                    Profiles
                  </button>
                  <button
                    onClick={() => setActiveTab("petitions")}
                    className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      activeTab === "petitions"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <FileSignature className="h-4 w-4" />
                    Petitions
                  </button>
                  <button
                    onClick={() => setActiveTab("pledges")}
                    className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      activeTab === "pledges"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <DollarSign className="h-4 w-4" />
                    Pledges
                  </button>
                  <button
                    onClick={() => setActiveTab("tweets")}
                    className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      activeTab === "tweets"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <Twitter className="h-4 w-4" />
                    Tweets
                  </button>
                  <button
                    onClick={() => setActiveTab("seeding")}
                    className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      activeTab === "seeding"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <ClipboardCheck className="h-4 w-4" />
                    Seeding
                  </button>
                  <button
                    onClick={() => setActiveTab("ai")}
                    className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      activeTab === "ai"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <Sparkles className="h-4 w-4" />
                    AI
                  </button>
                  <button
                    onClick={() => setActiveTab("polls")}
                    className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      activeTab === "polls"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <ListChecks className="h-4 w-4" />
                    Polls
                  </button>
                  <button
                    onClick={() => setActiveTab("podcast-index")}
                    className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      activeTab === "podcast-index"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <Mic className="h-4 w-4" />
                    Podcast index
                  </button>
                  <button
                    onClick={() => setActiveTab("nominations")}
                    className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      activeTab === "nominations"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <Users className="h-4 w-4" />
                    Nominations
                  </button>
                  <button
                    onClick={() => setActiveTab("sponsors")}
                    className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      activeTab === "sponsors"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <Crown className="h-4 w-4" />
                    Sponsors
                  </button>
                  <button
                    onClick={() => setActiveTab("graphics")}
                    className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      activeTab === "graphics"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <ImageIcon className="h-4 w-4" />
                    Graphics
                    <OfflineBadge />
                  </button>
                  <button
                    onClick={() => setActiveTab("share-cards")}
                    className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      activeTab === "share-cards"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <Share2 className="h-4 w-4" />
                    Share Cards
                    <OfflineBadge />
                  </button>
                  <button
                    onClick={() => setActiveTab("blog")}
                    className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      activeTab === "blog"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <Newspaper className="h-4 w-4" />
                    Blog
                  </button>
                  <button
                    onClick={() => setActiveTab("emails")}
                    className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      activeTab === "emails"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <Mail className="h-4 w-4" />
                    Emails
                  </button>
                  <button
                    onClick={() => setActiveTab("api-tokens")}
                    className={`flex-shrink-0 px-4 py-2 rounded-full text-sm font-medium transition-all duration-200 flex items-center gap-2 ${
                      activeTab === "api-tokens"
                        ? "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-lg shadow-black/10"
                        : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50"
                    }`}
                  >
                    <KeyRound className="h-4 w-4" />
                    API Tokens
                  </button>
              </div>
            </div>

              {/* Desktop: Traditional tabs */}
            <div className="hidden sm:flex flex-wrap items-center gap-x-8 gap-y-2 mb-0 border-b border-border">
              <button
                onClick={() => setActiveTab("metrics")}
                className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                  activeTab === "metrics"
                    ? "text-slate-900 dark:text-white opacity-100"
                    : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                }`}
              >
                <BarChart3 className="h-6 w-6 lg:h-7 lg:w-7" />
                Metrics
              </button>
              <button
                onClick={() => setActiveTab("hub")}
                className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                  activeTab === "hub"
                    ? "text-slate-900 dark:text-white opacity-100"
                    : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                }`}
              >
                <LayoutGrid className="h-6 w-6 lg:h-7 lg:w-7" />
                Hub
              </button>
              <button
                onClick={() => setActiveTab("kpis")}
                className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                  activeTab === "kpis"
                    ? "text-slate-900 dark:text-white opacity-100"
                    : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                }`}
              >
                <TrendingUp className="h-6 w-6 lg:h-7 lg:w-7" />
                KPIs
              </button>
              <button
                onClick={() => setActiveTab("podcasts")}
                className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                  activeTab === "podcasts"
                    ? "text-slate-900 dark:text-white opacity-100"
                    : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                }`}
              >
                <Podcast className="h-6 w-6 lg:h-7 lg:w-7" />
                Podcasts
              </button>
                <button
                  onClick={() => setActiveTab("profiles")}
                  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                    activeTab === "profiles"
                      ? "text-slate-900 dark:text-white opacity-100"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                  }`}
                >
                  <Users className="h-6 w-6 lg:h-7 lg:w-7" />
                  Profiles
                </button>
                <button
                  onClick={() => setActiveTab("petitions")}
                  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                    activeTab === "petitions"
                      ? "text-slate-900 dark:text-white opacity-100"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                  }`}
                >
                  <FileSignature className="h-6 w-6 lg:h-7 lg:w-7" />
                  Petitions
                </button>
                <button
                  onClick={() => setActiveTab("pledges")}
                  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                    activeTab === "pledges"
                      ? "text-slate-900 dark:text-white opacity-100"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                  }`}
                >
                  <DollarSign className="h-6 w-6 lg:h-7 lg:w-7" />
                  Pledges
                </button>
                <button
                  onClick={() => setActiveTab("tweets")}
                  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                    activeTab === "tweets"
                      ? "text-slate-900 dark:text-white opacity-100"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                  }`}
                >
                  <Twitter className="h-6 w-6 lg:h-7 lg:w-7" />
                  Tweets
                </button>
                <button
                  onClick={() => setActiveTab("seeding")}
                  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                    activeTab === "seeding"
                      ? "text-slate-900 dark:text-white opacity-100"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                  }`}
                >
                  <ClipboardCheck className="h-6 w-6 lg:h-7 lg:w-7" />
                  Seeding
                </button>
                <button
                  onClick={() => setActiveTab("ai")}
                  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                    activeTab === "ai"
                      ? "text-slate-900 dark:text-white opacity-100"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                  }`}
                >
                  <Sparkles className="h-6 w-6 lg:h-7 lg:w-7" />
                  AI
                </button>
                <button
                  onClick={() => setActiveTab("polls")}
                  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                    activeTab === "polls"
                      ? "text-slate-900 dark:text-white opacity-100"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                  }`}
                >
                  <ListChecks className="h-6 w-6 lg:h-7 lg:w-7" />
                  Polls
                </button>
                <button
                  onClick={() => setActiveTab("podcast-index")}
                  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                    activeTab === "podcast-index"
                      ? "text-slate-900 dark:text-white opacity-100"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                  }`}
                >
                  <Mic className="h-6 w-6 lg:h-7 lg:w-7" />
                  Podcast index
                </button>
                <button
                  onClick={() => setActiveTab("nominations")}
                  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                    activeTab === "nominations"
                      ? "text-slate-900 dark:text-white opacity-100"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                  }`}
                >
                  <Users className="h-6 w-6 lg:h-7 lg:w-7" />
                  Nominations
                </button>
                <button
                  onClick={() => setActiveTab("sponsors")}
                  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                    activeTab === "sponsors"
                      ? "text-slate-900 dark:text-white opacity-100"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                  }`}
                >
                  <Crown className="h-6 w-6 lg:h-7 lg:w-7" />
                  Sponsors
                </button>
                <button
                  onClick={() => setActiveTab("graphics")}
                  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                    activeTab === "graphics"
                      ? "text-slate-900 dark:text-white opacity-100"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                  }`}
                >
                  <ImageIcon className="h-6 w-6 lg:h-7 lg:w-7" />
                  Graphics
                  <OfflineBadge />
                </button>
                <button
                  onClick={() => setActiveTab("share-cards")}
                  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                    activeTab === "share-cards"
                      ? "text-slate-900 dark:text-white opacity-100"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                  }`}
                >
                  <Share2 className="h-6 w-6 lg:h-7 lg:w-7" />
                  Share Cards
                  <OfflineBadge />
                </button>
                <button
                  onClick={() => setActiveTab("blog")}
                  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                    activeTab === "blog"
                      ? "text-slate-900 dark:text-white opacity-100"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                  }`}
                >
                  <Newspaper className="h-6 w-6 lg:h-7 lg:w-7" />
                  Blog
                </button>
                <button
                  onClick={() => setActiveTab("emails")}
                  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                    activeTab === "emails"
                      ? "text-slate-900 dark:text-white opacity-100"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                  }`}
                >
                  <Mail className="h-6 w-6 lg:h-7 lg:w-7" />
                  Emails
                </button>
                <button
                  onClick={() => setActiveTab("api-tokens")}
                  className={`text-2xl lg:text-3xl font-bold pb-4 transition-all duration-200 flex items-center gap-3 ${
                    activeTab === "api-tokens"
                      ? "text-slate-900 dark:text-white opacity-100"
                      : "text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 opacity-30"
                  }`}
                >
                  <KeyRound className="h-6 w-6 lg:h-7 lg:w-7" />
                  API Tokens
                </button>
            </div>
          </div>

            {/* Content based on active tab */}
          {activeTab === "podcasts" && (
            <div className="space-y-6">
                {/* Podcast Management Actions */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Add Podcast Card */}
                <Card className="border-2 hover:border-primary/50 transition-colors duration-200">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-3">
                      <Plus className="h-6 w-6 text-primary" />
                      Add New Podcast
                    </CardTitle>
                    <CardDescription>
                      Manually add a new podcast to the platform with detailed information and metadata.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button
                      onClick={() => setShowAddPodcastModal(true)}
                      className="w-full h-12 bg-gradient-to-r from-purple-600 to-purple-700 hover:from-purple-700 hover:to-purple-800 text-white font-medium rounded-md shadow-lg hover:shadow-xl transition-all duration-200 transform hover:scale-[1.02]"
                    >
                      <Plus className="w-4 h-4 mr-2" />
                      Add Podcast
                    </Button>
                  </CardContent>
                </Card>

                  {/* Add Voters Card */}
                <Card className="border-2 hover:border-primary/50 transition-colors duration-200">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-3">
                      <Users className="h-6 w-6 text-primary" />
                      Add Voters
                    </CardTitle>
                    <CardDescription>
                      Batch add voters from CSV or extract nominations from a tweet.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                      {/* Primary Action: CSV Upload */}
                    <Button
                      onClick={() => setShowAddVoterCSVModal(true)}
                      className="w-full h-12 bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-medium rounded-md shadow-lg hover:shadow-xl transition-all duration-200 transform hover:scale-[1.02]"
                    >
                      <FileText className="w-4 h-4 mr-2" />
                      Add Voters from CSV
                    </Button>

                      {/* Divider */}
                    <div className="relative">
                      <div className="absolute inset-0 flex items-center">
                        <span className="w-full border-t" />
                      </div>
                      <div className="relative flex justify-center text-xs uppercase">
                        <span className="bg-background px-2 text-muted-foreground">Or</span>
                      </div>
                    </div>

                      {/* Secondary Action: Add from Tweet */}
                      <Button 
                        onClick={() => setShowAddVoterModal(true)}
                        variant="outline"
                        className="w-full h-10 border-2 hover:bg-accent"
                      >
                        <Users className="w-4 h-4 mr-2" />
                        Add Voters from Tweet
                      </Button>
                    </CardContent>
                  </Card>

                  {/* Embedded Media Card */}
                  <Card className="border-2 hover:border-primary/50 transition-colors duration-200">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-3">
                        <FileText className="h-6 w-6 text-primary" />
                        Embedded Media
                      </CardTitle>
                      <CardDescription>
                        Add rich media content to podcast pages, speaker profiles, and nomination pages
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <Button 
                        onClick={() => {
                          setEmbeddedMediaMode("add");
                          setShowNominationMediaModal(true);
                        }}
                        className="w-full h-12 bg-gradient-to-r from-orange-600 to-orange-700 hover:from-orange-700 hover:to-orange-800 text-white font-medium rounded-md shadow-lg hover:shadow-xl transition-all duration-200 transform hover:scale-[1.02]"
                      >
                        <Plus className="w-4 h-4 mr-2" />
                        Add New
                      </Button>
                      <Button 
                        onClick={() => {
                          setEmbeddedMediaMode("manage");
                          setShowNominationMediaModal(true);
                        }}
                        variant="outline"
                        className="w-full h-12 border-2 hover:bg-accent"
                      >
                        <FileText className="w-4 h-4 mr-2" />
                        Manage Embeds
                      </Button>
                    </CardContent>
                  </Card>

                  {/* Deep Dive Links Card */}
                  <Card className="border-2 hover:border-primary/50 transition-colors duration-200">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-3">
                        <Link2 className="h-6 w-6 text-primary" />
                        Deep Dive Links
                      </CardTitle>
                      <CardDescription>
                        Add external links to podcast pages, speaker profiles, and nomination pages for deeper exploration
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <Button 
                        onClick={() => {
                          setDeepDiveLinksMode("add");
                          setShowDeepDiveLinksModal(true);
                        }}
                        className="w-full h-12 bg-gradient-to-r from-green-600 to-green-700 hover:from-green-700 hover:to-green-800 text-white font-medium rounded-md shadow-lg hover:shadow-xl transition-all duration-200 transform hover:scale-[1.02]"
                      >
                        <Plus className="w-4 h-4 mr-2" />
                        Add New
                      </Button>
                      <Button 
                        onClick={() => {
                          setDeepDiveLinksMode("manage");
                          setShowDeepDiveLinksModal(true);
                        }}
                        variant="outline"
                        className="w-full h-12 border-2 hover:bg-accent"
                      >
                        <Link2 className="w-4 h-4 mr-2" />
                        Manage Links
                      </Button>
                    </CardContent>
                  </Card>

                  {/* Add Topics/Questions Card */}
                  <Card className="border-2 hover:border-primary/50 transition-colors duration-200">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-3">
                        <MessageSquarePlus className="h-6 w-6 text-primary" />
                        Add Topics / Questions
                      </CardTitle>
                      <CardDescription>
                        Add discussion topics and questions for podcast nominations, manually or via CSV.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Button
                        onClick={() => setShowAddTopicsModal(true)}
                        className="w-full h-12 bg-gradient-to-r from-teal-600 to-teal-700 hover:from-teal-700 hover:to-teal-800 text-white font-medium rounded-md shadow-lg hover:shadow-xl transition-all duration-200 transform hover:scale-[1.02]"
                      >
                        <MessageSquarePlus className="w-4 h-4 mr-2" />
                        Add Topics
                      </Button>
                    </CardContent>
                  </Card>
                </div>

              {/* Bulk Create Nominations Tool */}
              <div className="mt-6">
                <BulkNominationsTool />
              </div>

              {/* Nominations Management Tool */}
              <div className="mt-6">
                <PodcastNominationsTool />
              </div>
              </div>
            )}

            {activeTab === "profiles" && (
              <div className="space-y-6">
                {/* Profile Management Actions */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Add Speakers Card */}
                  <Card className="border-2 hover:border-primary/50 transition-colors duration-200">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-3">
                        <Users className="h-6 w-6 text-primary" />
                        Add Speakers by X Handle
                      </CardTitle>
                      <CardDescription>
                        Create speaker profiles with scraped data from X by providing X handles.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Button
                        onClick={() => setShowAddSpeakersModal(true)}
                        className="w-full h-12 bg-gradient-to-r from-purple-600 to-purple-700 hover:from-purple-700 hover:to-purple-800 text-white font-medium rounded-md shadow-lg hover:shadow-xl transition-all duration-200 transform hover:scale-[1.02]"
                      >
                        <Users className="w-4 h-4 mr-2" />
                        Add Speakers
                      </Button>
                    </CardContent>
                  </Card>

                  {/* Import Users from CSV Card */}
                  <Card className="border-2 hover:border-primary/50 transition-colors duration-200">
                    <CardHeader>
                      <CardTitle className="flex items-center gap-3">
                        <FileText className="h-6 w-6 text-primary" />
                        Add Fans by Email
                      </CardTitle>
                      <CardDescription>
                        Sign up fans with emails and set up their favorite podcasts, and speakers.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Button
                        onClick={() => setShowImportUsersCSVModal(true)}
                        className="w-full h-12 bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-medium rounded-md shadow-lg hover:shadow-xl transition-all duration-200 transform hover:scale-[1.02]"
                      >
                        <FileText className="w-4 h-4 mr-2" />
                        Add Fans from CSV
                      </Button>
                    </CardContent>
                  </Card>
                </div>
              </div>
            )}

          {activeTab === "metrics" && <MetricsSection />}

          {activeTab === "hub" && <HubAdminTab />}

          {activeTab === "kpis" && <KpisSection />}

          {activeTab === "tweets" && (
            <div className="space-y-6">
              {/* Sub-tabs for Podcasts/Campaigns */}
              <div className="flex items-center gap-2 border-b border-border pb-4">
                <button
                  onClick={() => setTweetsSubTab("campaigns")}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                    tweetsSubTab === "campaigns"
                      ? "bg-purple-600 text-white"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                >
                  Campaigns
                </button>
                <button
                  onClick={() => setTweetsSubTab("podcasts")}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 ${
                    tweetsSubTab === "podcasts"
                      ? "bg-purple-600 text-white"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                >
                  Podcasts
                </button>
              </div>

              {/* Sub-tab content */}
              {/* The CAMPAIGNS half is a separate system on its own tables and
                  its own routes, and it stays. Only the podcasts half retired:
                  its legacy tables are dropped (20260820100004) and the global
                  milestone settings replace it. */}
              {tweetsSubTab === "campaigns" && <CampaignMilestoneTweetsSection />}
              {tweetsSubTab === "podcasts" && <MilestonesAdminSection />}
            </div>
          )}

          {activeTab === "petitions" && <PetitionsAdminSection />}

          {activeTab === "pledges" && (
            <PledgesAdminSection initialTab={pledgesParam ?? undefined} />
          )}

          {activeTab === "seeding" && <SeedingTrackerSection />}
          {activeTab === "polls" && <PollsAdminSection />}
          {activeTab === "podcast-index" && <PodcastIndexAdminSection />}

          {activeTab === "ai" && (
            <div className="space-y-6">
              <WhyThisMattersSection />
              <WhyThisMattersGeneratorSection />
              <NominationSeedingSection />
            </div>
          )}

          {activeTab === "nominations" && <NominationsAdminSection />}

          {activeTab === "sponsors" && <SponsorsAdminSection />}

          {/* Offline until /admin is ported (legacy/to-port/README.md): the infographic renderers'
              packages and the share-card catalog's registry were retired with the Pages Router. */}
          {activeTab === "graphics" && (
            <OfflineTab
              name="Graphics"
              what="The podcast infographic generator (OG, Figma and topics templates) does not run here."
              why="Its renderers' packages (headless Chromium, puppeteer, @vercel/og) were removed from the app."
            />
          )}

          {activeTab === "share-cards" && (
            <OfflineTab
              name="Share cards"
              what="The share-card catalog does not run here."
              why="It was built on the old share-card registry, which the server-drawn share cards replaced."
              instead="To see a page's cards, open it in the Hub tab and use its Share section."
            />
          )}

          {activeTab === "blog" && <BlogAdminSection />}

          {activeTab === "emails" && <EmailsAdminSection />}

          {activeTab === "api-tokens" && <ApiTokensSection />}
        </div>
      </div>

      {/* Modals */}
      <AddPodcastModal
        open={showAddPodcastModal}
        onOpenChange={setShowAddPodcastModal}
        onPodcastAdded={() => {
          // Toast is handled inside AddPodcastModal (with the dLogos URL)
        }}
      />

      <AddVoterFromTweetDialog
        open={showAddVoterModal}
        onOpenChange={setShowAddVoterModal}
      />

      <AddVoterFromCSVDialog
        open={showAddVoterCSVModal}
        onOpenChange={setShowAddVoterCSVModal}
      />

      <PodcastEmbeddedMediaManager
        open={showNominationMediaModal}
        onOpenChange={setShowNominationMediaModal}
        initialMode={embeddedMediaMode}
        assetType="media"
      />

      <PodcastEmbeddedMediaManager
        open={showDeepDiveLinksModal}
        onOpenChange={setShowDeepDiveLinksModal}
        initialMode={deepDiveLinksMode}
        assetType="link"
      />

      <AddSpeakersDialog
        open={showAddSpeakersModal}
        onOpenChange={setShowAddSpeakersModal}
      />

      <AddFansFromCSVDialog
        open={showImportUsersCSVModal}
        onOpenChange={setShowImportUsersCSVModal}
      />

      <AddTopicsDialog
        open={showAddTopicsModal}
        onOpenChange={setShowAddTopicsModal}
      />
    </div>
  );
}


/** Marks a tab whose tool is offline until /admin is ported (legacy/to-port/README.md). */
function OfflineBadge() {
  return (
    <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold uppercase leading-none tracking-wide text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-300">
      Offline
    </span>
  );
}

/** An offline tool's tab: what does not work, why, and what to use instead. */
function OfflineTab({ name, what, why, instead }: { name: string; what: string; why: string; instead?: string }) {
  return (
    <Card className="border-amber-300 dark:border-amber-700/60">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {name}
          <OfflineBadge />
        </CardTitle>
        <CardDescription className="space-y-1">
          <span className="block">{what}</span>
          <span className="block">{why}</span>
          {instead && <span className="block">{instead}</span>}
          <span className="block">It comes back when the admin is ported to the new app.</span>
        </CardDescription>
      </CardHeader>
    </Card>
  );
}

function GraphicsSection() {
  const [selectedPodcast, setSelectedPodcast] = useState<{ id: string; name: string; slug: string; image_url?: string } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState<Array<{ id: string; name: string; slug: string; image_url?: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Fetch podcast suggestions on search
  useEffect(() => {
    if (!searchQuery || searchQuery.length < 2) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const response = await fetch(
          `/api/v2/podcasts?search=${encodeURIComponent(searchQuery)}&limit=10`
        );
        const result = await response.json();
        if (result.success && result.data?.podcasts) {
          setSuggestions(result.data.podcasts);
        }
      } catch (error) {
        console.error("Error fetching podcast suggestions:", error);
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (podcast: typeof suggestions[0]) => {
    setSelectedPodcast(podcast);
    setDropdownOpen(false);
    setSearchQuery("");
  };

  const handleClear = () => {
    setSelectedPodcast(null);
    setSearchQuery("");
  };

  return (
    <div className="space-y-6">
      <Card className="border-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            <ImageIcon className="h-6 w-6 text-primary" />
            Infographic Generator
          </CardTitle>
          <CardDescription>
            Generate shareable infographics for podcast nomination leaderboards
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Podcast Search */}
          <div className="space-y-2 relative" ref={dropdownRef}>
            <label className="text-sm font-medium flex items-center gap-2">
              <Podcast className="h-4 w-4 text-muted-foreground" />
              Select Podcast
            </label>
            {selectedPodcast ? (
              <div className="flex items-center gap-3 p-3 border rounded-md bg-muted/50">
                <div className="h-10 w-10 rounded-md bg-muted flex items-center justify-center overflow-hidden">
                  {selectedPodcast.image_url ? (
                    <img src={selectedPodcast.image_url} alt={selectedPodcast.name} className="h-full w-full object-cover" />
                  ) : (
                    <Podcast className="h-5 w-5 text-muted-foreground" />
                  )}
                </div>
                <div className="flex-1">
                  <div className="font-medium text-sm">{selectedPodcast.name}</div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClear}
                  className="h-8 w-8 p-0"
                >
                  <Plus className="h-4 w-4 rotate-45" />
                </Button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <FileText className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="Search podcasts..."
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setDropdownOpen(true);
                    }}
                    onFocus={() => setDropdownOpen(true)}
                    className="w-full h-10 pl-9 pr-9 border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-primary bg-background"
                  />
                  {loading && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      <div className="h-4 w-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                    </div>
                  )}
                </div>
                {dropdownOpen && searchQuery && (
                  <div className="absolute z-50 w-full mt-1 bg-popover border rounded-md shadow-md max-h-[300px] overflow-auto">
                    {loading ? (
                      <div className="p-4 flex items-center justify-center">
                        <div className="h-5 w-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                      </div>
                    ) : suggestions.length === 0 ? (
                      <div className="p-4 text-sm text-muted-foreground text-center">
                        No podcasts found
                      </div>
                    ) : null}
                    {!loading && suggestions.map((podcast) => (
                      <button
                        key={podcast.id}
                        onClick={() => handleSelect(podcast)}
                        className="w-full flex items-center gap-3 p-3 hover:bg-accent transition-colors text-left"
                      >
                        <div className="h-8 w-8 rounded-md bg-muted flex items-center justify-center overflow-hidden flex-shrink-0">
                          {podcast.image_url ? (
                            <img src={podcast.image_url} alt={podcast.name} className="h-full w-full object-cover" />
                          ) : (
                            <Podcast className="h-4 w-4 text-muted-foreground" />
                          )}
                        </div>
                        <span className="text-sm truncate">{podcast.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Infographic Generator */}
          {selectedPodcast ? (
            <InfographicGenerator
              podcastId={selectedPodcast.id}
              podcastName={selectedPodcast.name}
            />
          ) : (
            <div className="text-center py-12 text-muted-foreground">
              Search and select a podcast above to generate infographics
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function AdminPage() {
  return (
    <AdminProtectedPage>
      <AdminDashboard />
    </AdminProtectedPage>
  );
}
