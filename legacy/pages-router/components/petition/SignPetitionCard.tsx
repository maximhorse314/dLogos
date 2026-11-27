import React, { useState, useEffect, useRef, forwardRef, useImperativeHandle } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { VerifiedSignaturesToggle } from "@/components/petition/VerifiedSignaturesToggle";
import { SignatureMilestone } from "@/components/petition/SignatureMilestone";
import { useAuthState } from "@/hooks/useAuthState";
import { Button } from "@/components/ui/button";
import { Pencil1Icon } from "@radix-ui/react-icons";
import { DollarSign } from "lucide-react";
import { useSignPetition } from "@/hooks/useSignPetition";
import { useWalletSignPetition } from "@/hooks/useWalletSignPetition";
import { ProgressSteps } from "@/components/petition/ProgressSteps";
import { useSignatureData } from "@/hooks/useSignatureData";
import { ShareDialog } from "@/components/ShareDialog";
import type { PetitionSpeaker } from "@/interfaces/petition";

interface SignPetitionCardProps {
  petitionSlug: string;
  petitionTitle: string;
  signatureCount: number;
  speakers?: PetitionSpeaker[];
  petitionStatus?: "active" | "funded" | "expired" | "hidden" | "hot" | "crowdfunding";
}

// Define the ref type for the component
export interface SignPetitionCardHandle {
  focusOnFirstNameField: () => void;
}

