import type { Petition } from "@/interfaces/petition";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useRouter } from "next/navigation";
import { useSignPetition } from "@/hooks/useSignPetition";
import { useAuthState } from "@/hooks/useAuthState";
import NavigationBar from "./NavigationBar";
import { RefObject } from "react";
import Link from "next/link";

interface StickyHeaderProps {
  petition: Petition;
  petitionSigned: boolean;
  signatureCount: number;
  showStickyHeader: boolean;
  scrollToSignatures: () => void;
  scrollToPetitionCard: () => void;
  handleSpeakerAvatarClick?: (speakerIndex: number) => void;
  className?: string;
  tldrRef: RefObject<HTMLDivElement | null>;
  whyThisMattersRef: RefObject<HTMLDivElement | null>;
  speakersRef: RefObject<HTMLElement | null>;
  whatPeopleSayRef: RefObject<HTMLHeadingElement | null>;
}

// Note: The sticky header height has increased due to the new top row.
// Parent components should account for approximately 120-140px total height 
// (varies by screen size) when calculating scroll offsets to sections.

// Utility function to get the current sticky header height for scroll calculations
export const getStickyHeaderHeight = () => {
  // Base heights: top row (~52px) + navigation row (~44px) + borders/padding
  const baseHeight = 100;
  const extraPadding = 20; // Increased padding to ensure section titles are clearly visible
  return baseHeight + extraPadding;
};

// Utility function to scroll to element with proper offset
export const scrollToElementWithOffset = (element: HTMLElement | null) => {
  if (!element) return;
  
  const headerHeight = getStickyHeaderHeight();
  const elementPosition = element.offsetTop;
  const offsetPosition = elementPosition - headerHeight;
  
  window.scrollTo({
    top: offsetPosition,
    behavior: "smooth"
  });
};

