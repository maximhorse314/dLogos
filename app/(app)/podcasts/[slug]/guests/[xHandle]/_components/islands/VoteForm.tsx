"use client";

import Image from "next/image";
import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { wellFormed } from "@/app/_shared/lib/text";
import { Info, Loader2, Wand2 } from "lucide-react";
import {
  CameraIcon,
  ChatBubbleIcon,
  CheckIcon,
  Cross2Icon,
  Pencil1Icon,
  PersonIcon,
} from "@radix-ui/react-icons";
import { NOMINATION_RAIL_COPY as RAIL_COPY } from "@/lib/nomination/nominationPledgeCopy";
import { OPEN_FLOW_EVENT } from "@/app/_shared/lib/flow";

const SignInDialog = dynamic(() => import("@/app/_shared/auth/SignInDialog").then((m) => m.SignInDialog));

/**
 * THE PAGE'S ONE EAGER FORM ISLAND: the inputs of the rail sign card
 * (`components/nomination/NominationSignForm.tsx`'s `signFormBody`). The card
 * around it — count, progress, backing row — is server markup.
 *
 * Vote does what the canonical `handleVoteClick` does with the page's
 * `onVote` / `onQuickVoteWithCredentials` adapters: signed in → open the quick
 * flow; signed out → validate, mint a shallow identity, then open the quick
 * flow. An email that already has an account gets no shallow identity: the
 * server sent its code, and the sign-in dialog opens on the code step. Everything heavier (auth services, OAuth, avatar upload, toasts) is
 * imported inside the handler that needs it.
 *
 * Class strings are the canonical atoms' (`ui/input`, `ui/label`, `ui/checkbox`,
 * `ui/textarea`, the Button atom) already merged with the canonical overrides,
 * so this island doesn't ship tailwind-merge or Radix.
 */

export interface VoteFormProfile {
  id: string | null;
  firstName: string;
  lastName: string;
  email: string;
  imageUrl: string | null;
}

/** Carried through the OAuth round trip (`utils/pendingNominationSign`). */
export interface VoteFormPending {
  podcastId: string;
  /** Handle-first, slug for an X-less nominee (the Pages route's `formattedXHandle`). */
  xHandle: string;
  podcastSlug?: string;
  podcastName?: string;
  podcastImageUrl?: string;
  guestName: string;
  guestImageUrl?: string;
  guestSlug?: string;
}

const LABEL = "peer-disabled:cursor-not-allowed peer-disabled:opacity-70 font-dm-sans text-xs font-medium text-foreground";
const CHECKBOX_LABEL =
  "font-medium peer-disabled:cursor-not-allowed peer-disabled:opacity-70 font-dm-sans text-xs text-gray-600 dark:text-gray-400 cursor-pointer leading-relaxed";
const INPUT =
  "flex h-9 w-full rounded-md border px-3 py-1 shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 bg-gray-500/[0.04] dark:bg-white/[0.04] text-base sm:text-sm";
const inputClass = (error: boolean) => `${INPUT} ${error ? "border-red-500" : "border-input"}`;
const CHECKBOX =
  "peer h-4 w-4 shrink-0 rounded-sm border border-primary shadow focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:text-primary-foreground mt-0.5 data-[state=checked]:bg-purple-600 data-[state=checked]:border-purple-600";
const TEXTAREA =
  "flex w-full rounded-md border border-input px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 min-h-[80px] resize-none bg-gray-500/[0.04] dark:bg-white/[0.04]";
const VOTE_BUTTON =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium font-author focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 relative overflow-hidden bg-dld-violet text-white shadow-lg focus:ring-fuchsia-500 focus:ring-offset-gray-900 focus-visible:ring-2 focus-visible:ring-offset-2 transition-transform duration-200 active:scale-95 gradient-btn px-6 rounded-xl nom-cta h-[42px] flex-1 text-base";
const CHIP =
  "flex h-[42px] w-[42px] flex-none items-center justify-center rounded-[10px] border border-gray-200 bg-transparent text-gray-900 transition-colors hover:bg-gray-50 dark:border-dld-white/10 dark:text-white dark:hover:bg-dld-white/[0.04]";
