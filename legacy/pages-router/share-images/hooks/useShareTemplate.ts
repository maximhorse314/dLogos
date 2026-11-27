/**
 * useShareTemplate
 *
 * Central hook for managing the share template flow:
 * - Tone selection (instant preview update)
 * - Custom text with content hashing
 * - Image generation via /api/v2/share-image/generate
 * - Job polling via /api/v2/share-image/status?requestId=xxx
 * - Edge cache pre-warming via /api/v2/share-image/prewarm
 *
 * On mount (when enabled): check/generate for default tone.
 * On tone change: update preview instantly, check/generate for new tone.
 * On custom text change: compute hash, update preview, check/generate.
 */

import { useState, useEffect, useRef, useCallback } from "react";
import {
  ShareToneId,
  ShareTemplateId,
  ShareImageContext,
} from "@/lib/share-templates/types";
import {
  SHARE_TONES,
  DEFAULT_TONE,
  toShareParamCode,
} from "@/lib/share-templates/config";
import { computeShareHash } from "@/legacy/pages-router/share-images/lib/share-templates/hash";

// ─── Types ───────────────────────────────────────────────────────────────────

interface UseShareTemplateOptions {
  templateId: ShareTemplateId;
  context: ShareImageContext;
  initialTone?: ShareToneId;
  /** Base URL for the shared link (without ?t= param) */
  baseShareUrl: string;
  /** Set false until required data is loaded. Default: true. */
  enabled?: boolean;
}

interface UseShareTemplateResult {
  currentTone: ShareToneId;
  setTone: (tone: ShareToneId) => void;
  toneConfig: (typeof SHARE_TONES)[ShareToneId];
  customText: string;
  setCustomText: (text: string) => void;
  previewContext: ShareImageContext;
  /** URL of the generated server image (null while generating) */
  generatedImageUrl: string | null;
  isGenerating: boolean;
  generateImage: () => Promise<void>;
  /** Fire-and-forget pre-warm — call on share button tap */
  triggerSharePrewarm: () => void;
  shareUrl: string;
  templateParam: string;
}

// ─── API Helpers ─────────────────────────────────────────────────────────────

interface GenerateResult {
  imageUrl: string | null;
  templateParam: string | null;
  cached: boolean;
  requestId: string | null;
}

async function requestGenerate(
  templateId: ShareTemplateId,
  toneId: ShareToneId,
  context: ShareImageContext,
  hash?: string,
  customText?: string,
): Promise<GenerateResult> {
  try {
    const body: Record<string, unknown> = {
      templateId,
      toneId,
      customText: customText || undefined,
      hash: hash || undefined,
    };

    if ("podcastSlug" in context) body.podcastSlug = context.podcastSlug;
    if ("xHandle" in context) body.xHandle = context.xHandle;

    const res = await fetch("/api/v2/share-image/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      return { imageUrl: null, templateParam: null, cached: false, requestId: null };
    }

    const json = await res.json();
    return {
      imageUrl: json?.data?.imageUrl ?? null,
      templateParam: json?.data?.templateParam ?? null,
      cached: json?.data?.cached ?? false,
      requestId: json?.data?.requestId ?? null,
    };
  } catch {
    return { imageUrl: null, templateParam: null, cached: false, requestId: null };
  }
}

async function pollJobStatus(
  requestId: string,
): Promise<{ status: string; publicUrl?: string }> {
  try {
    const res = await fetch(
      `/api/v2/share-image/status?requestId=${encodeURIComponent(requestId)}`,
    );
    if (!res.ok) return { status: "failed" };
    const json = await res.json();
    return {
      status: json?.data?.status ?? "failed",
      publicUrl: json?.data?.publicUrl,
    };
  } catch {
    return { status: "failed" };
  }
}

// ─── Hook ────────────────────────────────────────────────────────────────────

