"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { ExternalLink, ChevronUp, Share2, Globe, Rss, HelpCircle, Lightbulb, MessageSquare, Trophy, Info, Pencil, Loader2, Check, X, ChevronDown, Tag, Sparkles, Search, ChevronsUpDown } from "lucide-react";
import { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/atoms/button/Button";
import { Button as UIButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { V3PodcastMeta, V3Stats, V3Nominee, V3Topic, V3Contributor } from "./types";
import type { PodcastPageConfig } from "@/interfaces/podcast";
import type { ShareContext } from "./V3ShareModal";
import { Skeleton } from "@/components/ui/skeleton";
import { NominationStatusBadge } from "@/components/dwarkesh/NominationStatusBadge";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useAccessToken } from "@/hooks/useAccessToken";
import { toast } from "@/components/ui/use-toast";
import { cn } from "@/utils/utils";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { GoldRingAvatar } from "@/components/v3";
import { CATEGORIES_BY_DOMAIN, getCategoryLabel } from "@/constants/categories";
import { useAppShellViewport } from "@/components/AppShell";
import { TaxonomyChips } from "@/components/ui/atoms/taxonomy/TaxonomyChips";
import { TopThreePodium } from "@/components/nomination/TopThreePodium";

function SocialIcon({ platform, customIconUrl }: { platform: string; customIconUrl?: string }) {
  const cls = "w-4 h-4";
  if (platform === "custom" && customIconUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={customIconUrl} alt="icon" className={cls} style={{ objectFit: "contain" }} />;
  }
  switch (platform) {
    case "x":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case "youtube":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
        </svg>
      );
    case "apple":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M5.34 0A5.328 5.328 0 000 5.34v13.32A5.328 5.328 0 005.34 24h13.32A5.328 5.328 0 0024 18.66V5.34A5.328 5.328 0 0018.66 0zm6.525 2.568c2.336 0 4.448 1.32 5.532 3.348l-2.952 1.7c-.552-1.044-1.56-1.68-2.58-1.68-1.74 0-3.108 1.56-3.108 3.468 0 1.908 1.368 3.468 3.108 3.468 1.02 0 2.028-.636 2.58-1.68l2.952 1.7c-1.084 2.028-3.196 3.348-5.532 3.348-3.468 0-6.276-2.952-6.276-6.836S8.397 2.568 11.865 2.568z" />
        </svg>
      );
    case "spotify":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
        </svg>
      );
    case "substack":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M22.539 8.242H1.46V5.406h21.08v2.836zM1.46 10.812V24L12 18.11 22.54 24V10.812H1.46zM22.54 0H1.46v2.836h21.08V0z" />
        </svg>
      );
    case "rss":
      return <Rss className={cls} />;
    case "instagram":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor" preserveAspectRatio="xMidYMid meet">
          <path d="M12 0C8.74 0 8.333.015 7.053.072 5.775.132 4.905.333 4.14.63c-.789.306-1.459.717-2.126 1.384S.935 3.35.63 4.14C.333 4.905.131 5.775.072 7.053.012 8.333 0 8.74 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.74 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 2.16c3.203 0 3.585.016 4.85.071 3.252.148 4.771 1.691 4.919 4.919.057 1.265.069 1.645.069 4.849 0 3.205-.012 3.585-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0 3.678c-3.405 0-6.162 2.76-6.162 6.162 0 3.405 2.76 6.162 6.162 6.162 3.405 0 6.162-2.76 6.162-6.162 0-3.405-2.76-6.162-6.162-6.162zM12 16c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
        </svg>
      );
    case "tiktok":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor" preserveAspectRatio="xMidYMid meet">
          <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
        </svg>
      );
    case "linkedin":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
        </svg>
      );
    case "facebook":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
        </svg>
      );
    case "discord":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057.1 18.079.11 18.1.128 18.113a19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 13.941 13.941 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
        </svg>
      );
    case "twitch":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714z" />
        </svg>
      );
    case "pinterest":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 0C5.373 0 0 5.372 0 12c0 5.084 3.163 9.426 7.627 11.174-.105-.949-.2-2.405.042-3.441.218-.937 1.407-5.965 1.407-5.965s-.359-.719-.359-1.782c0-1.668.967-2.914 2.171-2.914 1.023 0 1.518.769 1.518 1.69 0 1.029-.655 2.568-.994 3.995-.283 1.194.599 2.169 1.777 2.169 2.133 0 3.772-2.249 3.772-5.495 0-2.873-2.064-4.882-5.012-4.882-3.414 0-5.418 2.561-5.418 5.207 0 1.031.397 2.138.893 2.738a.36.36 0 0 1 .083.345l-.333 1.36c-.053.22-.174.267-.402.161-1.499-.698-2.436-2.889-2.436-4.649 0-3.785 2.75-7.262 7.929-7.262 4.163 0 7.398 2.967 7.398 6.931 0 4.136-2.607 7.464-6.227 7.464-1.216 0-2.359-.632-2.75-1.378l-.748 2.853c-.271 1.043-1.002 2.35-1.492 3.146C9.57 23.812 10.763 24 12 24c6.627 0 12-5.373 12-12S18.627 0 12 0z" />
        </svg>
      );
    case "patreon":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M22.957 7.21c-.004-3.064-2.391-5.576-5.191-6.482-3.478-1.125-8.064-.962-11.384.604C3.202 2.918 1.047 6.246 1.05 9.945c.002 3.578 2.162 6.234 5.624 6.892 3.574.68 7.502.076 10.813-1.23 3.088-1.2 5.475-3.816 5.47-8.397zm-13.76 9.652c0 .054-.006.105-.007.16H9.19v4.978h-3.87V7.679h-.001c.01-.558.038-1.122.095-1.678a6.72 6.72 0 0 1 .506-1.959c.25-.577.575-1.105.982-1.574.41-.471.895-.862 1.441-1.156.55-.298 1.13-.502 1.73-.619.602-.117 1.21-.159 1.82-.159.614 0 1.224.04 1.826.156.605.118 1.188.32 1.74.618.554.297 1.041.69 1.455 1.161.414.472.74 1.004.991 1.585.253.583.415 1.203.506 1.836.09.638.112 1.284.084 1.929-.029.642-.107 1.281-.248 1.898-.143.616-.353 1.215-.66 1.763-.306.545-.697 1.029-1.157 1.435a5.553 5.553 0 0 1-1.62.936 8.89 8.89 0 0 1-1.939.459c-.661.082-1.33.104-1.994.059a9.5 9.5 0 0 1-1.944-.351z" />
        </svg>
      );
    case "github":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
        </svg>
      );
    case "threads":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12.186 24h-.007c-3.581-.024-6.334-1.205-8.184-3.509C2.35 18.44 1.5 15.586 1.472 12.01v-.017c.03-3.579.879-6.43 2.525-8.482C5.845 1.205 8.6.024 12.18 0h.014c2.746.02 5.043.725 6.826 2.098 1.677 1.29 2.858 3.13 3.509 5.467l-2.04.569c-1.104-3.96-3.898-5.984-8.304-6.015-2.91.022-5.11.936-6.54 2.717C4.307 6.504 3.616 8.914 3.589 12c.027 3.086.718 5.496 2.057 7.164 1.43 1.783 3.631 2.698 6.54 2.717 2.623-.02 4.358-.631 5.8-2.045 1.647-1.613 1.618-3.593 1.09-4.798-.31-.71-.873-1.3-1.634-1.75-.192 1.352-.622 2.446-1.284 3.272-.886 1.102-2.14 1.704-3.73 1.79-1.202.065-2.361-.218-3.259-.801-1.063-.689-1.685-1.74-1.752-2.964-.065-1.19.408-2.285 1.33-3.082.88-.76 2.119-1.207 3.583-1.291a13.853 13.853 0 0 1 3.02.142c-.126-.742-.375-1.332-.75-1.757-.513-.586-1.308-.883-2.359-.89h-.029c-.844 0-1.992.232-2.721 1.32L7.734 9.13c.98-1.454 2.568-2.256 4.478-2.256h.044c3.286.02 5.213 2.022 5.502 5.668.09.081.177.162.264.247 1.123 1.13 1.817 2.55 2.003 4.094.378 3.181-.874 5.728-3.589 7.385C14.917 23.576 13.605 24 12.186 24z" />
        </svg>
      );
    case "bluesky":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 10.8c-1.087-2.114-4.046-6.053-6.798-7.995C2.566.944 1.561 1.266.902 1.565.139 1.908 0 3.08 0 3.768c0 .69.378 5.65.624 6.479.815 2.736 3.713 3.66 6.383 3.364.136-.02.275-.039.415-.056-.138.022-.276.04-.415.056-3.912.58-7.387 2.005-2.83 7.078 5.013 5.19 6.87-1.113 7.823-4.308.953 3.195 2.05 9.271 7.733 4.308 4.267-4.308 1.172-6.498-2.74-7.078a8.741 8.741 0 0 1-.415-.056c.14.017.279.036.415.056 2.67.297 5.568-.628 6.383-3.364.246-.828.624-5.79.624-6.478 0-.69-.139-1.861-.902-2.204-.659-.299-1.664-.62-4.3 1.24C16.046 4.748 13.087 8.686 12 10.8z" />
        </svg>
      );
    case "reddit":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z" />
        </svg>
      );
    case "linktree":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M13.73 2.306 12 0 10.27 2.306 7.312.513l-.88 2.748-3.26-.23.19 3.266-3.09 1.099 1.3 2.978L0 12l2.475 1.617-1.302 2.978 3.09 1.099-.189 3.265 3.261-.23.879 2.748L11.998 24 13.73 21.693l2.958 1.793.879-2.748 3.261.23-.19-3.265 3.09-1.1-1.302-2.977L24 12l-2.474-1.617 1.301-2.978-3.09-1.099.19-3.265-3.261.23-.88-2.748-2.957 1.793zm-.506 4.288 1.704 2.868 3.343.482-2.466 2.282.637 3.307-2.983-1.61-.144.08v3.35l-1.315-2.27-1.308 2.262v-3.35l-.15-.083-2.979 1.607.637-3.307L5.726 9.944l3.343-.482L10.773 6.6l1.226 2.063h.003L13.224 6.6z" />
        </svg>
      );
    case "website":
    default:
      return <Globe className={cls} />;
  }
}

