"use client";

import Image from "next/image";
import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Text from "@/components/ui/atoms/typography/Text";
import { getFOMOMilestone } from "@/lib/nomination/fomoMilestone";
import { Card, CardContent } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/atoms/button/Button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Pencil1Icon,
  Share1Icon,
  ChatBubbleIcon,
  Cross2Icon,
  PersonIcon,
  CheckIcon,
  CameraIcon,
} from "@radix-ui/react-icons";
import { Info, Loader2, Wand2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { NominationSignedCard, VOTE_CARD_PADDING, VOTE_CARD_SURFACE } from "./NominationSignedCard";
import { NominationBackingRow } from "./NominationBackingRow";
import { NOMINATION_RAIL_COPY as RAIL_COPY } from "./nominationPledgeCopy";
import { profileService } from "@/services/profileService";
import { frontendAuthService } from "@/services/frontendAuthService";
import { getFEAccessToken } from "@/utils/auth";
import { updateUserInfo } from "@/utils/userStorage";
import { shallowLoginEmail } from "@/utils/auth/shallowLoginEmail";
import { toast } from "sonner";
import { useTwitter } from "@/hooks/useTwitter";
import { useGoogle } from "@/hooks/useGoogle";
import { setPendingSign } from "@/utils/pendingNominationSign";
import { postNominationSignature } from "@/lib/nomination/postNominationSignature";
import type { UserIdentity } from "@/interfaces/petition";
import type { Podcast } from "@/interfaces/podcast";
// Note: User data is passed via props (userFirstName, userLastName, userEmail, userImageUrl)

interface SignedSignatureData {
  id: string;
  invite_code: string;
  first_name: string;
  signature_number: number;
}

interface SignerStats {
  signature_number: number;
  total_signatures: number;
  signatures_since_you: number;
  share_views: number;
  next_milestone: number | null;
  signatures_to_milestone: number | null;
  days_since_signed: number;
}

interface NominationSignFormProps {
  podcastId: string;
  xHandle: string;
  speakerName: string;
  signatureCount: number;
  /** Full podcast + speaker identity, when the caller has them handy. Routes
   *  the vote through the shared postNominationSignature() chokepoint (same
   *  place quick-vote/engage-modal votes go through — PostHog + Meta Pixel
   *  capture, and the default-share-image refresh) instead of this
   *  component's own bare fetch. Falls back to the bare fetch when either is
   *  omitted. */
  podcast?: Podcast;
  speaker?: UserIdentity;
  onSignSuccess: (signature: {
    id: string;
    invite_code: string;
    first_name: string;
    last_name: string;
    email: string;
    signature_number: number;
    already_signed?: boolean;
    comment?: string;
  }) => void;
  // Signed state props
  hasSigned?: boolean;
  signatureData?: SignedSignatureData | null;
  signerStats?: SignerStats | null;
  onVoiceClick?: () => void;
  onShareClick?: () => void;
  /** Share nomination modal (with guest/podcast images) - used before signing */
  onShareNominationClick?: () => void;
  onShapeClick?: () => void;
  /** When provided, intercepts the primary Vote button click (unsigned state)
   *  so the caller can open the engage modal instead of submitting inline. */
  onVote?: () => void;
  /** Called when the user is unsigned but has filled in valid first/last/email
   *  in the inline form. Parent does shallow login + triggers the engage flow.
   *  When omitted, the Vote button falls back to onVote regardless of auth.
   *
   *  AWAITED. Both callers are async (mint, then open the flow) and the button stays in its
   *  working state until the returned promise settles, so the type has to admit one. A
   *  synchronous adapter still works and simply settles immediately. */
  onQuickVoteWithCredentials?: (creds: {
    firstName: string;
    lastName: string;
    email: string;
  }) => void | Promise<void>;
  /** Whether a user is signed in (shallow or deep). When true, Vote uses
   *  onVote directly. When false + onQuickVoteWithCredentials provided,
   *  the inline-form path runs. */
  isSignedIn?: boolean;
  // Pre-fill from profile
  userFirstName?: string;
  userLastName?: string;
  userEmail?: string;
  userImageUrl?: string;
  userId?: string;
  onImageUpload?: (imageUrl: string) => void;
  /** Referral code from URL param (?ref=XXX) for tracking who referred this signer */
  referrerCode?: string;
  /** Mobile-optimized flow: card shows only count + progress + big Vote button.
   *  Tapping Vote opens a bottom sheet that contains the name/email/comment
   *  fields and the final Vote submit. Used by the lg:hidden mobile instance
   *  on the guest page; desktop sidebar leaves this false. */
  mobileSheetMode?: boolean;
  /** The recent-votes list, rendered at the bottom of the card in both states. */
  recentVotes?: React.ReactNode;
  /* ── The backing row (AR-7), shared with the voted card ─────────────────
     Both are passed straight through to `NominationBackingRow`, which owns
     what each state means. Undefined handlers mean the control does not render:
     the page gates Pledge on the show's `pledge_enabled` plus the cutover flag,
     and Boost on the show's `boost_enabled`. Neither gates on a vote (t123). */
  onPledge?: () => void;
  onBoost?: () => void;
  /* ── The voted card's secondary row (v3(c)) ─────────────────────────────
     Forwarded to `NominationSignedCard`, which is what this component renders
     once the viewer has voted. */
  onRecordClick?: () => void;
  onWriteClick?: () => void;
  /** Item 29: rally from the fan's own position. Forwarded to the voted card. */
  onVoterNumberClick?: (voterNumber: number) => void;
}

// Format helpers
function formatCount(count: number): string {
  if (count >= 1000000) {
    return `${(count / 1000000).toFixed(1)}M`;
  }
  if (count >= 1000) {
    return `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}K`;
  }
  return count.toLocaleString();
}

function InfoHint({ text, ariaLabel }: { text: string; ariaLabel: string }) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const show = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    setCoords({ top: rect.top, left: rect.left + rect.width / 2 });
    setOpen(true);
  };

  const hide = () => setOpen(false);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
        className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 transition-colors"
        aria-label={ariaLabel}
      >
        <Info className="w-3 h-3" />
      </button>
      {mounted && open && coords &&
        createPortal(
          <div
            role="tooltip"
            style={{ top: coords.top - 8, left: coords.left, position: "fixed" }}
            className="z-[100] -translate-x-1/2 -translate-y-full pointer-events-none w-[240px] rounded-md bg-gray-900 text-white text-xs px-3 py-2 shadow-lg dark:bg-gray-800 dark:border dark:border-dld-white/10"
          >
            {text}
          </div>,
          document.body
        )}
    </>
  );
}