export function useShareTemplate({
  templateId,
  context,
  initialTone,
  baseShareUrl,
  enabled = true,
}: UseShareTemplateOptions): UseShareTemplateResult {
  const [currentTone, setCurrentTone] = useState<ShareToneId>(
    initialTone ?? DEFAULT_TONE,
  );
  const [customText, setCustomTextState] = useState("");
  const [templateParam, setTemplateParam] = useState<string>(
    toShareParamCode(templateId, initialTone ?? DEFAULT_TONE),
  );
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(
    null,
  );
  const [isGenerating, setIsGenerating] = useState(false);

  // Track active generation to avoid races when tone changes quickly
  const activeParamRef = useRef<string | null>(null);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Cleanup polling ────────────────────────────────────────────────────────

  const stopPolling = useCallback(() => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
    if (pollTimeoutRef.current) {
      clearTimeout(pollTimeoutRef.current);
      pollTimeoutRef.current = null;
    }
  }, []);

  // ── Poll Go job until done ─────────────────────────────────────────────────

  const startPolling = useCallback(
    (param: string, requestId: string) => {
      stopPolling();
      activeParamRef.current = param;

      const interval = setInterval(async () => {
        if (activeParamRef.current !== param) {
          clearInterval(interval);
          return;
        }

        const result = await pollJobStatus(requestId);

        if (result.status === "done" && result.publicUrl) {
          stopPolling();
          if (activeParamRef.current === param) {
            setGeneratedImageUrl(result.publicUrl);
            setIsGenerating(false);
          }
        } else if (result.status === "failed") {
          stopPolling();
          if (activeParamRef.current === param) {
            setIsGenerating(false);
          }
        }
      }, 1_500);

      pollIntervalRef.current = interval;

      // Give up after 45s
      pollTimeoutRef.current = setTimeout(() => {
        stopPolling();
        if (activeParamRef.current === param) {
          setIsGenerating(false);
        }
      }, 45_000);
    },
    [stopPolling],
  );

  // ── Core generate flow ─────────────────────────────────────────────────────

  const generateForParam = useCallback(
    async (param: string, tone: ShareToneId, hash?: string, text?: string) => {
      activeParamRef.current = param;
      setIsGenerating(true);

      const result = await requestGenerate(
        templateId,
        tone,
        context,
        hash,
        text,
      );

      // Bail if tone changed while we were waiting
      if (activeParamRef.current !== param) return;

      if (result.cached && result.imageUrl) {
        setGeneratedImageUrl(result.imageUrl);
        setIsGenerating(false);
        return;
      }

      if (result.requestId) {
        startPolling(param, result.requestId);
      } else {
        // No requestId returned — generation failed silently
        setIsGenerating(false);
      }
    },
    [templateId, context, startPolling],
  );

  // ── On mount / enabled change ──────────────────────────────────────────────

  useEffect(() => {
    if (!enabled) return;

    const initialParam = toShareParamCode(templateId, currentTone);
    setTemplateParam(initialParam);
    setGeneratedImageUrl(null);
    generateForParam(initialParam, currentTone);

    return () => stopPolling();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  // ── Tone change ────────────────────────────────────────────────────────────

  const setTone = useCallback(
    (tone: ShareToneId) => {
      setCurrentTone(tone);
      setCustomTextState("");
      setGeneratedImageUrl(null);
      stopPolling();

      const param = toShareParamCode(templateId, tone);
      setTemplateParam(param);

      if (enabled) {
        generateForParam(param, tone);
      }
    },
    [templateId, enabled, generateForParam, stopPolling],
  );

  // ── Custom text change ─────────────────────────────────────────────────────

  const setCustomText = useCallback(
    async (text: string) => {
      setCustomTextState(text);
      setGeneratedImageUrl(null);
      stopPolling();

      if (!text.trim()) {
        const param = toShareParamCode(templateId, currentTone);
        setTemplateParam(param);
        if (enabled) generateForParam(param, currentTone);
        return;
      }

      const hash = await computeShareHash({
        templateId,
        toneId: currentTone,
        customText: text,
        contextKey:
          "podcastSlug" in context && "xHandle" in context
            ? `${context.podcastSlug}/${context.xHandle}`
            : undefined,
      });

      setTemplateParam(hash);
      if (enabled) generateForParam(hash, currentTone, hash, text);
    },
    [templateId, currentTone, context, enabled, generateForParam, stopPolling],
  );

  // ── Manual generate trigger ────────────────────────────────────────────────

  const generateImage = useCallback(async () => {
    await generateForParam(templateParam, currentTone);
  }, [generateForParam, templateParam, currentTone]);

  // ── Pre-warm helper — call on share button tap ─────────────────────────────

  const triggerSharePrewarm = useCallback(() => {
    fetch(
      `/api/v2/share-image/prewarm?url=${encodeURIComponent(
        `${baseShareUrl}?t=${templateParam}`,
      )}`,
    ).catch(() => {});
  }, [baseShareUrl, templateParam]);

  // ── Build preview context ──────────────────────────────────────────────────

  const previewContext: ShareImageContext = {
    ...context,
    toneId: currentTone,
    customText: customText || undefined,
  };

  return {
    currentTone,
    setTone,
    toneConfig: SHARE_TONES[currentTone],
    customText,
    setCustomText,
    previewContext,
    generatedImageUrl,
    isGenerating,
    generateImage,
    triggerSharePrewarm,
    shareUrl: `${baseShareUrl}?t=${templateParam}`,
    templateParam,
  };
}