function formatNumber(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString();
}

function formatCurrency(n: number): string {
  if (n >= 1000) return `$${(n / 1000).toFixed(0)}K`;
  return `$${n.toLocaleString()}`;
}


interface V3HeroProps {
  podcast: V3PodcastMeta;
  stats: V3Stats;
  topNominees: V3Nominee[];
  topTopics: V3Topic[];
  topContributors: V3Contributor[];
  podcastId?: string;
  onSuggestGuest?: () => void;
  onShareItem?: (context: ShareContext) => void;
  onScrollTo?: (sectionId: string) => void;
  children?: React.ReactNode;
  heroConfig?: PodcastPageConfig["hero"];
  // Admin editing
  isAdmin?: boolean;
  onTitleSave?: (name: string) => Promise<void>;
  isSavingTitle?: boolean;
  onDescriptionSave?: (description: string) => Promise<void>;
  isSavingDescription?: boolean;
  onEditSocials?: () => void;
  // Category editing
  onSaveCategories?: (categories: string[]) => Promise<void>;
  isSavingCategories?: boolean;
  podcastCategories?: string[];
  // Seeding
  onSeedHero?: () => void;
  // Loading states for hero cards
  nominationsLoading?: boolean;
  topicsLoading?: boolean;
  contributorsLoading?: boolean;
  // Image upload
  onImageUpdate?: (imageUrl: string) => void;
  /** Stand topNominees on the 1st/2nd/3rd podium above the Nominate button.
   *  The page turns it off when its Guests leaderboard is hidden, since the
   *  podium's only job is to lead there. */
  showTopGuests?: boolean;
}

