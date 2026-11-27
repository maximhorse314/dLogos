import React, { useState, useEffect } from "react";
import { Globe, Rss, Plus, X, Upload, ChevronDown } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/atoms/button/Button";
import { useAccessToken } from "@/hooks/useAccessToken";
import { toast } from "@/components/ui/use-toast";
import type { V3SocialLink, V3PlatformKey } from "@/components/podcast/v3/types";

// ─── Predefined platform icon set ─────────────────────────────────────────

const PLATFORMS: { key: V3PlatformKey; label: string }[] = [
  { key: "website", label: "Website" },
  { key: "x", label: "X (Twitter)" },
  { key: "youtube", label: "YouTube" },
  { key: "apple", label: "Apple Podcasts" },
  { key: "spotify", label: "Spotify" },
  { key: "substack", label: "Substack" },
  { key: "rss", label: "RSS" },
  { key: "instagram", label: "Instagram" },
  { key: "tiktok", label: "TikTok" },
];

/** Additional platforms available in the icon picker for custom rows */
const EXTRA_PLATFORMS: { key: V3PlatformKey; label: string }[] = [
  { key: "linkedin", label: "LinkedIn" },
  { key: "discord", label: "Discord" },
  { key: "reddit", label: "Reddit" },
  { key: "linktree", label: "Linktree" },
  { key: "facebook", label: "Facebook" },
  { key: "twitch", label: "Twitch" },
  { key: "pinterest", label: "Pinterest" },
  { key: "patreon", label: "Patreon" },
  { key: "github", label: "GitHub" },
  { key: "threads", label: "Threads" },
  { key: "bluesky", label: "BlueSky" },
  { key: "custom", label: "Custom Icon" },
];

// ─── SVG icon helpers ──────────────────────────────────────────────────────

export function PlatformIcon({
  platform,
  customIconUrl,
  className = "w-4 h-4",
}: {
  platform: V3PlatformKey | string;
  customIconUrl?: string;
  className?: string;
}) {
  const cls = className;
  if (platform === "custom" && customIconUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={customIconUrl} alt="custom icon" className={cls} style={{ objectFit: "contain" }} />;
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
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 0C8.74 0 8.333.015 7.053.072 5.775.132 4.905.333 4.14.63c-.789.306-1.459.717-2.126 1.384S.935 3.35.63 4.14C.333 4.905.131 5.775.072 7.053.012 8.333 0 8.74 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.74 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 2.16c3.203 0 3.585.016 4.85.071 3.252.148 4.771 1.691 4.919 4.919.057 1.265.069 1.645.069 4.849 0 3.205-.012 3.585-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0 3.678c-3.405 0-6.162 2.76-6.162 6.162 0 3.405 2.76 6.162 6.162 6.162 3.405 0 6.162-2.76 6.162-6.162 0-3.405-2.76-6.162-6.162-6.162zM12 16c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
        </svg>
      );
    case "tiktok":
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="currentColor">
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

// ─── Custom link row ───────────────────────────────────────────────────────

interface CustomLink {
  id: string;
  platform: V3PlatformKey;
  customIconUrl?: string;
  name: string;
  url: string;
  /** dropdown open state */
  pickerOpen?: boolean;
}

interface IconPickerProps {
  selectedPlatform: V3PlatformKey;
  customIconUrl?: string;
  onSelect: (platform: V3PlatformKey) => void;
  onUpload: (dataUrl: string) => void;
}

function IconPicker({ selectedPlatform, customIconUrl, onSelect, onUpload }: IconPickerProps) {
  const [open, setOpen] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      onUpload(dataUrl);
      onSelect("custom");
      setOpen(false);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="w-8 h-8 flex items-center justify-center rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors flex-shrink-0"
          title="Choose icon"
        >
          <PlatformIcon
            platform={selectedPlatform}
            customIconUrl={customIconUrl}
            className="w-4 h-4 text-gray-500"
          />
          <ChevronDown className="w-2.5 h-2.5 text-gray-400 ml-0.5 flex-shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-64 p-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl"
      >
        <p className="text-xs text-gray-400 px-1 pb-1.5">Select an icon</p>
        <div className="grid grid-cols-5 gap-1 mb-2">
          {EXTRA_PLATFORMS.filter((p) => p.key !== "custom").map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => {
                onSelect(p.key);
                setOpen(false);
              }}
              className={`flex flex-col items-center gap-0.5 p-1.5 rounded hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors ${
                selectedPlatform === p.key ? "bg-gray-100 dark:bg-gray-800" : ""
              }`}
              title={p.label}
            >
              <PlatformIcon platform={p.key} className="w-4 h-4 text-gray-600 dark:text-gray-300" />
              <span className="text-[9px] text-gray-500 truncate w-full text-center leading-tight">
                {p.label}
              </span>
            </button>
          ))}
        </div>
        <div className="border-t border-gray-200 dark:border-gray-700 pt-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload custom icon
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ─── Main modal ────────────────────────────────────────────────────────────

