"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/router";
import Image from "next/image";
import Link from "next/link";
import { useTheme } from "next-themes";
import { useAuthState } from "@/hooks/useAuthState";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { ReloadIcon } from "@radix-ui/react-icons";
import {
  User,
  Info,
  Shield,
  CreditCard,
  Lock,
  Heart,
  DollarSign,
  Eye,
  EyeOff,
  Check,
  ArrowLeft,
  ArrowRight,
  Copy,
  Share2,
  Twitter,
  Facebook,
  Linkedin,
  X,
  ChevronUp,
  ChevronDown,
  Edit2
} from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import { usePetitionBackers } from "@/hooks/usePetitionBackers";
import { 
  generateDisplayName,
  getAvatarImageUrl,
  getInitials,
  truncateBio,
} from "@/utils/utils";
import { useSignPetition } from "@/hooks/useSignPetition";
import { useSignatureData } from "@/hooks/useSignatureData";
import { usePetitionPledge } from "@/hooks/usePetitionPledge";
import useSWR from "swr";
import { PetitionBacker } from "@/interfaces/petition";

// Mock contributors data - same as TopContributorsBanner
const mockContributors = [
  {
    id: "1",
    name: "Tyler Durden",
    x_handle: "@TylerDurden",
    bio: "Bitcoin Trader",
    image_url: "/faces/tyler.jpg",
    amount: 200000,
    comment: "I will double it.",
    verified: true,
    recent: true
  },
  {
    id: "2",
    name: "Harry Stebbings",
    x_handle: "@HarryStebbings",
    bio: "Founder of 20VC",
    image_url: "/faces/stebbing.jpg",
    amount: 100000,
    comment: "Murdered for a watch In prime London!",
    verified: true,
    recent: false
  }
];

// Helper function to get the correct image URL based on data source
const getContributorImageUrl = (contributor: any) => {
  if (contributor.isMockData) {
    return contributor.image_url; // Use raw image_url for mock data
  }
  return getAvatarImageUrl(contributor.image_url); // Use transformed URL for API data
};

