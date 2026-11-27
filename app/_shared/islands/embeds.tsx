"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import { imageUrlOr } from "@/lib/images/renderable";
import { useNearViewport } from "./warmImages";

/**
 * The Voices embeds, as client leaves — the only part of a Voices card that
 * needs JS. The card frame and its meta block stay server-rendered around them.
 * Markup and behaviour are the canonical cards' (`components/common/MediaCards.tsx`,
 * `components/petition/YouTubeEmbed.tsx`, the SDK loaders in `MediaGridBase.tsx`),
 * with one deliberate change: third-party embeds mount when scrolled near, not on
 * page load, so a fan who never reaches Voices never downloads TikTok/IG/FB code.
 */

// Same lazy player the canonical YouTubeEmbed uses.
const ReactPlayer = dynamic(() => import("react-player/youtube"), { ssr: false });
const TikTokEmbed = dynamic(() => import("react-social-media-embed").then((m) => m.TikTokEmbed), { ssr: false });

// Identical to the declaration in `components/common/MediaGridBase.tsx` (they
// merge), so this file type-checks on its own.
declare global {
  interface Window {
    instgrm?: {
      Embeds: {
        process: () => void;
      };
    };
    FB?: {
      init: (params: { xfbml?: boolean; version: string }) => void;
      XFBML?: {
        parse: (element?: HTMLElement) => void;
      };
    };
    fbAsyncInit?: () => void;
  }
}

// ─── YouTube ────────────────────────────────────────────────────────────────

export function YouTubePlayer({ url, videoId, title }: { url: string; videoId: string; title?: string }) {
  const [playing, setPlaying] = useState(false);
  return (
    <div className="overflow-hidden ">
      <div className="w-full relative" style={{ aspectRatio: "16/9" }}>
        {!playing ? (
          <div className="relative w-full h-full cursor-pointer group" onClick={() => setPlaying(true)}>
            <Image
              fill
              sizes="(min-width: 768px) 700px, 100vw"
              // hqdefault exists for every video; maxresdefault often does not, and its miss cost a second request.
              src={imageUrlOr(`https://img.youtube.com/vi/${videoId}/hqdefault.jpg`, "")}
              alt={title ?? "YouTube Video"}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 flex items-center justify-center bg-black bg-opacity-30 group-hover:bg-opacity-40 transition-all duration-200">
              <div className="bg-red-600 rounded-full p-4 group-hover:scale-110 transition-transform duration-200 shadow-lg">
                <Play className="h-8 w-8 text-white fill-white ml-1" />
              </div>
            </div>
            <div className="absolute bottom-3 right-3">
              <div className="bg-red-600 px-3 py-1.5 rounded-md text-white text-xs font-bold shadow-lg">YouTube</div>
            </div>
          </div>
        ) : (
          <ReactPlayer url={url} width="100%" height="100%" playing controls />
        )}
      </div>
    </div>
  );
}

// ─── X ──────────────────────────────────────────────────────────────────────

// ─── TikTok ─────────────────────────────────────────────────────────────────

export function TikTokPost({ url }: { url: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const near = useNearViewport(ref);
  return (
    <div ref={ref} data-embed="tiktok" className="min-h-[120px]">
      {near && <TikTokEmbed url={url} width="100%" height="100%" />}
    </div>
  );
}

// ─── Instagram ──────────────────────────────────────────────────────────────

const IG_SRC = "https://www.instagram.com/embed.js";

export function InstagramPost({ url }: { url: string }) {
  const ref = useRef<HTMLQuoteElement | null>(null);
  const near = useNearViewport(ref);
  useEffect(() => {
    if (!near) return;
    if (window.instgrm?.Embeds) {
      window.instgrm.Embeds.process();
      return;
    }
    if (document.querySelector(`script[src="${IG_SRC}"]`)) return;
    const script = document.createElement("script");
    script.src = IG_SRC;
    script.async = true;
    script.onload = () => setTimeout(() => window.instgrm?.Embeds.process(), 100);
    document.body.appendChild(script);
  }, [near]);

  return (
    <blockquote
      ref={ref}
      className="instagram-media rounded-2xl overflow-hidden"
      data-instgrm-permalink={url}
      data-instgrm-version="14"
      data-theme="dark"
      data-instgrm-captioned=""
      style={{
        background: "#000",
        border: 0,
        borderRadius: "1rem",
        boxShadow: "0 0 1px 0 rgba(255,255,255,0.1),0 1px 10px 0 rgba(255,255,255,0.05)",
        margin: "0",
        maxWidth: "540px",
        minWidth: "326px",
        padding: 0,
        width: "100%",
      }}
    >
      <div style={{ padding: "16px", color: "#fff", textAlign: "center", background: "#171226", borderRadius: "1rem" }}>
        <p>Loading Instagram post...</p>
        <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: "#1da1f2", textDecoration: "none" }}>
          View on Instagram
        </a>
      </div>
    </blockquote>
  );
}

// ─── Facebook ───────────────────────────────────────────────────────────────

export function FacebookPost({ url }: { url: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const near = useNearViewport(ref);
  useEffect(() => {
    const el = ref.current;
    if (!near || !el) return;
    // fb-post only accepts a fixed pixel width (350-750): bake the column's.
    const w = el.parentElement?.getBoundingClientRect().width ?? 0;
    if (w > 0) el.setAttribute("data-width", String(Math.max(350, Math.min(750, Math.floor(w)))));
    if (window.FB?.XFBML?.parse) {
      window.FB.XFBML.parse();
      return;
    }
    window.fbAsyncInit = () => {
      window.FB?.init({ xfbml: true, version: "v19.0" });
      window.FB?.XFBML?.parse?.();
    };
    if (!document.getElementById("facebook-jssdk")) {
      const script = document.createElement("script");
      script.id = "facebook-jssdk";
      script.async = true;
      script.crossOrigin = "anonymous";
      script.src = "https://connect.facebook.net/en_US/sdk.js";
      document.body.appendChild(script);
    }
  }, [near, ref]);

  return <div ref={ref} className="fb-post" data-href={url} data-width="500" data-show-text="true" />;
}