export function V3Hero({ podcast, stats, topNominees, topTopics, topContributors, podcastId = "566c00ab-3814-4815-825e-7efee5b482a4", onSuggestGuest, onShareItem, onScrollTo, children, heroConfig, isAdmin, onTitleSave, isSavingTitle, onDescriptionSave, isSavingDescription, onEditSocials, onSaveCategories, isSavingCategories, podcastCategories = [], onSeedHero, nominationsLoading, topicsLoading, contributorsLoading, onImageUpdate, showTopGuests = false }: V3HeroProps) {
  const { isAdmin: hookIsAdmin } = useIsAdmin();
  const adminVisible = isAdmin ?? hookIsAdmin;
  const { accessToken } = useAccessToken();

  // AppShell renders children twice (desktop + mobile wrappers) so the page
  // title would emit as `<h1>` twice in SSR HTML, failing the single-H1
  // assertion crawlers/AEO audits expect. Demote the mobile copy to `<h2>` so
  // exactly one `<h1>` survives — visually identical (same className), only
  // the heading level changes.
  const shellViewport = useAppShellViewport();
  const TitleTag = shellViewport === "mobile" ? "h2" : "h1";

  // Image upload state
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [isImageHovered, setIsImageHovered] = useState(false);
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [pendingImagePreview, setPendingImagePreview] = useState<string | null>(null);
  const [isSavingImage, setIsSavingImage] = useState(false);
  // Fall back to the letter avatar if the artwork URL fails to load (e.g. a stale/dead CDN URL).
  const [imageError, setImageError] = useState(false);
  useEffect(() => {
    setImageError(false);
  }, [podcast.image]);

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPendingImageFile(file);
    setPendingImagePreview(URL.createObjectURL(file));
  };

  const handleCancelImageEdit = () => {
    setPendingImageFile(null);
    if (pendingImagePreview) URL.revokeObjectURL(pendingImagePreview);
    setPendingImagePreview(null);
    if (imageInputRef.current) imageInputRef.current.value = "";
  };

  const handleSaveImage = async () => {
    if (!pendingImageFile || !accessToken) return;
    setIsSavingImage(true);
    try {
      const formData = new FormData();
      formData.append("file", pendingImageFile);
      formData.append("podcastId", podcastId);
      const res = await fetch("/api/v2/podcasts/upload-image", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: formData,
      });
      if (res.ok) {
        const data = await res.json();
        const newUrl = data.data?.url;
        if (newUrl) onImageUpdate?.(newUrl);
        toast({ title: "Podcast image updated" });
        handleCancelImageEdit();
      } else {
        const errData = await res.json().catch(() => ({}));
        toast({ variant: "destructive", title: errData.error || "Failed to upload image" });
      }
    } catch {
      toast({ variant: "destructive", title: "Failed to upload image" });
    } finally {
      setIsSavingImage(false);
    }
  };

  // Title inline editing state
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editTitle, setEditTitle] = useState(podcast.name);

  const handleStartEditTitle = () => {
    setEditTitle(podcast.name);
    setIsEditingTitle(true);
  };

  const handleCancelEditTitle = () => {
    setIsEditingTitle(false);
    setEditTitle(podcast.name);
  };

  const handleSaveTitle = async () => {
    if (!onTitleSave) return;
    const next = editTitle.trim();
    if (!next || next === podcast.name) {
      setIsEditingTitle(false);
      return;
    }
    await onTitleSave(next);
    setIsEditingTitle(false);
  };

  // Description collapse state
  const [descExpanded, setDescExpanded] = useState(false);
  const [descOverflows, setDescOverflows] = useState(false);
  const descRef = React.useRef<HTMLParagraphElement>(null);

  // Description inline editing state
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [editDescription, setEditDescription] = useState(podcast.zeitgeistBio);

  React.useEffect(() => {
    if (isEditingDescription) return;
    const el = descRef.current;
    if (!el) return;
    setDescOverflows(el.scrollHeight > el.clientHeight);
  }, [podcast.zeitgeistBio, isEditingDescription]);

  const handleStartEditDescription = () => {
    setEditDescription(podcast.zeitgeistBio);
    setIsEditingDescription(true);
  };

  const handleCancelEditDescription = () => {
    setIsEditingDescription(false);
    setEditDescription(podcast.zeitgeistBio);
  };

  const handleSaveDescription = async () => {
    if (!onDescriptionSave) return;
    await onDescriptionSave(editDescription.trim());
    setIsEditingDescription(false);
  };

  // Category editing state
  const [isEditingCategories, setIsEditingCategories] = useState(false);
  const [editCategories, setEditCategories] = useState<string[]>(podcastCategories);
  const [categorySearch, setCategorySearch] = useState("");
  const [categoryComboboxOpen, setCategoryComboboxOpen] = useState(false);

  const handleStartEditCategories = () => {
    setEditCategories(podcastCategories);
    setIsEditingCategories(true);
  };

  const handleCancelEditCategories = () => {
    setIsEditingCategories(false);
    setEditCategories(podcastCategories);
    setCategorySearch("");
  };

  const handleAddCategory = (slug: string) => {
    if (!editCategories.includes(slug)) {
      setEditCategories([...editCategories, slug]);
    }
    setCategorySearch("");
  };

  const handleRemoveCategory = (slug: string) => {
    setEditCategories(editCategories.filter((c) => c !== slug));
  };

  const handleSaveCategories = async () => {
    if (!onSaveCategories) return;
    await onSaveCategories(editCategories);
    setIsEditingCategories(false);
  };

  // Get all available categories
  const allCategories = Object.values(CATEGORIES_BY_DOMAIN).flat();
  const filteredCategories = allCategories.filter(
    (cat) =>
      !editCategories.includes(cat.slug) &&
      (cat.label.toLowerCase().includes(categorySearch.toLowerCase()) ||
        cat.slug.toLowerCase().includes(categorySearch.toLowerCase()))
  );

  return (
    <TooltipProvider delayDuration={200}>
    <div className="relative py-6 sm:py-12 overflow-hidden">
      {/* Subtle gradient background */}
      <div className="absolute inset-0 bg-gradient-to-b from-dld-violet/5 via-transparent to-transparent pointer-events-none" />

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Main hero content */}
        <div className="flex flex-col md:flex-row gap-6 md:gap-8">
          {/* Left: Artwork + social links */}
          <div className="flex-shrink-0 flex flex-col items-center md:items-start gap-3">
            <div
              className="rounded-xl p-[2px] flex-shrink-0 shadow-lg shadow-dld-violet/10 w-32 sm:w-40"
              style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }}
              onMouseEnter={() => adminVisible && setIsImageHovered(true)}
              onMouseLeave={() => adminVisible && setIsImageHovered(false)}
            >
              <div className="rounded-[10px] p-[3px] bg-[#0e0b16]">
                <div className="relative w-full h-32 sm:h-40 rounded-lg overflow-hidden bg-gray-800">
                  {pendingImagePreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={pendingImagePreview} alt={podcast.name} className="w-full h-full object-cover" />
                  ) : podcast.image && !imageError ? (
                    <Image
                      src={podcast.image}
                      alt={podcast.name}
                      fill
                      priority
                      sizes="(max-width: 640px) 128px, 160px"
                      className="object-cover"
                      onError={() => setImageError(true)}
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-dld-violet to-purple-800 flex items-center justify-center text-gray-900 dark:text-white text-3xl font-bold">
                      {podcast.name.charAt(0)}
                    </div>
                  )}
                  {/* Admin pencil overlay */}
                  {adminVisible && !pendingImageFile && (
                    <div
                      className={cn(
                        "absolute inset-0 flex items-center justify-center bg-black/40 transition-opacity cursor-pointer",
                        isImageHovered ? "opacity-100" : "opacity-0"
                      )}
                      onClick={() => imageInputRef.current?.click()}
                      title="Change podcast image"
                    >
                      <Pencil className="w-6 h-6 text-white" />
                    </div>
                  )}
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleImageFileChange}
                  />
                </div>
              </div>
            </div>
            {/* Save / Cancel buttons after file selected */}
            {pendingImageFile && (
              <div className="flex items-center gap-1.5 justify-center md:justify-start">
                <button
                  onClick={handleSaveImage}
                  disabled={isSavingImage}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-dld-violet text-white text-xs font-medium hover:bg-dld-violet/80 disabled:opacity-50 transition-colors"
                >
                  {isSavingImage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  Save
                </button>
                <button
                  onClick={handleCancelImageEdit}
                  disabled={isSavingImage}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/10 text-gray-300 text-xs font-medium hover:bg-white/20 disabled:opacity-50 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
              </div>
            )}
            {/* Social Links - 2 rows matching image width */}
            <div className="w-32 sm:w-40">
              <div className="grid grid-cols-4 gap-1.5 w-full justify-items-center">
                {podcast.socialLinks.map((link, idx) => (
                  <a
                    key={`${link.platform}-${idx}`}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-8 h-8 rounded-lg dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/5 hover:bg-gray-100 dark:hover:bg-dld-white/10 border border-gray-200 dark:border-dld-white/10 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors"
                    title={link.name}
                  >
                    <SocialIcon platform={link.platform} customIconUrl={link.customIconUrl} />
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Middle: Info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-start gap-3 mb-1">
              {isEditingTitle && adminVisible ? (
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSaveTitle();
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        handleCancelEditTitle();
                      }
                    }}
                    placeholder="Podcast title"
                    autoFocus
                    className="px-2 py-1 text-2xl sm:text-3xl font-bold font-author rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white min-w-[240px]"
                  />
                  <button
                    onClick={handleSaveTitle}
                    disabled={isSavingTitle}
                    className="p-1 rounded text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 disabled:opacity-50"
                    title="Save"
                  >
                    {isSavingTitle ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  </button>
                  <button
                    onClick={handleCancelEditTitle}
                    disabled={isSavingTitle}
                    className="p-1 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                    title="Cancel"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <TitleTag className="text-3xl sm:text-4xl font-bold text-gray-900 dark:text-white font-author">
                  {podcast.name}
                </TitleTag>
              )}
              {adminVisible && !isEditingTitle && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="p-1.5 rounded-lg text-gray-400 hover:text-dld-violet hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors" title="Edit podcast">
                      <Pencil className="w-4 h-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-48">
                    {onTitleSave && (
                      <DropdownMenuItem onClick={handleStartEditTitle}>
                        <Pencil className="w-4 h-4 mr-2" />
                        Edit Title
                      </DropdownMenuItem>
                    )}
                    {onEditSocials && (
                      <DropdownMenuItem onClick={onEditSocials}>
                        <Share2 className="w-4 h-4 mr-2" />
                        Edit Socials
                      </DropdownMenuItem>
                    )}
                    {onSaveCategories && (
                      <DropdownMenuItem onClick={handleStartEditCategories}>
                        <Tag className="w-4 h-4 mr-2" />
                        Edit Categories
                      </DropdownMenuItem>
                    )}
                    {onDescriptionSave && (
                      <DropdownMenuItem onClick={handleStartEditDescription}>
                        <Info className="w-4 h-4 mr-2" />
                        Edit Description
                      </DropdownMenuItem>
                    )}
                    {onSeedHero && (
                      <DropdownMenuItem onClick={onSeedHero}>
                        <Sparkles className="w-4 h-4 mr-2" />
                        Seed with AI
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
            {/* Hosts are edited in Admin Hub → Manage → Podcast Hosts. */}
            <p className="text-dld-goldInk/70 text-sm mb-3">
              Hosted by{" "}
              {podcast.hosts.length > 0
                ? podcast.hosts.map((h, i) => (
                    <React.Fragment key={h.id}>
                      {i > 0 && (i === podcast.hosts.length - 1 ? " & " : ", ")}
                      <Link href={`/profiles/${h.slug}`} className="text-dld-goldInk hover:text-dld-gold1 transition-colors font-medium">
                        {h.name}
                      </Link>
                    </React.Fragment>
                  ))
                : podcast.host}
            </p>
            {/* Categories + tags, flattened into one row by TaxonomyChips — the same
                component the speaker page and episode hero use, so this reads
                identically everywhere a subject's taxonomy is shown. */}
            <TaxonomyChips categories={podcast.genreTags} tags={podcast.tags} max={6} className="mb-4 gap-1.5" />

            {/* Category editor inline panel */}
            {isEditingCategories && (
              <div className="mb-4 p-4 rounded-lg border border-dld-violet/20 bg-dld-violet/5">
                <div className="space-y-3">
                  <div>
                    <p className="text-sm font-medium text-gray-900 dark:text-white mb-2">Categories</p>
                    <div className="flex flex-wrap gap-1.5">
                      {editCategories.map((slug) => (
                        <Badge key={slug} variant="secondary" className="flex items-center gap-1">
                          {getCategoryLabel(slug)}
                          <button
                            onClick={() => handleRemoveCategory(slug)}
                            className="ml-1 text-xs hover:text-red-500 transition-colors"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </Badge>
                      ))}
                    </div>
                  </div>

                  {/* Category combobox */}
                  <div>
                    <Popover open={categoryComboboxOpen} onOpenChange={setCategoryComboboxOpen}>
                      <PopoverTrigger asChild>
                        <UIButton
                          variant="outline"
                          role="combobox"
                          aria-expanded={categoryComboboxOpen}
                          className="w-full justify-between font-normal"
                        >
                          <span className="flex-1 min-w-0 truncate text-left">
                            {categorySearch || "Add category..."}
                          </span>
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </UIButton>
                      </PopoverTrigger>
                      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                        <div className="flex items-center border-b px-3 py-2">
                          <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
                          <input
                            value={categorySearch}
                            onChange={(e) => setCategorySearch(e.target.value)}
                            placeholder="Search categories..."
                            className="flex h-8 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                          />
                        </div>
                        <ScrollArea className="h-[280px]">
                          {filteredCategories.length === 0 ? (
                            <p className="py-6 text-center text-sm text-muted-foreground">No categories found.</p>
                          ) : (
                            <div className="p-1 space-y-0.5">
                              {filteredCategories.map((cat) => (
                                <button
                                  key={cat.slug}
                                  onClick={() => {
                                    handleAddCategory(cat.slug);
                                    setCategoryComboboxOpen(false);
                                  }}
                                  className="w-full text-left px-2 py-2 rounded-sm text-sm hover:bg-accent hover:text-accent-foreground cursor-pointer transition-colors"
                                >
                                  {cat.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </ScrollArea>
                      </PopoverContent>
                    </Popover>
                  </div>

                  {/* Action buttons */}
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      onClick={handleSaveCategories}
                      disabled={isSavingCategories}
                      className="p-1 rounded text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 disabled:opacity-50"
                    >
                      {isSavingCategories ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    </button>
                    <button
                      onClick={handleCancelEditCategories}
                      disabled={isSavingCategories}
                      className="p-1 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
            {/* Zeitgeist Bio */}
            {isEditingDescription ? (
              <div className="mb-4 max-w-2xl">
                <textarea
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  rows={4}
                  className="w-full px-3 py-2 text-sm rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white resize-y leading-relaxed"
                  placeholder="Podcast description..."
                />
                <div className="flex items-center gap-2 mt-2">
                  <button
                    onClick={handleSaveDescription}
                    disabled={isSavingDescription}
                    className="p-1 rounded text-green-600 hover:bg-green-50 dark:hover:bg-green-900/20 disabled:opacity-50"
                  >
                    {isSavingDescription ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  </button>
                  <button
                    onClick={handleCancelEditDescription}
                    disabled={isSavingDescription}
                    className="p-1 rounded text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="mb-4 max-w-2xl">
                <p
                  ref={descRef}
                  className={`text-gray-700 dark:text-gray-300 text-sm leading-relaxed ${descExpanded ? "" : "line-clamp-2"}`}
                >
                  {podcast.zeitgeistBio}
                </p>
                {(descOverflows || descExpanded) && (
                  <button
                    onClick={() => setDescExpanded(!descExpanded)}
                    className="mt-1 flex items-center gap-1 text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
                  >
                    {descExpanded ? (
                      <>Less <ChevronUp className="w-3 h-3" /></>
                    ) : (
                      <>More <ChevronDown className="w-3 h-3" /></>
                    )}
                  </button>
                )}
              </div>
            )}
            {/* The show's numbers, one line under the description (2026-09-28). hero_sections still says
                whether it shows; its order against the activity feed no longer applies. A zero is left out: "0 fans"
                beside a thousand votes reads as broken, not as a fact worth the space. */}
            {(() => {
              if (heroConfig?.hero_sections?.find((sec) => sec.id === "stats")?.visible === false) return null;
              const cells = [
                heroConfig?.show_stat_nominations !== false && { label: stats.guestNominations === 1 ? "guest nominated" : "guests nominated", value: formatNumber(stats.guestNominations) },
                heroConfig?.show_stat_votes !== false && { label: stats.totalVotes === 1 ? "vote" : "votes", value: formatNumber(stats.totalVotes) },
                heroConfig?.show_stat_questions === true && { label: stats.questionsCovered === 1 ? "question" : "questions", value: formatNumber(stats.questionsCovered) },
                heroConfig?.show_stat_fans === true && { label: stats.activeFans === 1 ? "fan" : "fans", value: formatNumber(stats.activeFans) },
              ].filter((c): c is { label: string; value: string } => Boolean(c) && (c as { value: string }).value !== "0");
              if (cells.length === 0) return null;
              return (
                <div className="-mt-1 mb-2 flex flex-wrap items-baseline gap-x-5 gap-y-1" data-hero-stats>
                  {cells.map((c) => (
                    <span key={c.label} className="text-[14px] text-gray-500 dark:text-gray-400">
                      <span className="font-author text-[20px] font-semibold tabular-nums text-gray-900 dark:text-white">{c.value}</span> {c.label}
                    </span>
                  ))}
                </div>
              );
            })()}
          </div>

          {/* Right: top guests podium + CTA. On mobile this column stacks under
              the description, so the podium lands just above the button. */}
          <div className="flex flex-col gap-3 flex-shrink-0">
            {showTopGuests && (
              <TopThreePodium
                kind="person"
                items={topNominees.map((n) => ({ key: n.slug || n.xHandle || n.name, name: n.name, imageUrl: n.image || null, votes: n.voteCount }))}
                openLabel="See the guest ranking"
                loading={nominationsLoading}
                onOpen={() => onScrollTo?.("nominations")}
              />
            )}
            {/* Rally others removed per review 2026-08-11: one primary action
                on the hero. Sharing lives on the nav's share icon, which opens
                the same modal this button did. */}
            <Button variant="primary" size="lg" className="md:!h-9 md:!text-base" onClick={onSuggestGuest}>
              <ChevronUp className="w-4 h-4" />
              Nominate a Guest
            </Button>
          </div>
        </div>

        {/* Activity feed, placed by the hero_sections config. The stats line sits under the description now. */}
        {(() => {
          const DEFAULT_HERO_SECTIONS = [
            { id: "activity_feed" as const, visible: true, order: 1 },
            { id: "stats"         as const, visible: true, order: 2 },
          ];
          const savedSections = heroConfig?.hero_sections;
          const orderedSections = savedSections?.length
            ? (() => {
                const savedIds = new Set(savedSections.map((s) => s.id));
                const missing = DEFAULT_HERO_SECTIONS.filter((d) => !savedIds.has(d.id));
                return [...savedSections, ...missing].sort((a, b) => a.order - b.order);
              })()
            : DEFAULT_HERO_SECTIONS;

          return orderedSections.map((section) => {
            if (section.visible === false) return null;

            if (section.id === "activity_feed") {
              // If no hero_sections saved, fall back to legacy show_activity_feed flag
              if (!savedSections?.length && heroConfig?.show_activity_feed === false) return null;
              if (!children) return null;
              return <div key="activity_feed" className="mt-5">{children}</div>;
            }

            return null;
          });
        })()}

        {/* Top 3 cards: Guests, Questions, Fans — each gated on its own
            page_config.hero flag below (show_top_nominees / show_topics_questions /
            show_top_fans); the block itself is unconditional now.
            "Most Anticipated Guests" is permanently hidden: some podcasts still
            carry a legacy page_config.hero.show_top_nominees:true from before
            this default flipped, which kept re-showing it. Ignore the stored
            flag entirely rather than relying on a default no config can override. */}
        {(() => {
          const showNominees = false;
          const showTopics = heroConfig?.show_topics_questions === true;
          const showFans = heroConfig?.show_top_fans === true;
          if (!showNominees && !showTopics && !showFans) return null;
          return (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Top Guests */}
          {showNominees && <div onClick={() => onScrollTo?.("nominations")} className="rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 p-4 cursor-pointer hover:bg-gray-100 dark:hover:bg-dld-white/[0.06] hover:border-gray-300 dark:hover:border-dld-white/20 transition-all duration-200">
            <div className="flex items-center justify-between mb-3">
              <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Most Anticipated Guests</p>
              <button onClick={() => onScrollTo?.("nominations")} className="text-[11px] text-dld-violet hover:text-dld-violet/80 transition-colors">View all</button>
            </div>
            <div className="space-y-2">
              {nominationsLoading && topNominees.length === 0 ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-2.5 py-1.5 px-2 -mx-2">
                    <Skeleton className="w-3 h-3 rounded bg-gray-200 dark:bg-gray-800" />
                    <Skeleton className="w-8 h-8 rounded-full bg-gray-200 dark:bg-gray-800" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-24 rounded bg-gray-200 dark:bg-gray-800" />
                      <Skeleton className="h-2.5 w-16 rounded bg-gray-200 dark:bg-gray-800" />
                    </div>
                    <Skeleton className="h-4 w-8 rounded bg-gray-200 dark:bg-gray-800" />
                  </div>
                ))
              ) : (
              topNominees.slice(0, 3).map((nominee) => (
                <div key={nominee.slug ?? (nominee.xHandle || nominee.name)} className="flex items-center gap-2.5 py-1.5 px-2 -mx-2 rounded-lg hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] transition-colors">
                  <span className="text-[10px] font-bold text-gray-400 dark:text-gray-600 w-3">#{nominee.rank}</span>
                  <GoldRingAvatar name={nominee.name} imageUrl={nominee.image} size="sm" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{nominee.name}</p>
                    <div className="flex items-baseline gap-1.5">
                      <p className="text-[11px] text-gray-500">{nominee.field}</p>
                      <span className="relative top-[1px]" onClick={(e) => e.stopPropagation()}>
                        <NominationStatusBadge
                          podcastId={podcastId}
                          xHandle={nominee.xHandle}
                          status={nominee.nominationStatus || "accepted"}
                          statusUrl={nominee.statusUrl}
                          statusNote={nominee.statusNote}
                          isAdmin={isAdmin}
                          size="sm"
                        />
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center gap-0.5 text-dld-goldInk">
                      <ChevronUp className="w-3 h-3" />
                      <span className="text-xs font-semibold">{nominee.voteCount}</span>
                    </div>
                    <button onClick={(e) => { e.stopPropagation(); onShareItem?.({ type: "nominee", name: nominee.name, xHandle: nominee.xHandle, field: nominee.field, voteCount: nominee.voteCount, rank: nominee.rank, imageUrl: nominee.image }); }} className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-0.5">
                      <Share2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))
              )}
            </div>
          </div>}

          {/* Trending Topics and Questions */}
          {showTopics && <div onClick={() => onScrollTo?.("topics")} className="rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 p-4 cursor-pointer hover:bg-gray-100 dark:hover:bg-dld-white/[0.06] hover:border-gray-300 dark:hover:border-dld-white/20 transition-all duration-200">
            <div className="flex items-center justify-between mb-3">
              <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Trending Topics and Questions</p>
              <button onClick={() => onScrollTo?.("topics")} className="text-[11px] text-dld-violet hover:text-dld-violet/80 transition-colors">View all</button>
            </div>
            <div className="space-y-2">
              {topicsLoading && topTopics.length === 0 ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex items-start gap-2.5 py-1.5 px-2 -mx-2">
                    <Skeleton className="w-3 h-3 rounded bg-gray-200 dark:bg-gray-800 mt-0.5" />
                    <Skeleton className="w-6 h-6 rounded-full bg-gray-200 dark:bg-gray-800 shrink-0" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3.5 w-full rounded bg-gray-200 dark:bg-gray-800" />
                      <Skeleton className="h-2.5 w-20 rounded bg-gray-200 dark:bg-gray-800" />
                    </div>
                    <Skeleton className="h-4 w-8 rounded bg-gray-200 dark:bg-gray-800" />
                  </div>
                ))
              ) : (
              topTopics.slice(0, 3).map((topic, i) => (
                <div key={topic.id} className="flex items-start gap-2.5 py-1.5 px-2 -mx-2 rounded-lg hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] transition-colors">
                  <span className="text-[10px] font-bold text-gray-400 dark:text-gray-600 w-3 pt-0.5">#{i + 1}</span>
                  <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${
                    topic.type === "question" ? "bg-cyan-500/15" : "bg-amber-500/15"
                  }`}>
                    {topic.type === "question"
                      ? <HelpCircle className="w-3 h-3 text-cyan-500" />
                      : <Lightbulb className="w-3 h-3 text-amber-500" />
                    }
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-900 dark:text-white leading-snug line-clamp-3">{topic.text}</p>
                    <p className="text-[11px] text-gray-500 mt-0.5">{topic.submitter.name}</p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <div className="flex items-center gap-0.5 text-dld-violet">
                      <ChevronUp className="w-3 h-3" />
                      <span className="text-xs font-semibold">{topic.upvotes}</span>
                    </div>
                    <button onClick={(e) => { e.stopPropagation(); onShareItem?.({ type: "topic", text: topic.text, topicType: topic.type, upvotes: topic.upvotes, submitter: topic.submitter.name, guestContext: topic.guestContext }); }} className="text-gray-400 dark:text-gray-600 hover:text-dld-violet transition-colors p-0.5">
                      <Share2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))
              )}
            </div>
          </div>}

          {/* Featured Fans */}
          {showFans && <div onClick={() => onScrollTo?.("community")} className="rounded-xl dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 p-4 cursor-pointer hover:bg-gray-100 dark:hover:bg-dld-white/[0.06] hover:border-gray-300 dark:hover:border-dld-white/20 transition-all duration-200">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-1.5">
                <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">Featured Fans</p>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button onClick={(e) => e.stopPropagation()} className="text-gray-400 dark:text-gray-600 hover:text-gray-500 dark:hover:text-gray-400 transition-colors">
                      <Info className="w-3 h-3" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-[200px] text-center">
                    Earned by suggesting guests, asking great questions, and spreading the word
                  </TooltipContent>
                </Tooltip>
              </div>
              <button onClick={() => onScrollTo?.("community")} className="text-[11px] text-dld-violet hover:text-dld-violet/80 transition-colors">View all</button>
            </div>
            <div className="space-y-1">
              {contributorsLoading && topContributors.length === 0 ? (
                Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-2.5 py-1.5 px-2 -mx-2">
                    <Skeleton className="w-3 h-3 rounded bg-gray-200 dark:bg-gray-800" />
                    <Skeleton className="w-8 h-8 rounded-full bg-gray-200 dark:bg-gray-800" />
                    <Skeleton className="h-3.5 w-24 rounded bg-gray-200 dark:bg-gray-800 flex-1 max-w-[6rem]" />
                    <Skeleton className="h-4 w-10 rounded bg-gray-200 dark:bg-gray-800" />
                  </div>
                ))
              ) : (
              topContributors.slice(0, 3).map((contrib) => (
                <div key={contrib.user.handle} className="flex items-center gap-2.5 py-1.5 px-2 -mx-2 rounded-lg hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] transition-colors">
                  <span className="text-[10px] font-bold text-gray-400 dark:text-gray-600 w-3">#{contrib.rank}</span>
                  <HexagonVoterAvatar alt={contrib.user.name} initials={contrib.user.name.charAt(0)} size="sm" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{contrib.user.name}</p>
                  </div>
                  <div className="flex items-center gap-0.5 text-dld-goldInk flex-shrink-0">
                    <Trophy className="w-3 h-3" />
                    <span className="text-xs font-semibold">{formatNumber(contrib.points)}</span>
                  </div>
                </div>
              ))
              )}
            </div>
          </div>}
        </div>
          );
        })()}
      </div>
    </div>
    </TooltipProvider>
  );
}

const CRYPTO_BREAKDOWN = [
  { symbol: "ETH", amount: "1.2", icon: <svg className="w-3 h-3" viewBox="0 0 320 512" fill="currentColor"><path d="M311.9 260.8L160 353.6 8 260.8 160 0l151.9 260.8zM160 383.4L8 290.6 160 512l152-221.4-152 92.8z" /></svg>, color: "text-[#627EEA]" },
  { symbol: "BTC", amount: "0.02", icon: <svg className="w-3 h-3" viewBox="0 0 512 512" fill="currentColor"><path d="M504 256c0 137-111 248-248 248S8 393 8 256 119 8 256 8s248 111 248 248zm-141.7-35.3c4.9-33-20.2-50.7-54.6-62.6l11.2-44.7-27.3-6.8-10.9 43.5c-7.2-1.8-14.5-3.5-21.8-5.1l10.9-43.8-27.3-6.8-11.2 44.7c-5.9-1.3-11.7-2.7-17.4-4.1l0-.1-37.6-9.4-7.3 29.2s20.2 4.6 19.8 4.9c11 2.7 13 10 12.7 15.8l-12.7 51c.8.2 1.7.5 2.8.9-.9-.2-1.9-.5-2.9-.7l-17.8 71.5c-1.3 3.3-4.8 8.4-12.5 6.5.3.4-19.8-4.9-19.8-4.9l-13.5 31.3 35.5 8.9c6.6 1.7 13.1 3.4 19.4 5l-11.3 45.2 27.3 6.8 11.2-44.7a1038 1038 0 0021.9 5.6l-11.1 44.5 27.3 6.8 11.3-45.1c46.4 8.8 81.3 5.2 96-36.7 11.8-33.8-.6-53.3-25-66 17.8-4.1 31.2-15.8 34.7-39.9zm-62.2 87.2c-8.4 33.8-65.3 15.5-83.8 10.9l14.9-59.9c18.4 4.6 77.6 13.7 68.8 49zm8.4-87.7c-7.7 30.7-55 15.1-70.3 11.3l13.6-54.3c15.3 3.8 64.8 10.9 56.7 43z" /></svg>, color: "text-[#F7931A]" },
  { symbol: "USDC", amount: "1,250", icon: <svg className="w-3 h-3" viewBox="0 0 32 32" fill="currentColor"><path d="M16 32C7.163 32 0 24.837 0 16S7.163 0 16 0s16 7.163 16 16-7.163 16-16 16zm-1.5-5.2v1.6h3v-1.6c3.5-.6 5.5-2.8 5.5-5.7 0-4-3-5-6-5.7-2.2-.6-3.5-1-3.5-2.3s1.2-2.1 3-2.1c1.5 0 2.8.5 3.8 1.5l1.8-2.2c-1.3-1.2-2.8-1.8-4.6-2V8.8h-3v1.6c-3.2.6-5 2.7-5 5.3 0 3.8 2.9 4.8 5.8 5.5 2.3.6 3.7 1.1 3.7 2.5s-1.3 2.3-3.3 2.3c-1.8 0-3.5-.7-4.8-2l-2 2.2c1.5 1.4 3.4 2.2 5.6 2.6z" /></svg>, color: "text-[#2775CA]" },
  { symbol: "SOL", amount: "8.5", icon: <svg className="w-3 h-3" viewBox="0 0 397 312" fill="currentColor"><path d="M64.6 237.9c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1l62.7-62.7zm0-164c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1l62.7-62.7zM332.1 3.8c-2.4-2.4-5.7-3.8-9.2-3.8H5.5c-5.8 0-8.7 7-4.6 11.1l62.7 62.7c2.4 2.4 5.7 3.8 9.2 3.8h317.4c5.8 0 8.7-7 4.6-11.1L332.1 3.8z" /></svg>, color: "text-[#9945FF]" },
];

function CryptoBreakdown() {
  return (
    <div className="flex items-center justify-center gap-3 mt-2 flex-wrap">
      {CRYPTO_BREAKDOWN.map((c) => (
        <div key={c.symbol} className="flex items-center gap-1">
          <span className={c.color}>{c.icon}</span>
          <span className="text-[10px] text-gray-500 dark:text-gray-400">{c.amount} {c.symbol}</span>
        </div>
      ))}
    </div>
  );
}
