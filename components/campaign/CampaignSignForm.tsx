"use client";

import React, { useState } from "react";
import Link from "next/link";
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
import { Button } from "@/components/ui/atoms/button/Button";
import { Pencil1Icon, CheckCircledIcon, Share1Icon } from "@radix-ui/react-icons";
import { Loader2, Mic, Heart, ExternalLink, Radio, Info } from "lucide-react";
import { useSignCampaign } from "@/hooks/useSignCampaign";
import type {
  CreateCampaignSignatureRequest,
  CreateCampaignSignatureResponse,
} from "@/interfaces/campaign";
import { useCampaignCatalysts } from "@/hooks/useCampaignCatalysts";

import Image from "next/image";
interface SignedSignatureData {
  id: string;
  invite_code: string;
  first_name: string;
}

interface CampaignSignFormProps {
  campaignSlug: string;
  campaignTitle: string;
  signatureCount: number;
  onSignSuccess: (signature: CreateCampaignSignatureResponse) => void;
  // Signed state props
  hasSigned?: boolean;
  signatureData?: SignedSignatureData | null;
  gofundmeUrl?: string;
  gofundmeAmountRaised?: number;
  gofundmeDonorCount?: number;
  onVoiceClick?: () => void;
  onSpreadClick?: () => void;
  onShareClick?: () => void;
  onCatalystsClick?: () => void;
}

// Format helpers for GoFundMe stats
function formatGofundmeAmount(amount: number): string {
  if (amount >= 1000000) return `$${(amount / 1000000).toFixed(1)}M+`;
  if (amount >= 1000) return `$${Math.round(amount / 1000)}K+`;
  return `$${amount.toLocaleString()}`;
}

function formatGofundmeDonors(count: number): string {
  if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
  return count.toLocaleString();
}