// Use forwardRef to expose imperative handle
export const SignPetitionCard = forwardRef<SignPetitionCardHandle, SignPetitionCardProps>(({
  petitionSlug,
  petitionTitle,
  signatureCount,
  speakers = [],
  petitionStatus,
}, ref) => {
  const router = useRouter();
  const { userSignedIn, userInfo } = useAuthState();
  // Add state for controlling fade-in animation
  const [isDataReady, setIsDataReady] = useState(false);

  // State for ShareDialog
  const [isShareDialogOpen, setIsShareDialogOpen] = useState(false);

  // State hooks for form fields
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");

  // State for checkbox
  const [isDisplayNameChecked, setIsDisplayNameChecked] = useState(true);

  // Validation erros
  const [firstNameError, setFirstNameError] = useState(false);
  const [lastNameError, setLastNameError] = useState(false);
  const [emailError, setEmailError] = useState(false);

  // Global error
  const [error, setError] = useState<string | null>(null);

  // Refs for the first name input fields
  const desktopFirstNameRef = useRef<HTMLInputElement>(null);
  const mobileFirstNameRef = useRef<HTMLInputElement>(null);

  // New state for tracking successful signing
  const [hasSignedSuccessfully, setHasSignedSuccessfully] = useState(false);

  // Track signing state changes
  const [previousIsSigning, setPreviousIsSigning] = useState(false);

  const { signatureData, hasSigned } = useSignatureData(petitionSlug);

  const { handleSign, isSigning, error: signError } = useSignPetition(
    userSignedIn
      ? {
        petitionSlug,
        petitionTitle,
        isPublic: isDisplayNameChecked
      }
      : {
        petitionSlug,
        petitionTitle,
        firstName,
        lastName,
        email,
        isPublic: isDisplayNameChecked
      }
  );

  // Wallet signing hook
  const { handleWalletSign, isSigning: isWalletSigning, error: walletSignError } = useWalletSignPetition({
    petitionSlug,
    petitionTitle,
    isPublic: isDisplayNameChecked,
  });

  // Share handler function
  const handleShareClick = () => {
    setIsShareDialogOpen(true);
  };

  // Generate share URL
  const getShareUrl = () => {
    if (typeof window !== "undefined") {
      return `${window.location.origin}/petitions/${petitionSlug}`;
    }
    return `/petitions/${petitionSlug}`;
  };

  // Generate pledge URL with query parameters for non-logged-in users
  const getPledgeUrl = () => {
    const baseUrl = `/petitions/${petitionSlug}/pledge`;
    return baseUrl + getFormDataQueryParams();
  };

  // Helper function to generate query parameters from form data
  const getFormDataQueryParams = (): string => {
    if (!userSignedIn && firstName && lastName && email) {
      return `?firstName=${encodeURIComponent(firstName)}&lastName=${encodeURIComponent(lastName)}&email=${encodeURIComponent(email)}`;
    }
    return "";
  };

  // Function to focus on the first name field based on viewport
  const focusOnFirstNameField = () => {
    // Check if we're on mobile or desktop
    const isMobile = window.innerWidth < 768;

    if (isMobile) {
      // Mobile view
      if (mobileFirstNameRef.current) {
        mobileFirstNameRef.current.focus();
      } else {
        // Fallback to direct DOM query if ref doesn't work
        const mobileInput = document.getElementById("mobile-firstName");
        if (mobileInput) {
          (mobileInput as HTMLInputElement).focus();
        }
      }
    } else {
      // Desktop view
      if (desktopFirstNameRef.current) {
        desktopFirstNameRef.current.focus();
      } else {
        // Fallback to direct DOM query if ref doesn't work
        const desktopInput = document.getElementById("desktop-firstName");
        if (desktopInput) {
          (desktopInput as HTMLInputElement).focus();
        }
      }
    }
  };

  // Expose the focusOnFirstNameField method through the ref
  useImperativeHandle(ref, () => ({
    focusOnFirstNameField
  }));

  const handleKeyDown = async (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      if (!validateForm()) return;
      await handleSign(e);
      if (petitionStatus === "crowdfunding") {
        router.push(`/petitions/${petitionSlug}/pledge`);
      } else {
        router.push(`/petitions/${petitionSlug}/comment`);
      }
    }
  };

  // Validate form fields
  const validateField = (field: string, value: string) => {
    switch (field) {
      case "firstName":
        setFirstNameError(value.trim() === "");
        break;
      case "lastName":
        setLastNameError(value.trim() === "");
        break;
      case "email":
        // More comprehensive industry standard email validation
        // RFC 5322 compliant, handling most valid email formats
        const emailRegex = /^(([^<>()\[\]\\.,;:\s@"]+(\.[^<>()\[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;

        // Check for empty values first
        if (value.trim() === "") {
          setEmailError(true);
          setError("Please enter your email address.");
        } else {
          // Validate format and check length limits
          const isValidFormat = emailRegex.test(value.trim());
          const isValidLength = value.length <= 254; // Standard maximum email length
          const localPart = value.split("@")[0] || "";
          const isValidLocalLength = localPart.length <= 64; // Local part shouldn't exceed 64 chars

          const isValid = isValidFormat && isValidLength && isValidLocalLength;
          setEmailError(!isValid);

          if (!isValid) {
            if (!isValidFormat) {
              setError("Please enter a properly formatted email address.");
            } else if (!isValidLength || !isValidLocalLength) {
              setError("Email address is too long.");
            }
          } else {
            setError(null);
          }
        }
        break;
      default:
        break;
    }
  };

  const handleInputChange = (field: string, value: string) => {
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
      default:
        break;
    }
  };

  const validateForm = () => {
    if (userSignedIn) {
      return true;
    }

    console.log("Validating form with:", { firstName, lastName, email });
    validateField("firstName", firstName);
    validateField("lastName", lastName);
    validateField("email", email);

    const isValid = !(firstName.trim() === "" || lastName.trim() === "" || email.trim() === "");
    console.log("Form validation result:", isValid);

    return isValid;
  };

  // Track signing state changes
  useEffect(() => {
    if (previousIsSigning && !isSigning && !signError) {
      // Transition from signing to not signing without errors - success!
      setHasSignedSuccessfully(true);
    }

    setPreviousIsSigning(isSigning);
  }, [isSigning, signError, previousIsSigning]);

  const handleSignButtonClick = async (e: React.FormEvent) => {
    if (hasSigned && !userHasComment) {
      if (petitionStatus === "crowdfunding") {
        // Pass form data as query parameters if user is not logged in
        const queryParams = getFormDataQueryParams();
        router.push(`/petitions/${petitionSlug}/pledge${queryParams}`);
      } else {
        router.push(`/petitions/${petitionSlug}/comment`);
      }
    } else if (userHasComment) {
      router.push(`/petitions/${petitionSlug}/share`);
    } else {
      if (validateForm()) {
        try {
          await handleSign(e);
          // If we get here without error, navigate based on petition status
          if (petitionStatus === "crowdfunding") {
            // Pass form data as query parameters if user is not logged in
            const queryParams = getFormDataQueryParams();
            router.replace(`/petitions/${petitionSlug}/pledge${queryParams}`);
          } else {
            router.replace(`/petitions/${petitionSlug}/comment`);
          }
        } catch (err) {
          console.error("Error signing petition:", err);
          // Error is already handled by useSignPetition
        }
      }
    }
  };

  // Force re-rendering when field values change
  useEffect(() => {
    // This empty dependency array causes the effect to run only once when the component mounts
  }, [firstName, lastName, email]);

  // Effect for fade-in animation when petition data is loaded
  useEffect(() => {
    if (petitionSlug) {
      // Small delay for smoother animation
      const timer = setTimeout(() => {
        setIsDataReady(true);
      }, 150);

      return () => clearTimeout(timer);
    }
  }, [petitionSlug]);

  // Check if the user has added a comment to their signature
  const hasUserComment = () => {
    if (!userInfo || !signatureData) return false;
    return Boolean(signatureData?.comment && signatureData.comment.trim() !== "");
  };

  const userHasComment = hasUserComment();

  // Helper function to render the Sign petition button
  const renderSignPetitionButton = () => {
    const buttonText = userSignedIn && hasSigned
      ? (!userHasComment ? "Take the next step!" : "Amplify this dialogue!")
      : "Sign petition";

    return (
      <Button
        size="lg"
        onClick={handleSignButtonClick}
        className={`bg-gradient-to-r from-purple-600 to-indigo-600 w-full text-white hover:from-purple-700 hover:to-indigo-700 font-medium text-sm py-3 ${!userSignedIn ? "rounded-b-md" : "rounded-md"} sign-petition-button transition-all duration-300 ease-in-out hover:bg-gradient-to-r hover:from-purple-600 hover:to-blue-500 dark:hover:from-purple-600 dark:hover:to-blue-600 hover:scale-[1.02] hover:shadow-md`}
        disabled={isSigning}
      >
        {isSigning ? "Signing..." : (
          <span className="flex items-center justify-center">
            {!(userSignedIn && hasSigned) && <Pencil1Icon className="mr-2 h-4 w-4" />}
            {buttonText}
          </span>
        )}
      </Button>
    );
  };

  // Helper function to render the wallet sign button
  const renderWalletSignButton = () => {
    return (
      <Button
        variant="outline"
        size="lg"
        onClick={handleWalletSign}
        className="w-full border-2 border-purple-300 dark:border-purple-700 text-purple-700 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/30 font-medium text-sm py-3 rounded-md transition-all duration-300 ease-in-out hover:scale-[1.02] hover:shadow-md hover:border-purple-400 dark:hover:border-purple-600"
        disabled={isWalletSigning}
      >
        {isWalletSigning ? (
          <span className="flex items-center justify-center">
            <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent mr-2" />
            Signing...
          </span>
        ) : (
          <span className="flex items-center justify-center">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" className="mr-2">
              <path d="M17.5 8.5H21C21.2652 8.5 21.5196 8.60536 21.7071 8.79289C21.8946 8.98043 22 9.23478 22 9.5V14.5C22 14.7652 21.8946 15.0196 21.7071 15.2071C21.5196 15.3946 21.2652 15.5 21 15.5H17.5C17.2348 15.5 16.9804 15.3946 16.7929 15.2071C16.6054 15.0196 16.5 14.7652 16.5 14.5V9.5C16.5 9.23478 16.6054 8.98043 16.7929 8.79289C16.9804 8.60536 17.2348 8.5 17.5 8.5ZM3 5C3 4.46957 3.21071 3.96086 3.58579 3.58579C3.96086 3.21071 4.46957 3 5 3H19C19.5304 3 20.0391 3.21071 20.4142 3.58579C20.7893 3.96086 21 4.46957 21 5V6.5H16.5C15.9696 6.5 15.4609 6.71071 15.0858 7.08579C14.7107 7.46086 14.5 7.96957 14.5 8.5V15.5C14.5 16.0304 14.7107 16.5391 15.0858 16.9142C15.4609 17.2893 15.9696 17.5 16.5 17.5H21V19C21 19.5304 20.7893 20.0391 20.4142 20.4142C20.0391 20.7893 19.5304 21 19 21H5C4.46957 21 3.96086 20.7893 3.58579 20.4142C3.21071 20.0391 3 19.5304 3 19V5Z" />
            </svg>
            Sign petition with wallet
          </span>
        )}
      </Button>
    );
  };

  // Helper function to render button divider
  const renderButtonDivider = () => {
    return (
      <div className="flex items-center my-3">
        <div className="flex-1 border-t border-gray-200 dark:border-gray-700"></div>
        <span className="px-3 text-xs text-gray-500 dark:text-gray-400">or</span>
        <div className="flex-1 border-t border-gray-200 dark:border-gray-700"></div>
      </div>
    );
  };

  // Helper function to render form fields
  const renderFormFields = (isMobile: boolean) => {
    const prefix = isMobile ? "mobile" : "desktop";
    const gap = isMobile ? "gap-2" : "gap-8";
    const firstNameRef = isMobile ? mobileFirstNameRef : desktopFirstNameRef;

    return (
      <div className="rounded-md px-0 mb-4 space-y-3">
        <div className={`flex ${gap}`}>
          <div className="flex-1 space-y-1.5">
            <Label htmlFor={`${prefix}-firstName`} className="text-sm font-medium text-foreground">First name</Label>
            <Input
              id={`${prefix}-firstName`}
              placeholder=""
              value={firstName}
              onChange={(e) => handleInputChange("firstName", e.target.value)}
              className={firstNameError ? "border-red-500" : ""}
              ref={firstNameRef}
              onKeyDown={handleKeyDown}
            />
            {firstNameError && (
              <div className="flex items-center mt-1 text-red-500">
                <svg className="w-4 h-4 mr-1" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity="0.2" />
                  <path d="M12 8V13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  <circle cx="12" cy="16" r="1" fill="currentColor" />
                </svg>
                <span className="text-[0.62rem]">Please enter a first name.</span>
              </div>
            )}
          </div>
          <div className="flex-1 space-y-1.5">
            <Label htmlFor={`${prefix}-lastName`} className="text-sm font-medium text-foreground">Last name</Label>
            <Input
              id={`${prefix}-lastName`}
              placeholder=""
              value={lastName}
              onChange={(e) => handleInputChange("lastName", e.target.value)}
              className={lastNameError ? "border-red-500" : ""}
              onKeyDown={handleKeyDown}
            />
            {lastNameError && (
              <div className="flex items-center mt-1 text-red-500">
                <svg className="w-4 h-4 mr-1" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity="0.2" />
                  <path d="M12 8V13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  <circle cx="12" cy="16" r="1" fill="currentColor" />
                </svg>
                <span className="text-[0.62rem]">Please enter a last name.</span>
              </div>
            )}
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${prefix}-email`} className="text-sm font-medium text-foreground">Email</Label>
          <Input
            id={`${prefix}-email`}
            type="email"
            placeholder=""
            value={email}
            onChange={(e) => handleInputChange("email", e.target.value)}
            className={emailError ? "border-red-500" : ""}
            onKeyDown={handleKeyDown}
          />
          {emailError && (
            <div className="flex items-center mt-1 text-red-500">
              <svg className="w-4 h-4 mr-1" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" fill="currentColor" fillOpacity="0.2" />
                <path d="M12 8V13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <circle cx="12" cy="16" r="1" fill="currentColor" />
              </svg>
              <span className="text-[0.62rem]">{error || "Please enter a valid email address."}</span>
            </div>
          )}
        </div>
        <div className="flex items-start space-x-2 mt-3">
          <Checkbox
            id={`${prefix}-display-name`}
            checked={isDisplayNameChecked}
            onCheckedChange={(checked) => setIsDisplayNameChecked(checked as boolean)}
            className="mt-0.5 data-[state=checked]:bg-purple-600 data-[state=checked]:border-purple-600 data-[state=checked]:text-white focus-visible:ring-purple-600"
          />
          <Label
            htmlFor={`${prefix}-display-name`}
            className="text-xs text-gray-600 dark:text-gray-400 cursor-pointer leading-relaxed"
          >
            Display my name on this petition
          </Label>
        </div>
      </div>
    );
  };

  // Helper function to render the complete CTA section
  const renderCTASection = (isMobile: boolean = false) => {
    if (petitionSlug === "the-future-of-books-belongs-to-readers") {
      return null;
    }

    const showWalletOption = !userSignedIn || (!hasSigned && userSignedIn);

    return (
      <div className="p-0.5 rounded-lg shadow-sm hover:shadow-md transition-all duration-300">
        {!userSignedIn && renderFormFields(isMobile)}

        {renderSignPetitionButton()}

        {/* Gold Shimmering Pledge Button - Only show for crowdfunding petitions */}
        {petitionStatus === "crowdfunding" && (
          <div className="mt-3">
            <Link href={getPledgeUrl()} className="block">
              <Button
                size="lg"
                className="w-full bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-600 text-yellow-900 hover:from-yellow-500 hover:via-yellow-600 hover:to-yellow-700 font-semibold text-sm py-3 rounded-md transition-all duration-300 ease-in-out hover:scale-[1.02] hover:shadow-lg relative overflow-hidden group"
              >
                <span className="relative z-10 flex items-center justify-center">
                  <DollarSign className="mr-2 h-4 w-4" />
                  Pledge now
                </span>
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent skew-x-12 transform -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-out" />
              </Button>
            </Link>
            <p className="text-center text-[0.7rem] text-gray-500 dark:text-gray-400 mt-[0.3rem]">
              Note: We are NOT charging you at this time
            </p>
          </div>
        )}

        {showWalletOption && (
          <>
            {renderButtonDivider()}
            {renderWalletSignButton()}
          </>
        )}

        {signError && <p className="text-destructive text-sm">{signError}</p>}
        {walletSignError && <p className="text-destructive text-sm">{walletSignError}</p>}

        {/* Terms and Privacy - show when user hasn't signed */}
        {!hasSigned && (
          <p className="text-[0.68rem] text-gray-600 dark:text-muted-foreground mt-3 pt-2 border-t border-border">
            By signing, you accept our <Link href="/terms" className="text-primary hover:underline" target="_blank" rel="noopener noreferrer">Terms of Service</Link> and <Link href="/privacy" className="text-primary hover:underline" target="_blank" rel="noopener noreferrer">Privacy Policy</Link>, and agree to receive occasional emails about campaigns on dLogos.xyz. You can unsubscribe at any time.
          </p>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Desktop version - hidden on mobile */}
      <div className="sticky top-6 h-full">
        <Card className={`overflow-hidden shadow-lg border-purple-200/20 dark:border-purple-700/30 transition-opacity duration-500 ease-in-out ${isDataReady ? "opacity-100" : "opacity-0"} hidden md:flex md:flex-col h-full`} data-testid="sign-petition-card-desktop">
          <ProgressSteps
            currentStep={!hasSigned ? 1 : userHasComment ? 3 : 2}
            showTitle={false}
            reducedPadding={true}
            onShareClick={handleShareClick}
            petitionTitle={petitionTitle}
            petitionSlug={petitionSlug}
          />

          <CardContent className="p-4 lg:p-6 space-y-4 flex-1 flex flex-col">
            {/* Signature Counter & Verification */}
            <div className="">
              <VerifiedSignaturesToggle count={signatureCount} />
            </div>

            {/* Victory message for specific petition or signature milestone */}
            {petitionSlug === "the-future-of-books-belongs-to-readers" ? (
              <div className="bg-green-50 dark:bg-green-950/30 py-3 px-4 rounded-lg border border-green-100 dark:border-green-900 mb-3">
                <h3 className="text-lg font-semibold text-green-700 dark:text-green-400">Victory!</h3>
                <p className="text-sm text-green-600 dark:text-green-500">
                  Thank you to all the supporters who brought this conversation to life!
                </p>
              </div>
            ) : (
              <SignatureMilestone signatureCount={signatureCount} hasSigned={hasSigned} />
            )}

            {/* Watch Recording button - only for specific petition slug */}
            {petitionSlug === "the-future-of-books-belongs-to-readers" && (
              <Button
                variant="outline"
                size="lg"
                className="w-full mb-4 border-purple-300 dark:border-purple-800 text-purple-700 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/30 transition-all duration-300 ease-in-out"
                onClick={() => window.open("https://zoom.us/rec/share/jPwAlHfRLGl8VyR6ETThfaXdkdHxtyR2H7pMAbBSKRoc1nfYth-1Xz3Hi3gu8CM.PAnuvfsx2fsi-lBZ?startTime=1745956921000", "_blank")}
              >
                Watch Recording
              </Button>
            )}

            {/* CTA Button */}
            {renderCTASection()}
          </CardContent>
        </Card>
      </div>

      {/* Mobile version - hidden on desktop */}
      <div className="md:hidden">
        <Card className={`overflow-hidden shadow-lg border-purple-200/20 dark:border-purple-700/30 transition-opacity duration-500 ease-in-out ${isDataReady ? "opacity-100" : "opacity-0"}`} data-testid="sign-petition-card-mobile">
          <ProgressSteps
            currentStep={hasSigned ? 2 : 1}
            showTitle={false}
            reducedPadding={true}
            onShareClick={handleShareClick}
            petitionTitle={petitionTitle}
            petitionSlug={petitionSlug}
          />

          <CardContent className="p-4 lg:p-6 space-y-4 flex-1 flex flex-col">
            {/* Signature Counter & Verification */}
            <div className="">
              <VerifiedSignaturesToggle count={signatureCount} />
            </div>

            {/* Victory message for specific petition or signature milestone (Mobile) */}
            {petitionSlug === "the-future-of-books-belongs-to-readers" ? (
              <div className="bg-green-50 dark:bg-green-950/30 py-3 px-4 rounded-lg border border-green-100 dark:border-green-900 mb-3">
                <h3 className="text-lg font-semibold text-green-700 dark:text-green-400">Victory!</h3>
                <p className="text-sm text-green-600 dark:text-green-500">
                  Thank you to all the supporters who brought this conversation to life!
                </p>
              </div>
            ) : (
              <SignatureMilestone signatureCount={signatureCount} hasSigned={hasSigned} />
            )}

            {/* Watch Recording button - only for specific petition slug (Mobile) */}
            {petitionSlug === "the-future-of-books-belongs-to-readers" && (
              <Button
                variant="outline"
                size="lg"
                className="w-full mb-4 border-purple-300 dark:border-purple-800 text-purple-700 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/30 transition-all duration-300 ease-in-out"
                onClick={() => window.open("https://zoom.us/rec/share/jPwAlHfRLGl8VyR6ETThfaXdkdHxtyR2H7pMAbBSKRoc1nfYth-1Xz3Hi3gu8CM.PAnuvfsx2fsi-lBZ?startTime=1745956921000", "_blank")}
              >
                Watch Recording
              </Button>
            )}

            {/* Mobile CTA Button */}
            {renderCTASection(true)}
          </CardContent>
        </Card>
      </div>

      {/* ShareDialog */}
      <ShareDialog
        title={petitionTitle}
        description="Share this petition to increase the chances of making this conversation happen!"
        shareUrl={getShareUrl()}
        speakers={speakers}
        type="petition"
        open={isShareDialogOpen}
        onOpenChange={setIsShareDialogOpen}
      >
        <div />
      </ShareDialog>
    </>
  );
});

// Add display name to the component
SignPetitionCard.displayName = "SignPetitionCard"; 