export function NominationSignForm({
  podcastId,
  xHandle,
  speakerName,
  signatureCount,
  podcast,
  speaker,
  onSignSuccess,
  hasSigned = false,
  signatureData,
  signerStats,
  onVoiceClick,
  onShareClick,
  onShareNominationClick,
  onShapeClick,
  onVote,
  onQuickVoteWithCredentials,
  isSignedIn,
  userFirstName,
  userLastName,
  userEmail,
  userImageUrl,
  userId,
  onImageUpload,
  referrerCode,
  mobileSheetMode = false,
  recentVotes,
  onPledge,
  onBoost,
  onRecordClick,
  onWriteClick,
  onVoterNumberClick,
}: NominationSignFormProps) {
  // Form state
  const [firstName, setFirstName] = useState(userFirstName || "");
  const [lastName, setLastName] = useState(userLastName || "");
  const [email, setEmail] = useState(userEmail || "");
  const [isPublic, setIsPublic] = useState(true);
  const [comment, setComment] = useState("");
  const [showCommentField, setShowCommentField] = useState(false);
  // Mobile bottom-sheet open state (only used when mobileSheetMode is true).
  const [isMobileSheetOpen, setIsMobileSheetOpen] = useState(false);
  // Sticky-vote-bar visibility, driven by IntersectionObserver below. Shows
  // once the inline Vote button card has scrolled out of view on mobile so the
  // user always has a one-tap path to vote.
  const [showStickyVote, setShowStickyVote] = useState(false);
  const inlineCardRef = useRef<HTMLDivElement>(null);
  // First name input ref so the mobile bottom sheet can autofocus it on open.
  const firstNameRef = useRef<HTMLInputElement>(null);
  // iOS Safari keyboard "warmer". iOS only opens the soft keyboard when
  // `.focus()` runs inside a user gesture; by the time Radix's onOpenAutoFocus
  // fires, the gesture is long gone. We focus this hidden input synchronously
  // on tap to keep the keyboard active, then transfer focus to the real input
  // once the sheet mounts.
  const keyboardWarmerRef = useRef<HTMLInputElement>(null);

  // User info pill state (collapsed/expanded)
  const [isUserInfoExpanded, setIsUserInfoExpanded] = useState(false);

  // Avatar upload state
  const [avatarUrl, setAvatarUrl] = useState<string | null>(userImageUrl || null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  // Tracks whether the rendered <img> failed to load. Reset whenever the URL
  // changes (e.g. after upload). When true we render the initials fallback.
  const [avatarErrored, setAvatarErrored] = useState(false);
  useEffect(() => { setAvatarErrored(false); }, [avatarUrl]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /**
   * ONE GESTURE, MINT THROUGH ADVANCE.
   *
   * `isSigning` covers the inline POST path (`handleSubmit`). This covers the OTHER path:
   * a signed-out fan pressing Vote on a card wired to `onQuickVoteWithCredentials`, where
   * the adapter mints a shallow identity and then opens the flow.
   *
   * IT EXISTS BECAUSE THAT CLICK USED TO LOOK LIKE NOTHING HAPPENED. The adapter was called
   * and never awaited, so for the whole `/api/v2/auth` round trip the button still read
   * "Vote" and was still enabled; when the mint landed, `saveUserInfo` re-rendered this card
   * with prefilled props and the fields the fan had just typed into collapsed into the
   * identity pill. A card that visibly restructures under the cursor while the control that
   * caused it sits idle reads as a failed click, so fans pressed Vote a second time -- which
   * is the founder's 2026-08-19 report. Nothing was lost (the flow did open, and the vote
   * itself is written once at the comment commit downstream), but the second press re-entered
   * the flow and the first press was, to the person making it, wasted.
   */
  const [isVoting, setIsVoting] = useState(false);

  // Check if user has pre-filled data (show pill instead of full form)
  const hasPrefilledUserInfo = !!(userFirstName && userLastName && userEmail);
  /**
   * WHETHER THE CARD SHOWS THE IDENTITY PILL INSTEAD OF THE FIELDS.
   *
   * `hasPrefilledUserInfo` alone is the wrong question DURING a submission. The mint this
   * card just fired is what fills those props, so the moment it lands the fields the fan is
   * still looking at are replaced by the pill -- the card restructuring under the cursor,
   * mid-gesture, as a side effect of the gesture. Held until the chain settles, the swap
   * happens once, behind the flow that opened.
   *
   * NOTE this gates the PRESENTATION only. `hasPrefilledUserInfo` keeps its meaning for
   * `validateForm`, where it is the reason a locked email is not re-validated.
   */
  const showIdentityPill = hasPrefilledUserInfo && !isVoting;

  // Loading and error state
  const [isSigning, setIsSigning] = useState(false);
  const [isSavingName, setIsSavingName] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Validation errors
  const [firstNameError, setFirstNameError] = useState(false);
  const [lastNameError, setLastNameError] = useState(false);
  const [emailError, setEmailError] = useState(false);
  const [emailErrorMsg, setEmailErrorMsg] = useState("");

  // Pre-fill form when user profile data is available
  useEffect(() => {
    if (userFirstName && !firstName) setFirstName(userFirstName);
    if (userLastName && !lastName) setLastName(userLastName);
    if (userEmail && !email) setEmail(userEmail);
  }, [userFirstName, userLastName, userEmail, firstName, lastName, email]);

  // Sync avatar URL with prop
  useEffect(() => {
    if (userImageUrl && !avatarUrl) {
      setAvatarUrl(userImageUrl);
    }
  }, [userImageUrl, avatarUrl]);

  // Observe the inline card; fade in the sticky action bar once it scrolls
  // off-screen. Runs in both states — unsigned shows a "Vote" pill, signed
  // shows a "Take the next step!" pill. No-op outside mobileSheetMode.
  useEffect(() => {
    if (!mobileSheetMode) {
      setShowStickyVote(false);
      return;
    }
    const target = inlineCardRef.current;
    if (!target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setShowStickyVote(!entry.isIntersecting),
      { threshold: 0 },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [mobileSheetMode, hasSigned]);

  // Handle avatar file selection and upload
  const handleAvatarChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !userId) return;

    // Validate file type
    if (!file.type.startsWith("image/")) {
      setError("Please select an image file");
      return;
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      setError("Image must be less than 5MB");
      return;
    }

    setIsUploadingAvatar(true);
    setError(null);

    try {
      const fileExt = file.name.split(".").pop();
      const fileName = `${userId}_${Math.random().toString(36).substring(2)}.${fileExt}`;
      const { data, error: uploadError } = await profileService.uploadAvatar(fileName, file);

      if (uploadError) throw uploadError;
      if (!data?.publicUrl) throw new Error("Failed to get upload URL");

      setAvatarUrl(data.publicUrl);
      onImageUpload?.(data.publicUrl);
    } catch (err) {
      console.error("Error uploading avatar:", err);
      setError("Failed to upload image. Please try again.");
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const validateField = (field: string, value: string): boolean => {
    switch (field) {
      case "firstName":
        const firstNameValid = value.trim() !== "";
        setFirstNameError(!firstNameValid);
        return firstNameValid;

      case "lastName":
        const lastNameValid = value.trim() !== "";
        setLastNameError(!lastNameValid);
        return lastNameValid;

      case "email":
        const emailRegex =
          /^(([^<>()\[\]\\.,;:\s@"]+(\.[^<>()\[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;

        if (value.trim() === "") {
          setEmailError(true);
          setEmailErrorMsg("Please enter your email address.");
          return false;
        }

        const isValidFormat = emailRegex.test(value.trim());
        const isValidLength = value.length <= 254;

        if (!isValidFormat) {
          setEmailError(true);
          setEmailErrorMsg("Please enter a valid email address.");
          return false;
        }

        if (!isValidLength) {
          setEmailError(true);
          setEmailErrorMsg("Email address is too long.");
          return false;
        }

        setEmailError(false);
        setEmailErrorMsg("");
        return true;

      default:
        return true;
    }
  };

  const handleInputChange = (field: string, value: string) => {
    setError(null);

    switch (field) {
      case "firstName":
        setFirstName(value);
        if (firstNameError) validateField("firstName", value);
        break;
      case "lastName":
        setLastName(value);
        if (lastNameError) validateField("lastName", value);
        break;
      case "email":
        setEmail(value);
        if (emailError) validateField("email", value);
        break;
    }
  };

  const validateForm = (): boolean => {
    const isFirstNameValid = validateField("firstName", firstName);
    const isLastNameValid = validateField("lastName", lastName);
    // Skip email validation when user has pre-filled data (email is locked)
    const isEmailValid = hasPrefilledUserInfo || validateField("email", email);

    return isFirstNameValid && isLastNameValid && isEmailValid;
  };

  const handleDoneEditing = async () => {
    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();

    const isFirstValid = validateField("firstName", trimmedFirst);
    const isLastValid = validateField("lastName", trimmedLast);
    if (!isFirstValid || !isLastValid) return;

    const nameUnchanged =
      trimmedFirst === (userFirstName || "") && trimmedLast === (userLastName || "");

    if (nameUnchanged || !userId) {
      setIsUserInfoExpanded(false);
      return;
    }

    setIsSavingName(true);
    setError(null);

    try {
      const accessToken = await getFEAccessToken();
      const supabase = frontendAuthService.getAuthorizedClient(accessToken);

      const { error: updateError } = await supabase
        .from("profiles")
        .update({ first_name: trimmedFirst, last_name: trimmedLast })
        .eq("id", userId);

      if (updateError) throw updateError;

      updateUserInfo({ first_name: trimmedFirst, last_name: trimmedLast });
      setIsUserInfoExpanded(false);
    } catch (err) {
      console.error("Error saving name:", err);
      setError(err instanceof Error ? err.message : "Failed to save name. Please try again.");
    } finally {
      setIsSavingName(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) return;

    setIsSigning(true);
    setError(null);

    const displayName = isPublic
      ? `${firstName} ${lastName.charAt(0)}.`
      : "Anonymous";

    const trimmedFirst = firstName.trim();
    const trimmedLast = lastName.trim();
    const normalizedEmail = email.trim().toLowerCase();

    try {
      // Mint a shallow profile (creates profiles row + writes userInfo to
      // localStorage) BEFORE the signature POST so (a) the signatures API
      // can resolve signer_id by email and (b) the rest of the app treats
      // the user as shallow-authed afterwards — otherwise the comment /
      // engage modals re-prompt for the same name+email the user just
      // entered here. Best-effort: a failure here shouldn't block the vote.
      if (!isSignedIn) {
        try {
          await shallowLoginEmail({
            firstName: trimmedFirst,
            lastName: trimmedLast,
            email: normalizedEmail,
          });
        } catch (shallowErr) {
          console.warn("Shallow login during nomination sign failed:", shallowErr);
        }
      }

      if (podcast && speaker) {
        // Chokepoint path: same function every quick-vote/engage-modal vote
        // goes through (captureEvent + Meta Pixel + the default-share-image
        // refresh live there now — no need to duplicate any of that here).
        const result = await postNominationSignature(
          { podcast, speaker },
          { email: normalizedEmail, first_name: trimmedFirst, last_name: trimmedLast },
          { isPublic, comment: comment.trim() || undefined, displayName },
        );
        if (mobileSheetMode) setIsMobileSheetOpen(false);
        if (result.signature) {
          onSignSuccess({
            id: result.signature.id,
            invite_code: result.signature.invite_code,
            first_name: trimmedFirst,
            last_name: trimmedLast,
            email: normalizedEmail,
            signature_number: result.signature.signature_number,
            already_signed: result.alreadySigned,
            comment: comment.trim() || undefined,
          });
        }
      } else {
        // Fallback for callers that don't pass podcast/speaker (bypasses the
        // chokepoint — no analytics capture, no share-image refresh).
        const response = await fetch(
          `/api/v2/podcasts/${podcastId}/nominations/${xHandle.replace(/^@/, "")}/signatures`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              first_name: trimmedFirst,
              last_name: trimmedLast,
              email: normalizedEmail,
              display_name: displayName,
              is_public: isPublic,
              comment: comment.trim() || undefined,
              referrer_code: referrerCode || undefined,
            }),
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || data.error || "Failed to vote");
        }

        if (data.success && data.data) {
          if (mobileSheetMode) setIsMobileSheetOpen(false);
          // The endpoint returns a flat object for an existing signer but nests
          // the row under `signature` for a new one — normalize both so id /
          // invite_code / signature_number aren't dropped for new signers.
          const sig = data.data.signature ?? data.data;
          onSignSuccess({
            id: sig.id,
            invite_code: sig.invite_code,
            first_name: trimmedFirst,
            last_name: trimmedLast,
            email: normalizedEmail,
            signature_number: sig.signature_number,
            already_signed: data.data.already_signed ?? false,
            comment: comment.trim() || undefined,
          });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to vote");
    } finally {
      setIsSigning(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !showCommentField) {
      e.preventDefault();
      handleSubmit(e as unknown as React.FormEvent);
    }
  };

  const { linkTwitter } = useTwitter();
  const { signInWithGoogle } = useGoogle();

  // Carried through the OAuth round-trip (localStorage) purely so
  // postPendingNominationSignature can refresh the default share images
  // afterwards without an extra fetch. Omitted entirely when podcast/speaker
  // props aren't passed — that just makes it a no-op on the other end.
  const pendingShareImageFields = podcast
    ? {
        podcastSlug: podcast.slug,
        podcastName: podcast.name,
        podcastImageUrl: podcast.image_url ?? undefined,
        guestName: speaker
          ? `${speaker.first_name ?? ""} ${speaker.last_name ?? ""}`.trim() || speakerName
          : speakerName,
        guestImageUrl: speaker?.image_url ?? undefined,
        // Separate from the `xHandle` field carried alongside this — that one
        // is handle-first (see pendingNominationSign.ts's comment). This is
        // the actual profile slug, so the OAuth-resumed refresh keys on it
        // the same way every other generation trigger does.
        guestSlug: speaker?.slug ?? undefined,
      }
    : {};

  const handleSignWithXClick = () => {
    setPendingSign({
      podcastId,
      xHandle: xHandle.replace(/^@/, "").toLowerCase(),
      isPublic,
      comment: comment ? comment : null,
      returnTo:
        typeof window === "undefined"
          ? ""
          : window.location.pathname + window.location.search,
      ...pendingShareImageFields,
    });
    linkTwitter({ redirectCallback: "signin-with-x-callback" });
  };

  const handleSignWithGoogleClick = () => {
    setPendingSign({
      podcastId,
      xHandle: xHandle.replace(/^@/, "").toLowerCase(),
      isPublic,
      comment: comment ? comment : null,
      returnTo:
        typeof window === "undefined"
          ? ""
          : window.location.pathname + window.location.search,
      ...pendingShareImageFields,
    });
    signInWithGoogle();
  };

  const handleVoteClick = async () => {
    // A chain is already running. The button is disabled for exactly this reason, so this is
    // the belt to that braces: a second press must never start a second mint.
    if (isVoting) return;

    // 1. Signed in: existing path — trigger the engage flow.
    if (isSignedIn) {
      if (mobileSheetMode) setIsMobileSheetOpen(false);
      onVote?.();
      return;
    }

    // 2. Unsigned + we have an inline-shallow adapter: validate the inline
    //    form and either fire it (success) or sonner-warn the user (gaps).
    if (onQuickVoteWithCredentials) {
      if (!validateForm()) {
        toast.warning("Please fill in your name and email");
        return;
      }
      if (mobileSheetMode) setIsMobileSheetOpen(false);
      /*
       * AWAITED, AND VISIBLY PENDING FOR THE WHOLE CHAIN. The adapter mints the identity and
       * then opens the flow; both halves belong to this one press. Holding `isVoting` across
       * it is what puts the button in its working state and freezes the card's shape (see
       * `showIdentityPill`) until the flow is up, so there is no idle identified state left
       * sitting there inviting a second press.
       *
       * The adapter owns its own failure messaging -- the page toasts what went wrong -- so
       * this catch exists to release the button, not to report. Swallowing it silently would
       * leave the control spinning forever on a failed mint.
       */
      setIsVoting(true);
      try {
        await onQuickVoteWithCredentials({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim().toLowerCase(),
        });
      } catch (voteErr) {
        console.error("Quick vote with credentials failed:", voteErr);
      } finally {
        setIsVoting(false);
      }
      return;
    }

    // 3. No adapter wired: fall back to the legacy onVote (the engage modal
    //    will then handle the gate via its per-step requireAuth).
    if (mobileSheetMode) setIsMobileSheetOpen(false);
    onVote?.();
  };

  // Mobile-only: tapping the inline Vote button on the compact card. If the
  // user is already signed-in (so engage skips its auth gate), fire onVote
  // directly. Otherwise warm the iOS keyboard (see keyboardWarmerRef) and
  // open the bottom sheet — the sheet's onOpenAutoFocus transfers focus to
  // the real first-name input once it mounts.
  const handleMobileInlineVote = () => {
    if (isSignedIn) {
      onVote?.();
      return;
    }
    // Focus must happen synchronously inside the click handler for iOS to
    // open the keyboard. The warmer is an always-mounted off-screen input.
    keyboardWarmerRef.current?.focus();
    setIsMobileSheetOpen(true);
  };

  const milestone = getFOMOMilestone(signatureCount);
  const progress = Math.min((signatureCount / milestone) * 100, 100);

  // When signed, render the new signed card component
  // Use signerStats if available, otherwise fallback to signatureData and signatureCount
  if (hasSigned && onShareClick && onVoiceClick) {
    const effectiveSignatureCount = signerStats?.total_signatures || signatureCount;
    const effectiveSignatureNumber = signerStats?.signature_number || signatureData?.signature_number || 0;

    return (
      <>
        <div ref={inlineCardRef}>
          <NominationSignedCard
            signatureCount={effectiveSignatureCount}
            signatureNumber={effectiveSignatureNumber}
            onShareClick={onShareClick}
            onVoiceClick={onVoiceClick}
            onPledge={onPledge}
            onBoost={onBoost}
            onVoterNumberClick={onVoterNumberClick}
            onRecordClick={onRecordClick}
            onWriteClick={onWriteClick}
            onShapeClick={onShapeClick}
            footer={recentVotes}
          />
        </div>

        {/* Sticky mobile "Take the next step" bar — mirrors the unsigned Vote
            bar: fades in once the signed card scrolls off-screen so the primary
            next-step action stays one tap away. */}
        {mobileSheetMode && (
          <AnimatePresence>
            {showStickyVote && (
              <motion.div
                key="sticky-next-step"
                data-sticky-vote-bar="true"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 12 }}
                transition={{ duration: 0.25, ease: "easeOut" }}
                className="md:hidden fixed inset-x-0 z-40 bg-white dark:bg-[#0d0718] px-3 pt-2 pb-0"
                style={{ bottom: "calc(44px + env(safe-area-inset-bottom))" }}
              >
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  onClick={onShareClick}
                  className="w-full shadow-lg shadow-purple-500/20"
                >
                  Take the next step!
                </Button>
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </>
    );
  }

  // Form body shared between the inline (desktop sidebar) and the bottom-sheet
  // (mobile) renderings. Lives in one place so both surfaces stay in sync.
  const signFormBody = (
    <>
      {/* Hidden file input for avatar upload */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/png,image/jpeg,image/gif,image/webp"
        onChange={handleAvatarChange}
        className="hidden"
      />

      {/* User Info Pill (collapsed) - shown when user has pre-filled data */}
      {showIdentityPill && !isUserInfoExpanded ? (
        <div className="flex items-center gap-3 p-3 border border-gray-200 dark:border-dld-white/10 rounded-xl">
          <button
            type="button"
            onClick={() => userId && fileInputRef.current?.click()}
            className="relative w-10 h-10 rounded-full flex-shrink-0 group"
            disabled={isUploadingAvatar || !userId}
          >
            {isUploadingAvatar ? (
              <div className="w-full h-full rounded-full bg-gray-100 dark:bg-dld-white/10 flex items-center justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-gray-500" />
              </div>
            ) : avatarUrl ? (
              <>
                {avatarErrored ? (
                  <div className="w-full h-full rounded-full bg-gray-100 dark:bg-dld-white/10 text-gray-600 dark:text-gray-400 flex items-center justify-center text-sm font-medium">
                    {firstName?.[0]?.toUpperCase()}{lastName?.[0]?.toUpperCase()}
                  </div>
                ) : (
                  <Image
                    src={avatarUrl}
                    alt={`${firstName} ${lastName}`}
                    fill
                    sizes="40px"
                    onError={() => setAvatarErrored(true)}
                    className="rounded-full object-cover"
                  />
                )}
                {userId && (
                  <div className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <CameraIcon className="w-4 h-4 text-white" />
                  </div>
                )}
              </>
            ) : (
              <div className="w-full h-full rounded-full bg-gray-100 dark:bg-dld-white/10 flex items-center justify-center hover:bg-gray-200 dark:hover:bg-dld-white/[0.05] transition-colors">
                {userId ? (
                  <CameraIcon className="w-5 h-5 text-gray-500 dark:text-gray-400" />
                ) : (
                  <PersonIcon className="w-5 h-5 text-gray-500 dark:text-gray-400" />
                )}
              </div>
            )}
          </button>

          <span className="flex-1 text-sm font-medium text-gray-900 dark:text-white truncate">
            {firstName} {lastName}
          </span>

          <button
            type="button"
            onClick={() => setIsUserInfoExpanded(true)}
            className="p-1.5 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-dld-white/[0.05] dark:hover:text-gray-300 transition-colors"
          >
            <Pencil1Icon className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label
                htmlFor="firstName"
                className="font-dm-sans text-xs font-medium text-foreground"
              >
                First name
              </Label>
              <Input
                id="firstName"
                ref={firstNameRef}
                value={firstName}
                onChange={(e) => handleInputChange("firstName", e.target.value)}
                onKeyDown={handleKeyDown}
                // text-base on mobile (≥16px) prevents iOS Safari from zooming
                // when the input gains focus. Desktop keeps the compact text-sm.
                className={`bg-gray-500/[0.04] dark:bg-white/[0.04] text-base sm:text-sm ${firstNameError ? "border-red-500" : ""}`}
                disabled={isSigning}
              />
              {firstNameError && (
                <p className="text-xs text-red-500">Please enter your first name.</p>
              )}
            </div>

            <div className="space-y-1">
              <Label
                htmlFor="lastName"
                className="font-dm-sans text-xs font-medium text-foreground"
              >
                Last name
              </Label>
              <Input
                id="lastName"
                value={lastName}
                onChange={(e) => handleInputChange("lastName", e.target.value)}
                onKeyDown={handleKeyDown}
                className={`bg-gray-500/[0.04] dark:bg-white/[0.04] text-base sm:text-sm ${lastNameError ? "border-red-500" : ""}`}
                disabled={isSigning}
              />
              {lastNameError && (
                <p className="text-xs text-red-500">Please enter your last name.</p>
              )}
            </div>
          </div>

          {showIdentityPill && isUserInfoExpanded && (
            <button
              type="button"
              onClick={handleDoneEditing}
              disabled={isSavingName}
              className="flex items-center gap-1.5 text-xs text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 font-medium transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSavingName ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <CheckIcon className="w-3.5 h-3.5" />
                  Done editing
                </>
              )}
            </button>
          )}

          {!showIdentityPill && (
            <div className="space-y-1">
              <div className="flex items-center gap-1">
                <Label
                  htmlFor="email"
                  className="font-dm-sans text-xs font-medium text-foreground"
                >
                  Email
                </Label>
                <InfoHint
                  ariaLabel="About email"
                  text="Your email is not shown publicly. We use it to update you occasionally when the campaign reaches milestones."
                />
              </div>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => handleInputChange("email", e.target.value)}
                onKeyDown={handleKeyDown}
                className={`bg-gray-500/[0.04] dark:bg-white/[0.04] text-base sm:text-sm ${emailError ? "border-red-500" : ""}`}
                disabled={isSigning}
              />
              {emailError && <p className="text-xs text-red-500">{emailErrorMsg}</p>}
            </div>
          )}
        </>
      )}

      <div className="flex items-center justify-between">
        <div className="flex items-start space-x-2">
          <Checkbox
            id="display-name"
            checked={isPublic}
            onCheckedChange={(checked) => setIsPublic(checked as boolean)}
            className="mt-0.5 data-[state=checked]:bg-purple-600 data-[state=checked]:border-purple-600"
            disabled={isSigning}
          />
          <Label
            htmlFor="display-name"
            className="font-dm-sans text-xs text-gray-600 dark:text-gray-400 cursor-pointer leading-relaxed"
          >
            Display my name publicly
          </Label>
        </div>

        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => setShowCommentField(!showCommentField)}
                className={`p-1.5 rounded-md transition-colors ${
                  showCommentField
                    ? "bg-purple-100 text-purple-600 dark:bg-purple-950 dark:text-purple-400"
                    : "text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-dld-white/[0.05]"
                }`}
              >
                {showCommentField ? (
                  <Cross2Icon className="h-4 w-4" />
                ) : (
                  <ChatBubbleIcon className="h-4 w-4" />
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <p>{showCommentField ? "Hide comment" : "Add a comment"}</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>

      {showCommentField && (
        <div className="space-y-1">
          <Label
            htmlFor="comment"
            className="font-dm-sans text-xs font-medium text-foreground"
          >
            Why are you voting? (optional)
          </Label>
          <Textarea
            id="comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={`Share why you want to see ${speakerName} on this podcast...`}
            className="min-h-[80px] resize-none bg-gray-500/[0.04] dark:bg-white/[0.04]"
            maxLength={1000}
            disabled={isSigning}
          />
          <Text variant="bodyXS" className="text-gray-400 text-right">
            {comment.length}/1000
          </Text>
        </div>
      )}

      {error && (
        <Text variant="bodyS" className="text-red-500 bg-red-50 dark:bg-red-950/30 p-2 rounded">
          {error}
        </Text>
      )}

      {/* THE VOTE ROW (sign-card spec v2.3). Vote and the two OAuth chips share one line,
          replacing the old h-12 Vote over an OR divider over two full-width "Sign petition
          with" buttons -- about 110px of card height recovered, which is what makes room for
          the backing row below without the card outgrowing the rail. Vote is 42px and the
          chips match it exactly, so the row reads as one control group; signed in, the chips
          are gone and Vote takes the whole row. */}
      {hasSigned ? (
        <Button
          type="button"
          variant="primary"
          size="lg"
          onClick={onShareClick}
          className="nom-cta w-full"
        >
          <Share1Icon className="h-4 w-4" />
          Share
        </Button>
      ) : (
        <div className="flex items-stretch gap-[9px]">
          <Button
            type={onVote || onQuickVoteWithCredentials ? "button" : "submit"}
            variant="primary"
            size="lg"
            /* Both pending states, because a fan cannot tell which path their press took and
               an enabled Vote button means "nothing is happening" either way. */
            disabled={isSigning || isVoting}
            onClick={onVote || onQuickVoteWithCredentials ? handleVoteClick : undefined}
            className="nom-cta h-[42px] flex-1 text-base"
          >
            {isSigning || isVoting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Voting...
              </>
            ) : (
              <>
                <Wand2 className="h-4 w-4" />
                Vote
              </>
            )}
          </Button>

          {!isSignedIn && (
            <>
              {/* Icon-only, so the accessible name IS the copy and it comes from the module.
                  v3(b) changed the verb: these cast a VOTE, and calling it "sign" was a second
                  word for the one act this page is about. */}
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={handleSignWithXClick}
                    aria-label={RAIL_COPY.voteWithX}
                    className="flex h-[42px] w-[42px] flex-none items-center justify-center rounded-[10px] border border-gray-200 bg-transparent text-gray-900 transition-colors hover:bg-gray-50 dark:border-dld-white/10 dark:text-white dark:hover:bg-dld-white/[0.04]"
                  >
                    <span aria-hidden="true" className="text-[15px] leading-none">
                      &#120143;
                    </span>
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top">{RAIL_COPY.voteWithX}</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={handleSignWithGoogleClick}
                    aria-label={RAIL_COPY.voteWithGoogle}
                    className="flex h-[42px] w-[42px] flex-none items-center justify-center rounded-[10px] border border-gray-200 bg-transparent text-gray-900 transition-colors hover:bg-gray-50 dark:border-dld-white/10 dark:text-white dark:hover:bg-dld-white/[0.04]"
                  >
                    <svg width="16" height="16" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <path d="M17.64 9.20454C17.64 8.56636 17.5827 7.95272 17.4764 7.36363H9V10.845H13.8436C13.635 11.97 13.0009 12.9231 12.0477 13.5613V15.8195H14.9564C16.6582 14.2527 17.64 11.9454 17.64 9.20454Z" fill="#4285F4"/>
              <path d="M8.99976 18C11.4298 18 13.467 17.1941 14.9561 15.8195L12.0475 13.5613C11.2416 14.1013 10.2107 14.4204 8.99976 14.4204C6.65567 14.4204 4.67158 12.8372 3.96385 10.71H0.957031V13.0418C2.43794 15.9831 5.48158 18 8.99976 18Z" fill="#34A853"/>
              <path d="M3.96409 10.71C3.78409 10.17 3.68182 9.59318 3.68182 9C3.68182 8.40682 3.78409 7.83 3.96409 7.29V4.95818H0.957273C0.347727 6.17318 0 7.54773 0 9C0 10.4523 0.347727 11.8268 0.957273 13.0418L3.96409 10.71Z" fill="#FBBC05"/>
                      <path d="M8.99976 3.57955C10.3211 3.57955 11.5075 4.03364 12.4402 4.92545L15.0216 2.34409C13.4629 0.891818 11.4257 0 8.99976 0C5.48158 0 2.43794 2.01682 0.957031 4.95818L3.96385 7.29C4.67158 5.16273 6.65567 3.57955 8.99976 3.57955Z" fill="#EA4335"/>
                    </svg>
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top">{RAIL_COPY.voteWithGoogle}</TooltipContent>
              </Tooltip>
            </>
          )}
        </div>
      )}
    </>
  );

  /**
   * The backing row, rendered on the CARD rather than inside `signFormBody`.
   *
   * That placement is the one decision here. `signFormBody` is also the mobile bottom sheet's
   * contents, and a sheet a fan opened to finish voting is the wrong place to offer them a
   * different act: tapping Pledge there abandons a half-filled form. On the card it sits below
   * the vote row in both renderings, which is where the spec puts it.
   */
  const backingRow = (
    <NominationBackingRow
      onPledge={onPledge}
      onBoost={onBoost}
      withDivider
    />
  );

  // Unsigned state - show the sign form
  return (
    <div ref={inlineCardRef}>
      {/* iOS keyboard warmer — always mounted off-screen so we can focus it
          synchronously in handleMobileInlineVote and keep the soft keyboard
          alive across the sheet mount. fontSize:16 prevents the focus from
          triggering the iOS zoom. */}
      {mobileSheetMode && !hasSigned && (
        <input
          ref={keyboardWarmerRef}
          type="text"
          aria-hidden="true"
          tabIndex={-1}
          style={{
            position: "absolute",
            opacity: 0,
            pointerEvents: "none",
            width: 1,
            height: 1,
            left: 0,
            top: 0,
            fontSize: 16,
          }}
        />
      )}
      {/* Header - Outside Card */}
      {/* <div className="space-y-1 mb-4">
        <h2 className="font-author text-[22px] sm:text-[28px] font-[550] text-gray-900 dark:text-white tracking-[-0.015em] leading-[1.15]">
          Vote for this Nomination
        </h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Vote for {speakerName}, then share with friends to bring this dialogue to life.
        </p>
      </div> */}
      <Card className={VOTE_CARD_SURFACE}>
        <CardContent className={VOTE_CARD_PADDING}>
          {/* Unsigned State - Sign Form */}
          <>
            {/* Signature Counter - Change.org style */}
            <div className="mb-5 text-center">
              <div className="mb-4">
                <span className="text-5xl font-black tracking-tight text-gray-900 dark:text-white">
                  {signatureCount.toLocaleString()}
                </span>
                <div className="flex items-center justify-center gap-1 mt-2">
                  <Text variant="bodyS" as="span" className="text-gray-600 dark:text-gray-400 font-medium">
                    Verified Votes
                  </Text>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 transition-colors"
                        aria-label="About votes"
                      >
                        <Info className="w-3.5 h-3.5" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom" sideOffset={6} className="z-50 max-w-[200px]">
                      <p>dLogos verifies that votes are from real people.</p>
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>

              {/* Progress bar. Static by design: this bar sits on the page forever, so
                  the old glow-pulse / gradient-flow / light-beam loops repainted (and the
                  light-beam re-layouted via `left`) every frame at idle -- the jank the
                  profiler flagged. Keep the gradient look, drop the perpetual motion. */}
              <div className="relative h-2.5 rounded-full overflow-visible">
                <div className="absolute inset-0 bg-gray-200 dark:bg-dld-white/10 rounded-full shadow-inner" />
                <div
                  className="absolute -inset-1 rounded-full opacity-50 blur-md"
                  style={{
                    width: `calc(${progress}% + 8px)`,
                    background: "linear-gradient(90deg, #826bff, #826bff, #826bff)",
                  }}
                />
                <div
                  className="absolute inset-y-0 left-0 rounded-full overflow-hidden"
                  style={{ width: `${progress}%` }}
                >
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        "linear-gradient(90deg, #826bff 0%, #826bff 50%, #826bff 100%)",
                    }}
                  />
                  <div
                    className="absolute inset-x-0 top-0 h-1/2 rounded-t-full"
                    style={{
                      background:
                        "linear-gradient(180deg, rgba(255,255,255,0.3) 0%, rgba(255,255,255,0) 100%)",
                    }}
                  />
                </div>
              </div>
              <div className="flex items-center justify-end mt-2">
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Next goal: {formatCount(milestone)}
                </p>
              </div>
            </div>

            {/* Sign Form — mobile collapses to a single Vote button that opens
                a bottom sheet; desktop keeps the full inline form. */}
            {mobileSheetMode && !hasSigned ? (
              <Button
                type="button"
                variant="primary"
                size="lg"
                onClick={handleMobileInlineVote}
                disabled={isSigning}
                className="nom-cta h-[42px] w-full text-base"
              >
                <Wand2 className="h-4 w-4" />
                Vote
              </Button>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3">
                {signFormBody}
              </form>
            )}

            {backingRow}
            {recentVotes}
          </>
        </CardContent>
      </Card>

      {/* Mobile full-screen sheet with full form. Takes the whole viewport so
          the keyboard doesn't compete with the form on small phones.
          Only mounts when mobileSheetMode is on and the user hasn't signed yet. */}
      {mobileSheetMode && !hasSigned && (
        <Sheet open={isMobileSheetOpen} onOpenChange={setIsMobileSheetOpen}>
          <SheetContent
            side="bottom"
            className="border-t-0 bg-white dark:bg-[#0e0b16] px-4 pt-3 pb-8 h-[100dvh] max-h-[100dvh] rounded-t-none overflow-y-auto"
            onOpenAutoFocus={(e) => {
              // Override Radix's default (focuses close button). The
              // handleMobileInlineVote click already focused the warmer to
              // wake the iOS keyboard; transfer focus to the real input
              // synchronously so the keyboard never gets a chance to drop.
              e.preventDefault();
              firstNameRef.current?.focus();
            }}
          >
            {/* Drag handle — matches UniversalShare mobile sheet */}
            <div className="flex justify-center pb-3">
              <div className="w-10 h-1 bg-gray-300 dark:bg-gray-600 rounded-full" />
            </div>
            <SheetHeader className="mb-4 text-left">
              <SheetTitle className="text-xl font-bold text-gray-900 dark:text-white">
                Complete your signature
              </SheetTitle>
            </SheetHeader>
            <form onSubmit={handleSubmit} className="space-y-3">
              {signFormBody}
            </form>
          </SheetContent>
        </Sheet>
      )}

      {/* Sticky mobile Vote bar — fades in once the inline Vote card is off
          screen. Shares the same dark surface as NominationSectionNav (no
          border between them, tight bottom padding) so the Vote pill reads
          as the top row of a single nav tray. z-40 stays above content. */}
      {mobileSheetMode && !hasSigned && (
        <AnimatePresence>
          {showStickyVote && (
            <motion.div
              key="sticky-vote"
              data-sticky-vote-bar="true"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              transition={{ duration: 0.25, ease: "easeOut" }}
              className="md:hidden fixed inset-x-0 z-40 bg-white dark:bg-[#0d0718] px-3 pt-2 pb-0"
              // Sit a few pixels lower so the Vote pill overlaps the nav's
              // top edge — the two dark surfaces read as one continuous bar.
              style={{ bottom: "calc(44px + env(safe-area-inset-bottom))" }}
            >
              <Button
                type="button"
                variant="primary"
                size="lg"
                onClick={handleMobileInlineVote}
                disabled={isSigning}
                className="w-full shadow-lg shadow-purple-500/20"
              >
                <Wand2 className="h-4 w-4" />
                Vote
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}