export function CampaignSignForm({
  campaignSlug,
  campaignTitle,
  signatureCount,
  onSignSuccess,
  hasSigned = false,
  signatureData,
  gofundmeUrl,
  gofundmeAmountRaised,
  gofundmeDonorCount,
  onVoiceClick,
  onSpreadClick,
  onShareClick,
  onCatalystsClick,
}: CampaignSignFormProps) {
  // Fetch catalysts for "Led by" line
  const { catalysts } = useCampaignCatalysts(campaignSlug);

  // Form state
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [isPublic, setIsPublic] = useState(true);

  // Validation errors
  const [firstNameError, setFirstNameError] = useState(false);
  const [lastNameError, setLastNameError] = useState(false);
  const [emailError, setEmailError] = useState(false);
  const [emailErrorMsg, setEmailErrorMsg] = useState("");

  const { signCampaign, isSigning, error, clearError } = useSignCampaign({
    campaignSlug,
    campaignTitle,
  });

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
    clearError();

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
    const isEmailValid = validateField("email", email);

    return isFirstNameValid && isLastNameValid && isEmailValid;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) return;

    const displayName = isPublic
      ? `${firstName} ${lastName.charAt(0)}.`
      : "Anonymous";

    const signatureData: CreateCampaignSignatureRequest = {
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      email: email.trim().toLowerCase(),
      display_name: displayName,
      is_public: isPublic,
    };

    console.log("[CampaignSignForm] Calling signCampaign...");
    const result = await signCampaign(signatureData);
    console.log("[CampaignSignForm] signCampaign returned:", result?.id);

    if (result) {
      console.log("[CampaignSignForm] Calling onSignSuccess...");
      onSignSuccess(result);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSubmit(e as unknown as React.FormEvent);
    }
  };

  // Format signature count
  const formatCount = (count: number): string => {
    if (count >= 1000000) {
      return `${(count / 1000000).toFixed(1)}M`;
    }
    if (count >= 1000) {
      return `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}K`;
    }
    return count.toLocaleString();
  };

  const milestone = getFOMOMilestone(signatureCount);
  const progress = Math.min((signatureCount / milestone) * 100, 100);

  return (
    <Card className="overflow-hidden shadow-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900/80">
      <CardContent className="p-4">
        {/* Led by catalysts with avatars */}
        {catalysts.length > 0 && (
          <button
            onClick={onCatalystsClick}
            className="mb-3 flex items-center gap-2 group"
          >
            {/* Avatars */}
            <div className="flex -space-x-1.5">
              {catalysts.map((catalyst, index) => (
                <div
                  key={catalyst.id}
                  className="w-6 h-6 rounded-full border-2 border-white dark:border-gray-900 overflow-hidden bg-gradient-to-br from-teal-50 to-cyan-50 dark:from-teal-900/50 dark:to-cyan-900/50 flex items-center justify-center"
                  style={{ zIndex: catalysts.length - index }}
                >
                  {catalyst.image_url ? (
                    <Image
                      src={catalyst.image_url}
                      alt={catalyst.name}
                      width={24}
                      height={24}
                      sizes="24px"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[10px] font-semibold text-teal-600 dark:text-teal-400">
                      {catalyst.name.charAt(0).toUpperCase()}
                    </span>
                  )}
                </div>
              ))}
            </div>
            {/* Names */}
            <span className="text-xs text-gray-500 dark:text-gray-400 group-hover:text-teal-600 dark:group-hover:text-teal-400 transition-colors">
              Led by <span className="text-gray-700 dark:text-gray-300">{
                (() => {
                  const names = catalysts.map(c => c.name.split(" ")[0]);
                  if (names.length === 1) return names[0];
                  if (names.length === 2) return `${names[0]} and ${names[1]}`;
                  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
                })()
              }</span>
            </span>
          </button>
        )}

        {/* Signature Counter */}
        <div className="mb-3">
          <div className="flex items-baseline gap-2 mb-1.5">
            <span className="font-author text-4xl font-bold text-gray-900 dark:text-white">
              {formatCount(signatureCount)}
            </span>
            <span className="font-dm-sans text-gray-600 dark:text-gray-400 text-sm">
              have signed
            </span>
          </div>

          {/* Progress bar - World class design */}
          <div className="relative h-2.5 rounded-full overflow-visible">
            {/* Track background with subtle inner shadow */}
            <div className="absolute inset-0 bg-gray-200 dark:bg-gray-800 rounded-full shadow-inner" />

            {/* Glow effect behind the bar */}
            <div
              className="absolute -inset-1 rounded-full opacity-50 blur-md"
              style={{
                width: `calc(${progress}% + 8px)`,
                background: "linear-gradient(90deg, #826bff, #826bff, #826bff)",
                animation: "glow-pulse 3s ease-in-out infinite",
              }}
            />

            {/* Main progress bar */}
            <div
              className="absolute inset-y-0 left-0 rounded-full overflow-hidden"
              style={{ width: `${progress}%` }}
            >
              {/* Animated gradient base */}
              <div
                className="absolute inset-0"
                style={{
                  background: "linear-gradient(90deg, #826bff 0%, #826bff 50%, #826bff 100%)",
                  backgroundSize: "200% 100%",
                  animation: "gradient-flow 3s ease infinite",
                }}
              />

              {/* Glass highlight at top */}
              <div
                className="absolute inset-x-0 top-0 h-1/2 rounded-t-full"
                style={{
                  background: "linear-gradient(180deg, rgba(255,255,255,0.3) 0%, rgba(255,255,255,0) 100%)",
                }}
              />

              {/* Traveling light beam */}
              <div
                className="absolute inset-y-0 w-24"
                style={{
                  background: "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.4) 50%, transparent 100%)",
                  animation: "light-beam 2.5s cubic-bezier(0.4, 0, 0.2, 1) infinite",
                }}
              />
            </div>

            {/* Leading edge pulse */}
            <div
              className="absolute top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white shadow-lg"
              style={{
                left: `calc(${progress}% - 4px)`,
                boxShadow: "0 0 8px 2px rgba(168, 85, 247, 0.6), 0 0 16px 4px rgba(168, 85, 247, 0.3)",
                animation: "edge-pulse 2s ease-in-out infinite",
              }}
            />
          </div>

          <style jsx>{`
            @keyframes gradient-flow {
              0%, 100% { background-position: 0% 50%; }
              50% { background-position: 100% 50%; }
            }
            @keyframes glow-pulse {
              0%, 100% { opacity: 0.3; }
              50% { opacity: 0.6; }
            }
            @keyframes light-beam {
              0% { left: -20%; opacity: 0; }
              10% { opacity: 1; }
              90% { opacity: 1; }
              100% { left: 100%; opacity: 0; }
            }
            @keyframes edge-pulse {
              0%, 100% { transform: translateY(-50%) scale(1); opacity: 1; }
              50% { transform: translateY(-50%) scale(1.3); opacity: 0.8; }
            }
          `}</style>
          <p className="font-dm-sans text-xs text-gray-500 dark:text-gray-400 mt-1.5 text-right">
            Next goal: {formatCount(milestone)}
          </p>
        </div>

        {hasSigned ? (
          /* Signed State - Next Steps */
          <div className="space-y-3">
            <p className="font-dm-sans text-xs text-gray-600 dark:text-gray-400">
              You&apos;ve signed. Here&apos;s how you can help even more:
            </p>

            {/* Drive More Dialogue - Primary CTA (top) */}
            {onSpreadClick && (
              <TooltipProvider>
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  onClick={onSpreadClick}
                  className="w-full"
                >
                  <Radio className="h-4 w-4" />
                  Drive More Dialogue
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span
                        className="ml-1 inline-flex"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Info className="w-4 h-4 opacity-70 hover:opacity-100" />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent
                      side="top"
                      className="max-w-xs bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-lg p-3"
                    >
                      <p className="text-sm text-gray-700 dark:text-gray-300">
                        Vote for shows and speakers to cover this topic
                      </p>
                    </TooltipContent>
                  </Tooltip>
                </Button>
              </TooltipProvider>
            )}

              {/* Voice Button */}
              {onVoiceClick && (
                <Button
                  type="button"
                  variant="secondary"
                  size="lg"
                  onClick={onVoiceClick}
                  className="w-full"
                >
                  <Mic className="h-4 w-4" />
                  Add Your Voice
                </Button>
              )}

              {/* Share Button - Tertiary */}
              {onShareClick && (
                <button
                  type="button"
                  onClick={onShareClick}
                  className="w-full h-10 px-4 text-sm inline-flex items-center justify-center gap-2 font-medium text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200 transition-colors duration-200"
                >
                  <Share1Icon className="h-4 w-4" />
                  Share this to multiply your impact
                </button>
              )}

          </div>
        ) : (
          /* Sign Form */
          <form onSubmit={handleSubmit} className="space-y-3">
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
                  value={firstName}
                  onChange={(e) => handleInputChange("firstName", e.target.value)}
                  onKeyDown={handleKeyDown}
                  className={firstNameError ? "border-red-500" : ""}
                  disabled={isSigning}
                />
                {firstNameError && (
                  <p className="text-xs text-red-500">
                    Please enter your first name.
                  </p>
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
                  className={lastNameError ? "border-red-500" : ""}
                  disabled={isSigning}
                />
                {lastNameError && (
                  <p className="text-xs text-red-500">
                    Please enter your last name.
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <Label
                htmlFor="email"
                className="font-dm-sans text-xs font-medium text-foreground"
              >
                Email
              </Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => handleInputChange("email", e.target.value)}
                onKeyDown={handleKeyDown}
                className={emailError ? "border-red-500" : ""}
                disabled={isSigning}
              />
              {emailError && (
                <p className="text-xs text-red-500">{emailErrorMsg}</p>
              )}
            </div>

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
                Display my name publicly on this campaign
              </Label>
            </div>

            {error && (
              <p className="font-dm-sans text-sm text-red-500 bg-red-50 dark:bg-red-950/30 p-2 rounded">
                {error}
              </p>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={isSigning}
              className="w-full"
            >
              {isSigning ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Adding your name...
                </>
              ) : (
                <>
                  <Pencil1Icon className="h-4 w-4" />
                  Add your support
                </>
              )}
            </Button>

            <p className="font-dm-sans text-[0.65rem] text-gray-500 dark:text-gray-400 leading-snug">
              By signing, you accept our{" "}
              <Link
                href="/terms"
                className="text-purple-600 hover:underline"
                target="_blank"
              >
                Terms of Service
              </Link>{" "}
              and{" "}
              <Link
                href="/privacy"
                className="text-purple-600 hover:underline"
                target="_blank"
              >
                Privacy Policy
              </Link>
              , and agree to receive occasional emails about campaigns. You can
              unsubscribe at any time.
            </p>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