/** `components/ui/tooltip.tsx`'s bubble, shown on hover/focus (CSS only). */
const TIP =
  "pointer-events-none absolute z-[120] w-max max-w-xs whitespace-normal break-words rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground opacity-0 transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100";

const EMAIL_RE =
  /^(([^<>()\[\]\\.,;:\s@"]+(\.[^<>()\[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;

function emailProblem(value: string): string | null {
  if (value.trim() === "") return "Please enter your email address.";
  if (!EMAIL_RE.test(value.trim())) return "Please enter a valid email address.";
  if (value.length > 254) return "Email address is too long.";
  return null;
}

function openQuickFlow() {
  window.dispatchEvent(new CustomEvent(OPEN_FLOW_EVENT, { detail: { kind: "quick" } }));
}

export function VoteForm({
  isSignedIn: initiallySignedIn,
  speakerName,
  profile: initialProfile,
  pending,
}: {
  isSignedIn: boolean;
  speakerName: string;
  profile: VoteFormProfile | null;
  pending: VoteFormPending;
}) {
  const [isSignedIn, setIsSignedIn] = useState(initiallySignedIn);
  const [profile, setProfile] = useState(initialProfile);
  const [firstName, setFirstName] = useState(initialProfile?.firstName ?? "");
  const [lastName, setLastName] = useState(initialProfile?.lastName ?? "");
  const [email, setEmail] = useState(initialProfile?.email ?? "");
  const [isPublic, setIsPublic] = useState(true);
  const [comment, setComment] = useState("");
  const [showCommentField, setShowCommentField] = useState(false);
  const [isUserInfoExpanded, setIsUserInfoExpanded] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialProfile?.imageUrl ?? null);
  const [avatarErrored, setAvatarErrored] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isSavingName, setIsSavingName] = useState(false);
  const [isVoting, setIsVoting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [firstNameError, setFirstNameError] = useState(false);
  const [lastNameError, setLastNameError] = useState(false);
  const [emailErrorMsg, setEmailErrorMsg] = useState<string | null>(null);
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const hasPrefilledUserInfo = !!(profile?.firstName && profile?.lastName && profile?.email);
  // Held until the mint→flow chain settles so the card doesn't restructure
  // under the cursor mid-gesture (canonical `showIdentityPill`).
  const showIdentityPill = hasPrefilledUserInfo && !isVoting;
  const userId = profile?.id ?? null;

  const validateForm = () => {
    const firstOk = firstName.trim() !== "";
    const lastOk = lastName.trim() !== "";
    setFirstNameError(!firstOk);
    setLastNameError(!lastOk);
    // A locked (prefilled) email isn't re-validated.
    const emailMsg = hasPrefilledUserInfo ? null : emailProblem(email);
    setEmailErrorMsg(emailMsg);
    return firstOk && lastOk && !emailMsg;
  };

  const onFieldChange = (field: "firstName" | "lastName" | "email", value: string) => {
    setError(null);
    if (field === "firstName") {
      setFirstName(value);
      if (firstNameError) setFirstNameError(value.trim() === "");
    } else if (field === "lastName") {
      setLastName(value);
      if (lastNameError) setLastNameError(value.trim() === "");
    } else {
      setEmail(value);
      if (emailErrorMsg) setEmailErrorMsg(emailProblem(value));
    }
  };

  const handleVoteClick = async () => {
    if (isVoting) return;
    if (isSignedIn) {
      openQuickFlow();
      return;
    }
    if (!validateForm()) {
      (await import("sonner")).toast.warning("Please fill in your name and email");
      return;
    }
    setIsVoting(true);
    const creds = { firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim().toLowerCase() };
    try {
      const { shallowLoginEmail } = await import("@/utils/auth/shallowLoginEmail");
      const outcome = await shallowLoginEmail(creds);
      if (outcome.status === "code_sent") {
        setCodeSentTo(outcome.email);
        return;
      }
      setIsSignedIn(true);
      setProfile((p) => ({ id: p?.id ?? null, imageUrl: p?.imageUrl ?? null, ...creds }));
      openQuickFlow();
    } catch (err) {
      (await import("sonner")).toast.error("Couldn't sign you in", {
        description: err instanceof Error ? err.message : "Try again in a moment.",
      });
    } finally {
      setIsVoting(false);
    }
  };

  // The code checked out: the fan is the account's owner, signed in as that profile.
  const onCodeSignedIn = async () => {
    setCodeSentTo(null);
    const info = (await import("@/utils/userStorage")).getUserInfo();
    setIsSignedIn(true);
    setProfile({
      id: info?.id ?? null,
      firstName: info?.first_name ?? firstName.trim(),
      lastName: info?.last_name ?? lastName.trim(),
      email: info?.email ?? email.trim().toLowerCase(),
      imageUrl: info?.image_url ?? null,
    });
    if (info?.first_name) setFirstName(info.first_name);
    if (info?.last_name) setLastName(info.last_name);
    openQuickFlow();
  };

  const handleOAuth = async (provider: "twitter" | "google") => {
    const [{ setPendingSign }, { frontendAuthService }] = await Promise.all([
      import("@/utils/pendingNominationSign"),
      import("@/services/frontendAuthService"),
    ]);
    const returnTo = window.location.pathname + window.location.search;
    setPendingSign({
      ...pending,
      xHandle: pending.xHandle.replace(/^@/, "").toLowerCase(),
      isPublic,
      comment: comment ? comment : null,
      returnTo,
    });
    // What `useTwitter().linkTwitter` / `useGoogle().signInWithGoogle` do; the
    // hooks themselves can't be called from a handler.
    localStorage.setItem("returnTo", returnTo);
    const callback = provider === "twitter" ? "signin-with-x-callback" : "signin-with-google-callback";
    const { error: oauthError } = await frontendAuthService.getClient().auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth/${callback}` },
    });
    if (oauthError) {
      console.error(`Error signing in with ${provider}:`, oauthError);
      (await import("sonner")).toast.error("Error", {
        description:
          provider === "twitter"
            ? "Failed to connect to X. Please try again."
            : "Failed to sign in with Google. Please try again.",
      });
    }
  };

  const handleAvatarChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !userId) return;
    if (!file.type.startsWith("image/")) {
      setError("Please select an image file");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Image must be less than 5MB");
      return;
    }
    setIsUploadingAvatar(true);
    setError(null);
    try {
      const { uploadAvatar } = await import("@/lib/storage/avatarUpload");
      const fileName = `${userId}_${Math.random().toString(36).substring(2)}.${file.name.split(".").pop()}`;
      const { publicUrl, error: uploadError } = await uploadAvatar(fileName, file);
      if (uploadError) throw uploadError;
      if (!publicUrl) throw new Error("Failed to get upload URL");
      setAvatarUrl(publicUrl);
      setAvatarErrored(false);
    } catch (err) {
      console.error("Error uploading avatar:", err);
      setError("Failed to upload image. Please try again.");
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleDoneEditing = async () => {
    const first = firstName.trim();
    const last = lastName.trim();
    setFirstNameError(!first);
    setLastNameError(!last);
    if (!first || !last) return;
    if ((first === profile?.firstName && last === profile?.lastName) || !userId) {
      setIsUserInfoExpanded(false);
      return;
    }
    setIsSavingName(true);
    setError(null);
    try {
      const [{ updateOwnProfile }, { updateUserInfo }] = await Promise.all([import("@/app/_shared/profile/actions"), import("@/utils/userStorage")]);
      const saved = await updateOwnProfile({ surface: "vote_form", patch: { first_name: first, last_name: last } });
      if (!saved.success) throw new Error(saved.message);
      updateUserInfo({ first_name: first, last_name: last });
      setProfile((p) => (p ? { ...p, firstName: first, lastName: last } : p));
      setIsUserInfoExpanded(false);
    } catch (err) {
      console.error("Error saving name:", err);
      setError(err instanceof Error ? err.message : "Failed to save name. Please try again.");
    } finally {
      setIsSavingName(false);
    }
  };

  // Canonical Enter submits its legacy inline POST; here it takes the same
  // path as the Vote button (the flow writes the vote).
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !showCommentField) {
      e.preventDefault();
      void handleVoteClick();
    }
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void handleVoteClick();
      }}
    >
      <input
        type="file"
        ref={fileInputRef}
        accept="image/png,image/jpeg,image/gif,image/webp"
        onChange={handleAvatarChange}
        className="hidden"
      />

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
                    {wellFormed(`${firstName?.[0] ?? ""}${lastName?.[0] ?? ""}`.toUpperCase())}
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
              <label htmlFor="firstName" className={LABEL}>
                First name
              </label>
              <input
                id="firstName"
                value={firstName}
                onChange={(e) => onFieldChange("firstName", e.target.value)}
                onKeyDown={onKeyDown}
                className={inputClass(firstNameError)}
              />
              {firstNameError && <p className="text-xs text-red-500">Please enter your first name.</p>}
            </div>

            <div className="space-y-1">
              <label htmlFor="lastName" className={LABEL}>
                Last name
              </label>
              <input
                id="lastName"
                value={lastName}
                onChange={(e) => onFieldChange("lastName", e.target.value)}
                onKeyDown={onKeyDown}
                className={inputClass(lastNameError)}
              />
              {lastNameError && <p className="text-xs text-red-500">Please enter your last name.</p>}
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
                <label htmlFor="email" className={LABEL}>
                  Email
                </label>
                {/* Canonical InfoHint portals a fixed bubble to <body>; this one
                    is anchored left so the scrolling rail doesn't clip it. */}
                <span className="relative inline-flex group/tip">
                  <button
                    type="button"
                    className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 transition-colors"
                    aria-label="About email"
                  >
                    <Info className="w-3 h-3" />
                  </button>
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute bottom-full mb-2 -left-12 z-[100] w-[240px] rounded-md bg-gray-900 text-white text-xs px-3 py-2 shadow-lg dark:bg-gray-800 dark:border dark:border-dld-white/10 opacity-0 transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100"
                  >
                    Your email is not shown publicly. We use it to update you occasionally when the campaign reaches
                    milestones.
                  </span>
                </span>
              </div>
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => onFieldChange("email", e.target.value)}
                onKeyDown={onKeyDown}
                className={inputClass(!!emailErrorMsg)}
              />
              {emailErrorMsg && <p className="text-xs text-red-500">{emailErrorMsg}</p>}
            </div>
          )}
        </>
      )}

      <div className="flex items-center justify-between">
        <div className="flex items-start space-x-2">
          {/* Radix Checkbox's own markup (button[role=checkbox] + indicator). */}
          <button
            type="button"
            role="checkbox"
            id="display-name"
            aria-checked={isPublic}
            data-state={isPublic ? "checked" : "unchecked"}
            value="on"
            onClick={() => setIsPublic((v) => !v)}
            className={CHECKBOX}
          >
            {isPublic && (
              <span
                data-state="checked"
                className="flex items-center justify-center text-current"
                style={{ pointerEvents: "none" }}
              >
                <CheckIcon className="h-4 w-4" />
              </span>
            )}
          </button>
          <label htmlFor="display-name" className={CHECKBOX_LABEL}>
            Display my name publicly
          </label>
        </div>

        <span className="relative inline-flex group/tip">
          <button
            type="button"
            onClick={() => setShowCommentField((v) => !v)}
            className={`p-1.5 rounded-md transition-colors ${
              showCommentField
                ? "bg-purple-100 text-purple-600 dark:bg-purple-950 dark:text-purple-400"
                : "text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-dld-white/[0.05]"
            }`}
          >
            {showCommentField ? <Cross2Icon className="h-4 w-4" /> : <ChatBubbleIcon className="h-4 w-4" />}
          </button>
          <span role="tooltip" className={`${TIP} bottom-full mb-1 right-0`}>
            <p>{showCommentField ? "Hide comment" : "Add a comment"}</p>
          </span>
        </span>
      </div>

      {showCommentField && (
        <div className="space-y-1">
          <label htmlFor="comment" className={LABEL}>
            Why are you voting? (optional)
          </label>
          <textarea
            id="comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={`Share why you want to see ${speakerName} on this podcast...`}
            className={TEXTAREA}
            maxLength={1000}
          />
          <p className="text-[12px] leading-[18px] font-normal font-dm-sans text-gray-400 text-right">
            {comment.length}/1000
          </p>
        </div>
      )}

      {error && (
        <p className="text-[14px] leading-[20px] font-normal font-dm-sans text-red-500 bg-red-50 dark:bg-red-950/30 p-2 rounded">
          {error}
        </p>
      )}

      <div className="flex items-stretch gap-[9px]">
        <button type="button" disabled={isVoting} onClick={handleVoteClick} className={VOTE_BUTTON}>
          <div className="relative z-10 flex items-center justify-center gap-2">
            {isVoting ? (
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
          </div>
        </button>

        {!isSignedIn && (
          <>
            <span className="relative inline-flex group/tip">
              <button type="button" onClick={() => void handleOAuth("twitter")} aria-label={RAIL_COPY.voteWithX} className={CHIP}>
                <span aria-hidden="true" className="text-[15px] leading-none">
                  &#120143;
                </span>
              </button>
              <span role="tooltip" className={`${TIP} bottom-full mb-1 left-1/2 -translate-x-1/2`}>
                {RAIL_COPY.voteWithX}
              </span>
            </span>

            <span className="relative inline-flex group/tip">
              <button
                type="button"
                onClick={() => void handleOAuth("google")}
                aria-label={RAIL_COPY.voteWithGoogle}
                className={CHIP}
              >
                <svg width="16" height="16" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                  <path
                    d="M17.64 9.20454C17.64 8.56636 17.5827 7.95272 17.4764 7.36363H9V10.845H13.8436C13.635 11.97 13.0009 12.9231 12.0477 13.5613V15.8195H14.9564C16.6582 14.2527 17.64 11.9454 17.64 9.20454Z"
                    fill="#4285F4"
                  />
                  <path
                    d="M8.99976 18C11.4298 18 13.467 17.1941 14.9561 15.8195L12.0475 13.5613C11.2416 14.1013 10.2107 14.4204 8.99976 14.4204C6.65567 14.4204 4.67158 12.8372 3.96385 10.71H0.957031V13.0418C2.43794 15.9831 5.48158 18 8.99976 18Z"
                    fill="#34A853"
                  />
                  <path
                    d="M3.96409 10.71C3.78409 10.17 3.68182 9.59318 3.68182 9C3.68182 8.40682 3.78409 7.83 3.96409 7.29V4.95818H0.957273C0.347727 6.17318 0 7.54773 0 9C0 10.4523 0.347727 11.8268 0.957273 13.0418L3.96409 10.71Z"
                    fill="#FBBC05"
                  />
                  <path
                    d="M8.99976 3.57955C10.3211 3.57955 11.5075 4.03364 12.4402 4.92545L15.0216 2.34409C13.4629 0.891818 11.4257 0 8.99976 0C5.48158 0 2.43794 2.01682 0.957031 4.95818L3.96385 7.29C4.67158 5.16273 6.65567 3.57955 8.99976 3.57955Z"
                    fill="#EA4335"
                  />
                </svg>
              </button>
              <span role="tooltip" className={`${TIP} bottom-full mb-1 right-0`}>
                {RAIL_COPY.voteWithGoogle}
              </span>
            </span>
          </>
        )}
      </div>

      {codeSentTo ? (
        <SignInDialog codeSentTo={codeSentTo} onClose={() => setCodeSentTo(null)} onSignedIn={() => void onCodeSignedIn()} />
      ) : null}
    </form>
  );
}
