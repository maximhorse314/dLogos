import { Button } from "@/components/ui/button";
import { CheckCircle, RocketIcon, X } from "lucide-react";
import { useRouter } from "next/router";

import Image from "next/image";
interface WelcomeProps {
  firstName: string;
  border?: boolean;
  onComplete?: () => void;
}

export function Welcome({ firstName, border = true, onComplete = () => { } }: WelcomeProps) {
  const router = useRouter();

  const handleExploreHotNominations = () => {
    router.push("/podcasts?scrollTo=search");
    onComplete?.();
  };

  const handleClose = () => {
    onComplete?.();
  };

  return (
    <div className={`relative flex flex-col justify-center items-center bg-card text-center rounded-lg px-6 py-8 space-y-6 min-h-[350px] ${border ? "border border-border" : ""}`}>
      {/* Close button */}
      <button
        onClick={handleClose}
        className="absolute right-4 top-4 rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-accent data-[state=open]:text-muted-foreground"
      >
        <X className="h-4 w-4" />
        <span className="sr-only">Close</span>
      </button>

      {/* Logo */}
      <div className="flex items-center justify-center w-16 h-16 mt-2">
        <Image
          width={64}
          height={64}
          src="/images/logo.png"
          alt="dLogos"
          className="h-16 w-16"
        />
      </div>

      {/* Header section */}
      <div className="space-y-2 text-center">
        <h2 className="text-2xl font-bold">Welcome to dLogos{firstName ? `, ${firstName}` : ""}!</h2>
        <p className="text-muted-foreground">It&apos;s time to shape tomorrow&apos;s dialogues</p>
      </div>

      {/* Features list */}
      <div className="flex flex-col items-start gap-y-3 w-full max-w-md mx-auto">
        <div className="flex items-center gap-3 text-sm text-muted-foreground w-full">
          <CheckCircle className="h-4 w-4 text-green-400 flex-shrink-0" />
          <span className="text-left">Vote on guests for the podcasts you love</span>
        </div>
        <div className="flex items-start gap-3 text-sm text-muted-foreground w-full">
          <CheckCircle className="h-4 w-4 text-green-400 flex-shrink-0 mt-0.5" />
          <span className="text-left">Add thoughtful comments to signal why the conversation matters</span>
        </div>
        <div className="flex items-center gap-3 text-sm text-muted-foreground w-full">
          <CheckCircle className="h-4 w-4 text-green-400 flex-shrink-0" />
          <span className="text-left">Share your vote on social media to rally more voices</span>
        </div>
      </div>

      {/* Bottom text */}
      <div className="text-muted-foreground text-sm text-center max-w-md">
        <span>Every action you take helps champion the dialogue and make it harder to ignore.</span>
      </div>

      {/* CTA Button */}
      <div className="w-full max-w-sm">
        <Button
          onClick={handleExploreHotNominations}
          className="w-full gap-2 bg-gradient-to-r from-purple-600 to-indigo-600 text-white hover:from-purple-700 hover:to-indigo-700 font-medium transition-all duration-300 ease-in-out hover:scale-[1.02] hover:shadow-md"
          size="lg"
        >
          <RocketIcon className="h-4 w-4" />
          Explore Hot Nominations
        </Button>
      </div>
    </div>
  );
}