interface EditSocialLinksModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  podcastId: string;
  currentLinks: V3SocialLink[];
  onSuccess: (links: Array<{ name: string; url: string; platform?: string; custom_icon_url?: string }>) => void;
}

export function EditSocialLinksModal({
  open,
  onOpenChange,
  podcastId,
  currentLinks,
  onSuccess,
}: EditSocialLinksModalProps) {
  const { accessToken } = useAccessToken();
  const [isSaving, setIsSaving] = useState(false);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [customLinks, setCustomLinks] = useState<CustomLink[]>([]);
  const prevOpenRef = React.useRef(false);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      // Track which link indices have been consumed by predefined slots
      const consumedIndices = new Set<number>();

      // Populate predefined platform URLs — first unconsumed match per platform
      const initial: Record<string, string> = {};
      for (const p of PLATFORMS) {
        const idx = currentLinks.findIndex(
          (l, i) => l.platform === p.key && !consumedIndices.has(i)
        );
        if (idx !== -1) {
          initial[p.key] = currentLinks[idx].url;
          consumedIndices.add(idx);
        } else {
          initial[p.key] = "";
        }
      }
      setUrls(initial);

      // All non-consumed links go to the custom section — preserving extras
      // (e.g. a second YouTube link the user deliberately added as a custom row)
      const savedCustom: CustomLink[] = currentLinks
        .filter((_, i) => !consumedIndices.has(i))
        .map((l) => ({
          id: crypto.randomUUID(),
          platform: l.platform,
          customIconUrl: l.customIconUrl,
          name: l.name,
          url: l.url,
        }));
      setCustomLinks(savedCustom);
    }
    prevOpenRef.current = open;
  }, [open, currentLinks]);

  const addCustomLink = () => {
    setCustomLinks((prev) => [
      ...prev,
      { id: crypto.randomUUID(), platform: "linkedin", name: "", url: "" },
    ]);
  };

  const removeCustomLink = (id: string) => {
    setCustomLinks((prev) => prev.filter((l) => l.id !== id));
  };

  const updateCustomLink = (id: string, updates: Partial<CustomLink>) => {
    setCustomLinks((prev) => prev.map((l) => (l.id === id ? { ...l, ...updates } : l)));
  };

  const handleSave = async () => {
    if (!accessToken) {
      toast({ variant: "destructive", title: "Not authenticated" });
      return;
    }

    // Predefined platform links (non-empty). Persist `platform` explicitly
    // (matching the custom-links branch below) so the icon shown is always the
    // one the admin picked from this list, not a URL-pattern guess made on the
    // next render (components/podcast/v3/socialPlatform.ts::inferPlatformFromUrl).
    const predefinedSocialLinks = PLATFORMS.filter((p) => urls[p.key]?.trim()).map((p) => ({
      name: p.label,
      url: urls[p.key].trim(),
      platform: p.key,
    }));

    // Custom links (non-empty URL)
    const customSocialLinks = customLinks
      .filter((l) => l.url.trim())
      .map((l) => {
        const platformMeta = EXTRA_PLATFORMS.find((p) => p.key === l.platform);
        const name = l.name.trim() || platformMeta?.label || "Link";
        const entry: { name: string; url: string; platform?: string; custom_icon_url?: string } = {
          name,
          url: l.url.trim(),
          // Always persist the selected platform so icons survive a page reload
          platform: l.platform,
        };
        if (l.platform === "custom" && l.customIconUrl) {
          entry.custom_icon_url = l.customIconUrl;
        }
        return entry;
      });

    const socialLinks = [...predefinedSocialLinks, ...customSocialLinks];

    setIsSaving(true);
    try {
      const res = await fetch(`/api/v2/admin/podcasts?id=${podcastId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ social_links: socialLinks }),
      });
      if (res.ok) {
        toast({ title: "Social links updated" });
        onSuccess(socialLinks);
        onOpenChange(false);
      } else {
        const data = await res.json();
        toast({ variant: "destructive", title: data.error || "Failed to update" });
      }
    } catch {
      toast({ variant: "destructive", title: "Failed to update social links" });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit Social Links</DialogTitle>
        </DialogHeader>

        <div className="space-y-3 py-2 max-h-[60vh] overflow-y-auto pr-1">
          {/* Predefined platforms */}
          {PLATFORMS.map((p) => (
            <div key={p.key} className="flex items-center gap-3">
              <PlatformIcon platform={p.key} className="w-4 h-4 text-gray-500 flex-shrink-0" />
              <label className="text-sm text-gray-600 dark:text-gray-400 w-28 flex-shrink-0">
                {p.label}
              </label>
              <input
                type="url"
                value={urls[p.key] ?? ""}
                onChange={(e) => setUrls((prev) => ({ ...prev, [p.key]: e.target.value }))}
                placeholder="https://..."
                className="flex-1 px-2 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder:text-gray-400"
              />
            </div>
          ))}

          {/* Custom links */}
          {customLinks.length > 0 && (
            <div className="border-t border-gray-200 dark:border-gray-700 pt-3 space-y-3">
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                Custom links
              </p>
              {customLinks.map((link) => (
                <div key={link.id} className="flex items-center gap-2">
                  {/* Icon picker */}
                  <IconPicker
                    selectedPlatform={link.platform}
                    customIconUrl={link.customIconUrl}
                    onSelect={(platform) => updateCustomLink(link.id, { platform })}
                    onUpload={(dataUrl) =>
                      updateCustomLink(link.id, { customIconUrl: dataUrl, platform: "custom" })
                    }
                  />
                  {/* Name */}
                  <input
                    type="text"
                    value={link.name}
                    onChange={(e) => updateCustomLink(link.id, { name: e.target.value })}
                    placeholder="Name"
                    className="w-24 flex-shrink-0 px-2 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder:text-gray-400"
                  />
                  {/* URL */}
                  <input
                    type="url"
                    value={link.url}
                    onChange={(e) => updateCustomLink(link.id, { url: e.target.value })}
                    placeholder="https://..."
                    className="flex-1 min-w-0 px-2 py-1.5 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder:text-gray-400"
                  />
                  {/* Remove */}
                  <button
                    type="button"
                    onClick={() => removeCustomLink(link.id)}
                    className="flex-shrink-0 p-1 rounded text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                    title="Remove"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter className="flex items-center justify-between !flex-row">
          {/* + button bottom left */}
          <button
            type="button"
            onClick={addCustomLink}
            disabled={isSaving}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-sm text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white border border-dashed border-gray-300 dark:border-gray-600 rounded hover:border-gray-400 dark:hover:border-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors disabled:opacity-50"
            title="Add custom link"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add link</span>
          </button>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleSave} disabled={isSaving}>
              {isSaving ? "Saving..." : "Save"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