export function StickyHeader({
  petition,
  petitionSigned,
  signatureCount,
  showStickyHeader,
  scrollToSignatures,
  scrollToPetitionCard,
  handleSpeakerAvatarClick,
  className = "",
  tldrRef,
  whyThisMattersRef,
  speakersRef,
  whatPeopleSayRef
}: StickyHeaderProps) {
  const router = useRouter();
  const { userSignedIn } = useAuthState();

  const { handleSign, isSigning } = useSignPetition({
    petitionSlug: petition.slug,
    petitionTitle: petition.title,
  });

  const handleSignButtonClick = async (e: React.FormEvent) => {
    if (petitionSigned) {
      router.push(`/petitions/${petition.slug}/comment`);
    } else {
      if (userSignedIn) {
        handleSign(e);
        router.push(`/petitions/${petition.slug}/comment`);
      } else {
        scrollToPetitionCard();
      }
    }
  };

  return (
    <div className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ease-in-out hidden md:block ${showStickyHeader ? "translate-y-0 opacity-100 shadow-lg" : "-translate-y-full opacity-0"}`}>
      <div className="bg-background/95 backdrop-blur-sm border-b">
        <div className={`container mx-auto ${className}`}>
          {/* Top row with logo, petition title, speakers, supporters count, and sign button */}
          <div className="flex items-center justify-between py-3 border-b border-border/50">
            {/* Logo */}
            <div className="flex-shrink-0 mr-6">
              <Link href="/petitions" className="grid place-items-center h-8">
                <svg
                  viewBox="0 0 559 166"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="w-24 h-full dark:text-white text-black"
                >
                  <path
                    d="M115.96 10V127.001H99.808V121.249C96.1855 125.5 90.294 128.207 84.666 128.207C70.194 128.207 58 116.683 58 98.1909C58 79.4309 69.792 66.8349 88.016 66.8349C92.17 66.8349 96.592 67.6389 99.808 68.9789V10.67L115.96 10Z"
                    fill="currentColor"
                  />
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M83 152C121.108 152 152 121.108 152 83C152 44.8924 121.108 14 83 14C44.8924 14 14 44.8924 14 83C14 121.108 44.8924 152 83 152ZM83 166C128.84 166 166 128.84 166 83C166 37.1604 128.84 0 83 0C37.1604 0 0 37.1604 0 83C0 128.84 37.1604 166 83 166Z"
                    fill="currentColor"
                  />
                  <path
                    d="M267.595 46.4395V124.375H251.882V120.933C247.954 124.006 243.166 125.481 238.011 125.481C224.753 125.481 213.582 114.91 213.582 97.9458C213.582 80.736 224.385 69.1809 241.08 69.1809C244.885 69.1809 248.936 69.9185 251.882 71.1477V47.0541L267.595 46.4395ZM251.882 84.3009C249.918 83.4404 246.481 82.7029 243.535 82.7029C235.064 82.7029 229.786 88.3575 229.786 97.4541C229.786 106.305 234.451 111.959 242.307 111.959C245.867 111.959 249.059 111.099 251.882 109.132V84.3009Z"
                    fill="currentColor"
                  />
                  <path
                    d="M280.216 124.375V51.3565H296.543V109.624H326.986L325.759 124.375H280.216Z"
                    fill="currentColor"
                  />
                  <path
                    d="M389.616 97.3312C389.616 113.68 377.34 125.481 360.4 125.481C343.582 125.481 331.184 113.68 331.184 97.3312C331.184 80.9819 343.582 69.1809 360.4 69.1809C377.34 69.1809 389.616 80.9819 389.616 97.3312ZM373.412 97.3312C373.412 88.6034 367.765 82.9487 360.4 82.9487C353.035 82.9487 347.388 88.6034 347.388 97.3312C347.388 106.059 353.035 111.714 360.4 111.714C367.888 111.714 373.412 106.059 373.412 97.3312Z"
                    fill="currentColor"
                  />
                  <path
                    d="M448.242 68.4434L448.119 80.6131H440.017C441.613 82.7029 442.595 85.5302 442.595 88.4804C442.595 99.6668 434.248 107.042 420.622 107.657L414.975 113.189C417.798 112.697 423.077 112.451 425.409 112.451C440.754 112.451 448.978 118.352 448.978 129.415C448.978 140.356 440.631 148.223 420.744 148.223C409.328 148.223 398.771 146.01 392.756 142.322L393.984 128.8C399.017 132.488 410.924 135.438 421.604 135.438C431.915 135.438 434.493 133.349 434.493 129.661C434.493 125.85 431.547 124.375 421.481 124.375C415.343 124.375 407.855 124.99 402.945 126.096V115.156L411.783 106.919C401.103 105.076 395.211 97.6999 395.211 88.4804C395.211 76.8024 404.295 69.1809 418.903 69.1809C422.34 69.1809 425.532 69.6726 428.233 70.5331L448.242 68.4434ZM428.233 88.4804C428.233 83.3175 424.795 79.7526 418.903 79.7526C413.011 79.7526 409.451 83.3175 409.451 88.4804C409.451 93.5204 413.011 97.0853 418.903 97.0853C424.673 97.0853 428.233 93.5204 428.233 88.4804Z"
                    fill="currentColor"
                  />
                  <path
                    d="M511.054 97.3312C511.054 113.68 498.778 125.481 481.838 125.481C465.02 125.481 452.622 113.68 452.622 97.3312C452.622 80.9819 465.02 69.1809 481.838 69.1809C498.778 69.1809 511.054 80.9819 511.054 97.3312ZM494.85 97.3312C494.85 88.6034 489.203 82.9487 481.838 82.9487C474.473 82.9487 468.826 88.6034 468.826 97.3312C468.826 106.059 474.473 111.714 481.838 111.714C489.326 111.714 494.85 106.059 494.85 97.3312Z"
                    fill="currentColor"
                  />
                  <path
                    d="M556.668 71.8853L554.335 84.6697C550.898 82.9487 545.497 81.8424 540.464 81.8424C535.922 81.8424 533.712 83.3175 533.712 85.899C533.712 92.0453 559 89.8326 559 107.903C559 117.368 552.371 125.481 536.167 125.481C528.802 125.481 521.191 123.76 517.14 121.056L517.999 107.78C522.05 110.484 529.293 112.82 535.922 112.82C540.832 112.82 542.919 111.345 542.919 108.64C542.919 102.371 517.631 104.584 517.631 86.3907C517.631 76.8024 526.224 69.1809 540.587 69.1809C546.97 69.1809 552.985 70.1643 556.668 71.8853Z"
                    fill="currentColor"
                  />
                </svg>
              </Link>
            </div>

            <div className="flex items-center flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <h2 className="text-lg font-semibold text-foreground truncate">
                  {petition.title}
                </h2>
                
                {/* Overlapped Speaker Avatars - immediately right of title */}
                {petition.speakers && petition.speakers.length > 0 && (
                  <div className="flex -space-x-2 flex-shrink-0">
                    {petition.speakers.slice(0, 4).map((speaker, index) => (
                      <Avatar 
                        key={speaker.id || index}
                        className="w-8 h-8 border-2 border-background hover:z-10 transition-all duration-200 cursor-pointer hover:scale-110"
                        onClick={() => handleSpeakerAvatarClick?.(index)}
                      >
                        <AvatarImage 
                          src={speaker.image_url} 
                          alt={speaker.name}
                        />
                        <AvatarFallback className="text-xs bg-gradient-to-br from-purple-100 to-blue-100 dark:from-purple-900 dark:to-blue-900">
                          {speaker.name?.charAt(0).toUpperCase() || "S"}
                        </AvatarFallback>
                      </Avatar>
                    ))}
                    {petition.speakers.length > 4 && (
                      <div className="w-8 h-8 rounded-full bg-muted border-2 border-background flex items-center justify-center text-xs font-medium text-muted-foreground">
                        +{petition.speakers.length - 4}
                      </div>
                    )}
                  </div>
                )}
              </div>
              
              {/* Supporters count with purple people icon */}
              <div className="flex items-center gap-1 text-sm text-muted-foreground whitespace-nowrap ml-4">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                  className="text-purple-600"
                >
                  <path
                    d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle
                    cx="9"
                    cy="7"
                    r="4"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M23 21v-2a4 4 0 0 0-3-3.87"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M16 3.13a4 4 0 0 1 0 7.75"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                {signatureCount.toLocaleString()} supporters
              </div>
            </div>
            
            <div className="flex-shrink-0 ml-4 w-[140px]">
              <div className="bg-gradient-to-r from-purple-600 to-indigo-600 p-0.5 rounded-lg shadow-sm hover:shadow-md transition-all duration-300">
                <Button
                  size="sm"
                  onClick={handleSignButtonClick}
                  className="w-full bg-white dark:bg-gray-900 hover:bg-purple-50 dark:hover:bg-gray-800 text-purple-700 dark:text-purple-300 font-medium text-sm py-2 rounded-md sign-petition-button transition-all duration-300 ease-in-out hover:bg-gradient-to-r hover:from-purple-600 
                  hover:to-blue-500 dark:hover:from-purple-600 dark:hover:to-blue-600 hover:scale-[1.02] hover:shadow-md"
                  disabled={isSigning}
                >
                  {petitionSigned ? "Share petition" : isSigning ? "Signing..." : "Sign petition"}
                </Button>
              </div>
            </div>
          </div>

          {/* Navigation row */}
          <div className="flex items-center justify-between py-2">
            {/* Navigation items */}
            <div className="flex-grow overflow-x-auto no-scrollbar">
              <NavigationBar
                petition={petition}
                signatureCount={signatureCount}
                tldrRef={tldrRef}
                whyThisMattersRef={whyThisMattersRef}
                speakersRef={speakersRef}
                whatPeopleSayRef={whatPeopleSayRef}
                scrollToSignatures={scrollToSignatures}
                className="border-0 mb-0 mt-0"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
} 