// Supporters Modal Component
function SupportersModal({
  isOpen,
  onClose,
  contributors = [],
  onPledgeNow
}: {
  isOpen: boolean;
  onClose: () => void;
  contributors?: any[];
  onPledgeNow?: () => void;
}) {
  // Track image load errors by contributor id
  const [imageErrorIds, setImageErrorIds] = useState<Record<string, boolean>>({});
  const handleImageError = (id: string) => {
    setImageErrorIds((prev) => ({ ...prev, [id]: true }));
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-md h-[100vh] sm:h-[600px] flex flex-col p-0">
        <DialogHeader className="p-6 pb-4 flex-shrink-0 border-b">
          <DialogTitle className="text-xl font-bold">
            Key Supporters ({contributors.length})
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {contributors.length === 0 ? (
            <div className="text-center text-gray-500 py-8">No supporters yet.</div>
          ) : (
            contributors.map((supporter) => (
              <div key={supporter.id} className="flex items-center gap-4 p-2">
                {/* Support Icon */}
                <div className="w-8 h-8 rounded-full bg-yellow-100 dark:bg-yellow-900/30 flex items-center justify-center flex-shrink-0">
                  <Heart className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />
                </div>

                {/* Profile Picture or Initial */}
                <div className="flex-shrink-0">
                  {(!supporter.image_url || imageErrorIds[supporter.id]) ? (
                    <div className="w-10 h-10 rounded-full bg-purple-300 dark:bg-purple-700 flex items-center justify-center text-white font-bold text-sm select-none">
                      {getInitials(supporter.name)}
                    </div>
                  ) : (
                    <div className="w-10 h-10 rounded-full overflow-hidden">
                      <Image
                        src={getContributorImageUrl(supporter) || ""}
                        alt={supporter.name}
                        width={40}
                        height={40}
                        className="object-cover w-full h-full"
                        onError={() => handleImageError(supporter.id)}
                      />
                    </div>
                  )}
                </div>

                {/* Name and Amount */}
                <div className="flex-1 flex items-center justify-between">
                  <span className="font-medium text-gray-900 dark:text-white">
                    {supporter.name}
                  </span>
                  <div className="text-right">
                    <div className="text-lg font-bold text-gray-900 dark:text-white">
                      ${supporter.amount?.toLocaleString()}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Pledge Now Button */}
        <div className="p-6 pt-4 border-t flex-shrink-0">
          <Button
            onClick={() => {
              onClose();
              onPledgeNow?.();
            }}
            className="w-full bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-600 text-yellow-900 hover:from-yellow-500 hover:via-yellow-600 hover:to-yellow-700 font-semibold py-3 rounded-lg transition-all duration-300 ease-in-out hover:scale-[1.02] hover:shadow-lg"
          >
            Pledge now
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function PledgePage() {
  const router = useRouter();
  const { theme } = useTheme();
  const { userSignedIn, userInfo } = useAuthState();

  const fetcher = (url: string) => fetch(url).then(res => res.json());
  const slug = typeof router.query.slug === "string" ? router.query.slug : undefined;
  const {
    data: petitionData,
    error: petitionError,
    isLoading: isPetitionLoading
  } = useSWR(slug ? `/api/v2/petitions/${slug}` : null, fetcher);

  const [showName, setShowName] = useState<boolean>(true);
  const [comment, setComment] = useState<string>("");
  const [showInvestmentTerms, setShowInvestmentTerms] = useState(false);
  const [showSupportersModal, setShowSupportersModal] = useState(false);
  const [selectedAmount, setSelectedAmount] = useState<number>(25); // Default to $25
  const [customAmount, setCustomAmount] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [firstName, setFirstName] = useState<string>("");
  const [lastName, setLastName] = useState<string>("");
  const [isCustom, setIsCustom] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [pledgeComplete, setPledgeComplete] = useState<boolean>(false);
  const [firstNameError, setFirstNameError] = useState(false);
  const [lastNameError, setLastNameError] = useState(false);
  const [emailError, setEmailError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Track image load errors by contributor id
  const [imageErrorIds, setImageErrorIds] = useState<Record<string, boolean>>({});
  const handleImageError = (id: string) => {
    setImageErrorIds((prev) => ({ ...prev, [id]: true }));
  };

  const petition = petitionData?.data;
  const { handleSign, isSigning, error: signError } = useSignPetition({
    petitionSlug: petition?.slug ?? "",
    petitionTitle: petition?.title ?? "",
    firstName,
    lastName,
    email,
    isPublic: showName,
  });

  const { hasSigned, isLoading: isSignatureLoading } = useSignatureData(slug);

  const { handlePledge, isPledging, error: pledgeError } = usePetitionPledge(slug || "");

  const {
    data,
    isLoading: isContributorsLoading,
    error: contributorsError
  } = usePetitionBackers(slug);

  const contributorsData = data?.data;
  const petitionBackers: PetitionBacker[] = contributorsData?.backers || [];

  const apiBackers = petitionBackers.map((backer: PetitionBacker) => ({
    id: backer.backer_id,
    name: generateDisplayName(backer.backer),
    bio: backer.backer?.bio || "",
    image_url: backer.backer?.image_url || "",
    amount: backer.total_amount || 0,
    verified: !!backer.backer?.x_handle,
    isMockData: false, // Flag to identify API data
  }));

  // Add isMockData flag to mock contributors
  const mockContributorsWithFlag = mockContributors.map(contributor => ({
    ...contributor,
    isMockData: true
  }));

  // Combine mock data with API data for specific petition slug
  const backers = slug === "the-current-state-of-london-harry-stebbings-20vc-x-mayor-sadiq-khan"
    ? [...mockContributorsWithFlag, ...apiBackers]
    : apiBackers;

  // Update totals to include mock data for specific slug
  const mockTotalAmount = slug === "the-current-state-of-london-harry-stebbings-20vc-x-mayor-sadiq-khan"
    ? mockContributorsWithFlag.reduce((sum, contributor) => sum + contributor.amount, 0)
    : 0;
  const mockBackerCount = slug === "the-current-state-of-london-harry-stebbings-20vc-x-mayor-sadiq-khan"
    ? mockContributorsWithFlag.length
    : 0;

  const totalBackedAmount = (contributorsData?.currentAmount ?? 0);
  const goalAmount = contributorsData?.goalAmount ?? 0;
  const backerCount = (contributorsData?.totalBackersCount ?? 0) + mockBackerCount;

  // Initialize email based on authentication state
  useEffect(() => {
    // If deep logged in with email (either through Supabase or shallow login)
    if (userInfo?.email) {
      setEmail(userInfo.email);
    }
    if (userInfo?.first_name) {
      setFirstName(userInfo.first_name);
    }
    if (userInfo?.last_name) {
      setLastName(userInfo.last_name);
    }
    // If signed with Dynamic wallet but no email, leave it empty for user to fill
    // Email from query params would be handled in a separate useEffect if needed
  }, [userInfo]);

  // Handle query parameters to pre-fill form fields
  useEffect(() => {
    if (router.query.firstName && typeof router.query.firstName === "string") {
      setFirstName(router.query.firstName);
    }
    if (router.query.lastName && typeof router.query.lastName === "string") {
      setLastName(router.query.lastName);
    }
    if (router.query.email && typeof router.query.email === "string") {
      setEmail(router.query.email);
    }
  }, [router.query]);

  // Preset amounts
  const presetAmounts = [5, 25, 50, 100];

  // Handle amount selection
  const handleAmountSelect = (amount: number) => {
    setSelectedAmount(amount);
    setIsCustom(false);
    setCustomAmount("");
  };

  // Handle custom amount input
  const handleCustomAmountChange = (value: string) => {
    setCustomAmount(value);
    setIsCustom(true);
    const numValue = parseFloat(value);
    if (!isNaN(numValue) && numValue > 0 && numValue <= 100000) {
      setSelectedAmount(numValue);
    }
  };

  // Email validation regex
  const isValidEmail = (email: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  // Validate form fields
  const validateField = (field: string, value: string) => {
    switch (field) {
      case "firstName":
        return value.trim() === "";
      case "lastName":
        return value.trim() === "";
      case "email":
        // More comprehensive industry standard email validation
        // RFC 5322 compliant, handling most valid email formats
        const emailRegex = /^(([^<>()\[\]\\.,;:\s@"]+(\.[^<>()\[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;

        if (value.trim() === "") {
          return true;
        }

        // Validate format and check length limits
        const isValidFormat = emailRegex.test(value.trim());
        const isValidLength = value.length <= 254; // Standard maximum email length
        const localPart = value.split("@")[0] || "";
        const isValidLocalLength = localPart.length <= 64; // Local part shouldn't exceed 64 chars

        return !(isValidFormat && isValidLength && isValidLocalLength);
      default:
        return false;
    }
  };

  const handleInputChange = (field: string, value: string) => {
    switch (field) {
      case "firstName":
        setFirstName(value);
        setFirstNameError(validateField("firstName", value));
        break;
      case "lastName":
        setLastName(value);
        setLastNameError(validateField("lastName", value));
        break;
      case "email":
        setEmail(value);
        const hasError = validateField("email", value);
        setEmailError(hasError);
        if (hasError) {
          if (value.trim() === "") {
            setError("Please enter your email address.");
          } else {
            setError("Please enter a properly formatted email address.");
          }
        } else {
          setError(null);
        }
        break;
      default:
        break;
    }
  };

  const validateForm = () => {
    const firstNameHasError = validateField("firstName", firstName);
    const lastNameHasError = validateField("lastName", lastName);
    const emailHasError = validateField("email", email);
    const amount = getDisplayAmount();
    const amountHasError = !(amount > 0 && amount <= 100000);

    setFirstNameError(firstNameHasError);
    setLastNameError(lastNameHasError);
    setEmailError(emailHasError);

    if (emailHasError) {
      if (email.trim() === "") {
        setError("Please enter your email address.");
      } else {
        setError("Please enter a properly formatted email address.");
      }
    } else if (amountHasError) {
      setError("Please enter a valid pledge amount (greater than 0 and less than or equal to 100,000).");
    } else {
      setError(null);
    }

    return !(firstNameHasError || lastNameHasError || emailHasError || amountHasError);
  };

  // Handle pledge submission (soft commit)
  const handlePledgeSubmit = async () => {
    if (!validateForm()) {
      return;
    }
    setIsProcessing(true);
    setError(null);
    try {
      // Only sign the petition if the user hasn't signed yet
      if (!hasSigned) {
        await handleSign({ preventDefault: () => { } } as React.FormEvent); // workaround for calling it outside of a form
      }

      // Create the pledge using the API
      const pledgeResult = await handlePledge({
        amount: getDisplayAmount(),
        is_public: showName,
      });

      if (!pledgeResult) {
        throw new Error(pledgeError || "Failed to create pledge");
      }

      setPledgeComplete(true);
      toast({
        title: "Pledge Successful!",
        description: `Thank you for pledging $${selectedAmount} to support this dialogue.`,
      });
      setTimeout(() => {
        router.push(`/petitions/${petition.slug}/comment?pledged=true`);
      }, 1000);
    } catch (error) {
      setIsProcessing(false);
      toast({
        title: "Pledge Failed",
        description: `There was an error processing your pledge. Please try again. ${pledgeError}`,
        variant: "destructive"
      });
    } finally {
      setIsProcessing(false);
    }
  };

  // Get the display amount (custom or selected)
  const getDisplayAmount = () => {
    if (isCustom && customAmount) {
      const numValue = parseFloat(customAmount);
      return !isNaN(numValue) && numValue > 0 && numValue <= 100000 ? numValue : selectedAmount;
    }
    return selectedAmount;
  };

  // Format amount with commas
  const formatAmount = (amount: number) => {
    return amount.toLocaleString();
  };

  if (isPetitionLoading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <span className="text-purple-700 dark:text-purple-300">Loading petition...</span>
      </div>
    );
  }
  if (petitionError || !petitionData?.data) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <span className="text-red-700 dark:text-red-300">Unable to load petition. Please try again later.</span>
      </div>
    );
  }

  // In the render section, handle loading and error states for contributors
  if (isContributorsLoading) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <span className="text-purple-700 dark:text-purple-300">Loading contributors...</span>
      </div>
    );
  }
  if (contributorsError) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <span className="text-red-700 dark:text-red-300">Unable to load contributors. Please try again later.</span>
      </div>
    );
  }

  return (
    <TooltipProvider>
      <div className="max-w-7xl mx-auto py-2 px-4">
        {/* Header with back button */}
        <div className="flex items-center mb-6">
          <Link href={`/petitions/${petition.slug}`}>
            <Button
              variant="ghost"
              className="flex items-center gap-2"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Petition
            </Button>
          </Link>
        </div>


        {/* Header */}
        <div className="text-center mb-8 mt-12">
          <h1 className="text-5xl md:text-6xl font-bold mb-6">
            Catalyze this Dialogue
          </h1>
          <p className="text-lg text-gray-600 dark:text-gray-400">How much would you pledge to bring this conversation to life? All proceeds would go to charity.</p>
        </div>

        {/* Centered Pledge Card */}
        <div className="max-w-md mx-auto mt-16">
          <Card className="overflow-hidden shadow-lg border-purple-200/20 dark:border-purple-700/30">
            <CardContent className="p-6 space-y-6">
              {/* Amount Raised */}
              <div className="text-center">
                <div
                  className="inline-block bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-600 text-yellow-900 hover:from-yellow-500 hover:via-yellow-600 hover:to-yellow-700 font-bold px-6 py-3 rounded-full transition-all duration-300 ease-in-out hover:scale-[1.02] hover:shadow-lg relative overflow-hidden group cursor-pointer"
                  onClick={() => setShowSupportersModal(true)}
                >
                  <span className="relative z-10 text-3xl">
                    {totalBackedAmount ? `$${totalBackedAmount.toLocaleString()}` : "$0"}
                  </span>
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent skew-x-12 transform -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-out" />
                </div>
                <div className="flex items-center justify-center mt-3 cursor-pointer hover:opacity-80 transition-opacity" onClick={() => setShowSupportersModal(true)}>
                  <span className="ml-3 text-gray-600 dark:text-gray-400 font-medium">
                    {backerCount ? `${backerCount} contributors` : "0 contributors"}
                  </span>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="mt-6 mb-4">
                <div className="flex justify-between items-center mb-2">
                  <span className="text-xs text-gray-500 dark:text-gray-400">Progress</span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">Goal: <span className="text-yellow-600 dark:text-yellow-400 font-semibold">{goalAmount ? `$${goalAmount.toLocaleString()}` : "$0"}</span></span>
                </div>
                <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                  <div
                    className="bg-gradient-to-r from-purple-500 to-purple-600 h-2 rounded-full transition-all duration-500 ease-in-out"
                    style={{ width: `${goalAmount ? Math.min((totalBackedAmount / goalAmount) * 100, 100) : 0}%` }}
                  ></div>
                </div>
                <div className="text-center mt-1">
                  <span className="text-xs text-gray-500 dark:text-gray-400 font-bold">
                    {goalAmount ? Math.round((totalBackedAmount / goalAmount) * 100) : 0}% funded
                  </span>
                </div>
              </div>

              {/* Amount Selection */}
              <div className="space-y-4">
                <div className="text-center">
                  <h3 className="text-lg font-semibold mb-3 text-gray-700 dark:text-gray-300">
                    Choose your pledge amount
                  </h3>
                </div>

                {/* Preset Amount Buttons */}
                <div className="grid grid-cols-2 gap-2">
                  {presetAmounts.map((amount) => (
                    <button
                      key={amount}
                      onClick={() => handleAmountSelect(amount)}
                      className={`p-3 rounded-lg border-2 transition-all duration-200 ${selectedAmount === amount && !isCustom
                        ? "border-purple-500 bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-300"
                        : "border-gray-200 dark:border-gray-600 hover:border-purple-300 dark:hover:border-purple-600 hover:bg-purple-50/50 dark:hover:bg-purple-900/10"
                        }`}
                    >
                      <div className="text-lg font-semibold">${amount}</div>
                    </button>
                  ))}
                </div>
                {/* Custom Amount Input */}
                <div className="space-y-2">
                  <Label htmlFor="custom-amount" className="text-sm font-medium">
                    Custom amount
                  </Label>
                  <div className="relative">
                    <DollarSign className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-gray-400" />
                    <Input
                      id="custom-amount"
                      type="number"
                      placeholder="Enter amount"
                      value={customAmount}
                      onChange={(e) => handleCustomAmountChange(e.target.value)}
                      className={`pl-10 ${isCustom && customAmount
                        ? "border-purple-500 bg-purple-50 dark:bg-purple-900/20"
                        : ""
                        }`}
                      min="1"
                      max="100000"
                      step="0.01"
                    />
                  </div>
                </div>

                {/* Payment Notice */}
                <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
                  <div className="flex items-start gap-2">
                    <Info className="h-4 w-4 text-blue-600 dark:text-blue-400 mt-0.5 flex-shrink-0" />
                    <div className="text-xs text-blue-800 dark:text-blue-200">
                      <p className="font-medium mb-1">Pledge now, pay later</p>
                      <p>When both speakers accept, you&apos;ll be notified via email and can edit or cancel your pledge at any time. All funds go to a charity you help choose.</p>
                    </div>
                  </div>
                </div>

                {/* Form Fields Section */}
                <div className="space-y-6">
                  {/* Show Account Info if logged in with complete profile */}
                  {userInfo?.first_name && userInfo?.last_name && userInfo?.email ? (
                    <div className="flex items-center gap-3 p-4 bg-gray-50 dark:bg-gray-800/50 rounded-lg border">
                      <div className="w-12 h-12 rounded-full overflow-hidden flex-shrink-0">
                        {userInfo.image_url ? (
                          <Image
                            src={getAvatarImageUrl(userInfo.image_url) || ""}
                            alt={`${userInfo.first_name} ${userInfo.last_name}`}
                            width={48}
                            height={48}
                            className="object-cover w-full h-full"
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-purple-500 to-purple-600 flex items-center justify-center">
                            <span className="text-white font-semibold text-lg">
                              {userInfo.first_name?.[0]}{userInfo.last_name?.[0]}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="flex-1">
                        <p className="font-medium text-gray-900 dark:text-white">
                          {userInfo.first_name} {userInfo.last_name}
                        </p>
                        <p className="text-sm text-gray-600 dark:text-gray-400">
                          {userInfo.email}
                        </p>
                        {/* Mobile verification status - below email */}
                        <div className="mt-1 sm:hidden">
                          {userInfo.supabase_user_id ? (
                            <div className="inline-flex items-center gap-1 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 px-2 py-1 rounded-full text-xs font-medium">
                              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                              </svg>
                              <span>Verified</span>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1 bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 px-2 py-1 rounded-full text-xs font-medium">
                              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                              </svg>
                              <span>Unverified</span>
                            </div>
                          )}
                        </div>
                      </div>
                      {/* Desktop verification status - right side */}
                      <div className="text-right hidden sm:block">
                        {userInfo.supabase_user_id ? (
                          <div className="inline-flex items-center gap-1 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 px-2 py-1 rounded-full text-xs font-medium">
                            <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                            </svg>
                            <span>Verified</span>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1 bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 px-2 py-1 rounded-full text-xs font-medium">
                            <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                              <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                            </svg>
                            <span>Unverified</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Name Fields Row */}
                      <div className="grid grid-cols-2 gap-4">
                        {/* First Name Input */}
                        <div>
                          <Label htmlFor="firstName" className="text-base font-medium">
                            First name
                          </Label>
                          <Input
                            id="firstName"
                            value={firstName}
                            onChange={(e) => handleInputChange("firstName", e.target.value)}
                            className={`mt-2 ${firstNameError ? "border-red-500" : ""}`}
                          />
                          {firstNameError && (
                            <div className="flex items-center mt-2 text-red-500">
                              <svg className="w-4 h-4 mr-1" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity="0.2" />
                                <path d="M12 8V13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                                <circle cx="12" cy="16" r="1" fill="currentColor" />
                              </svg>
                              <span className="text-sm">Please enter a first name.</span>
                            </div>
                          )}
                        </div>

                        {/* Last Name Input */}
                        <div>
                          <Label htmlFor="lastName" className="text-base font-medium">
                            Last name
                          </Label>
                          <Input
                            id="lastName"
                            value={lastName}
                            onChange={(e) => handleInputChange("lastName", e.target.value)}
                            className={`mt-2 ${lastNameError ? "border-red-500" : ""}`}
                          />
                          {lastNameError && (
                            <div className="flex items-center mt-2 text-red-500">
                              <svg className="w-4 h-4 mr-1" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity="0.2" />
                                <path d="M12 8V13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                                <circle cx="12" cy="16" r="1" fill="currentColor" />
                              </svg>
                              <span className="text-sm">Please enter a last name.</span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Email Input */}
                      <div>
                        <Label htmlFor="email" className="text-base font-medium">
                          Email
                        </Label>
                        <Input
                          id="email"
                          type="email"
                          value={email}
                          onChange={(e) => handleInputChange("email", e.target.value)}
                          className={`mt-2 ${emailError ? "border-red-500" : ""}`}
                        />
                        {emailError && (
                          <div className="flex items-center mt-2 text-red-500">
                            <svg className="w-4 h-4 mr-1" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                              <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity="0.2" />
                              <path d="M12 8V13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                              <circle cx="12" cy="16" r="1" fill="currentColor" />
                            </svg>
                            <span className="text-sm">{error || "Please enter a valid email address."}</span>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>


                {/* Golden Pledge Button */}
                <Button
                  size="lg"
                  onClick={handlePledgeSubmit}
                  disabled={isProcessing || isSigning || getDisplayAmount() <= 0 || !email || !firstName || !lastName}
                  className="w-full bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-600 text-yellow-900 hover:from-yellow-500 hover:via-yellow-600 hover:to-yellow-700 font-semibold text-sm py-3 rounded-md transition-all duration-300 ease-in-out hover:scale-[1.02] hover:shadow-lg relative overflow-hidden group disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span className="relative z-10 flex items-center justify-center">
                    {isProcessing || isSigning ? (
                      <>
                        <ReloadIcon className="mr-2 h-4 w-4 animate-spin" />
                        Processing...
                      </>
                    ) : (
                      <>
                        <DollarSign className="mr-2 h-4 w-4" />
                        Pledge ${formatAmount(getDisplayAmount())}
                      </>
                    )}
                  </span>
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent skew-x-12 transform -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-out" />
                </Button>
                {/* Show petition signing error if any */}
                {signError && (
                  <div className="mt-2 text-red-500 text-sm">{signError}</div>
                )}
              </div>

              {/* Show Name Checkbox */}
              <div className="flex items-center justify-center space-x-2 md:pt-3">
                <Checkbox
                  id="show-name-checkbox"
                  checked={showName}
                  onCheckedChange={(checked) => setShowName(Boolean(checked))}
                />
                <Label
                  htmlFor="show-name-checkbox"
                  className="text-xs text-muted-foreground cursor-pointer leading-none"
                >
                  Show my name in the supporters list
                </Label>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Featured Catalysts Section - Center aligned with pledge card */}
        <div className="max-w-md mx-auto mt-12">
          <div className="space-y-4">
            <div className="text-center">
              <h3 className="text-sm font-medium text-muted-foreground mb-3">
                Featured Catalysts
              </h3>
            </div>

            {/* Compact contributor list */}
            <div className="space-y-3">
              {backers?.slice(0, 3).map((backer: any, index: number) => (
                <div key={backer.id} className="flex items-center gap-3 p-3 rounded-lg bg-gray-50/50 dark:bg-gray-800/30 hover:bg-gray-100/50 dark:hover:bg-gray-800/50 transition-colors">
                  <div className="w-8 h-8 rounded-full overflow-hidden flex-shrink-0">
                    {(!backer.image_url || imageErrorIds[backer.id]) ? (
                      <div className="w-8 h-8 rounded-full bg-purple-300 dark:bg-purple-700 flex items-center justify-center text-white font-bold text-xs select-none">
                        {getInitials(backer.name)}
                      </div>
                    ) : (
                      <Image
                        src={getContributorImageUrl(backer) || ""}
                        alt={backer.name}
                        width={32}
                        height={32}
                        className="object-cover"
                        onError={() => handleImageError(backer.id)}
                      />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1">
                      <p className="text-sm font-medium truncate">{backer.name}</p>
                      {backer.verified && (
                        <Check className="h-3 w-3 text-blue-500 flex-shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate" title={backer.bio}>
                      {truncateBio(backer.bio, 20)}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-sm font-bold text-green-600">
                      ${backer.amount.toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}

              {/* Third position - "Are you next?" card */}
              <div
                className="flex items-center gap-3 p-3 rounded-lg bg-gradient-to-r from-yellow-50 to-orange-50 dark:from-yellow-900/20 dark:to-orange-900/20 border-2 border-dashed border-yellow-300 dark:border-yellow-600 hover:bg-gradient-to-r hover:from-yellow-100 hover:to-orange-100 dark:hover:from-yellow-900/30 dark:hover:to-orange-900/30 transition-colors"
              >
                <div className="w-8 h-8 rounded-full flex-shrink-0 bg-gradient-to-br from-yellow-200 to-orange-200 dark:from-yellow-800 dark:to-orange-800 flex items-center justify-center">
                  <span className="text-yellow-600 dark:text-yellow-400 font-bold text-lg">?</span>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1">
                    <p className="text-sm font-medium text-yellow-700 dark:text-yellow-300">Be the next catalyst</p>
                  </div>
                  <p className="text-xs text-yellow-600 dark:text-yellow-400">Top supporters get spotlighted on dLogos</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-sm font-bold text-yellow-600 dark:text-yellow-400">
                    Your pledge
                  </p>
                </div>
              </div>
            </div>

            <div className="text-center">
              <button
                onClick={() => setShowSupportersModal(true)}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors"
              >
                View all {backerCount ? backerCount : 0} contributors →
              </button>
            </div>
          </div>
        </div>

        {/* Skip for now button */}
        <div className="text-center mt-12 mb-8">
          <Link href={`/petitions/${petition.slug}/comment`}>
            <Button
              variant="outline"
              className="text-muted-foreground hover:text-foreground"
            >
              Skip for now
            </Button>
          </Link>
        </div>

        {/* Supporters Modal */}
        <SupportersModal
          isOpen={showSupportersModal}
          onClose={() => setShowSupportersModal(false)}
          contributors={backers}
          onPledgeNow={() => {
            // Scroll to the pledge form
            window.scrollTo({ top: 360, behavior: "smooth" });
          }}
        />

        {/* Custom CSS for hiding scrollbars and spinner buttons */}
        <style jsx global>{`
                    .scrollbar-hide {
                        -ms-overflow-style: none;
                        scrollbar-width: none;
                    }
                    .scrollbar-hide::-webkit-scrollbar {
                        display: none;
                    }
                    
                    /* Hide spinner buttons on number inputs */
                    .no-spinner::-webkit-outer-spin-button,
                    .no-spinner::-webkit-inner-spin-button {
                        -webkit-appearance: none;
                        margin: 0;
                        display: none;
                    }
                    
                    .no-spinner[type="number"] {
                        -moz-appearance: textfield;
                        appearance: textfield;
                    }
                    
                    /* More aggressive removal of spinners */
                    input[type="number"].no-spinner::-webkit-outer-spin-button,
                    input[type="number"].no-spinner::-webkit-inner-spin-button {
                        -webkit-appearance: none !important;
                        margin: 0 !important;
                        display: none !important;
                    }
                    
                    input[type="number"].no-spinner {
                        -moz-appearance: textfield !important;
                        appearance: textfield !important;
                    }
                `}</style>
      </div>
    </TooltipProvider>
  );
} 
