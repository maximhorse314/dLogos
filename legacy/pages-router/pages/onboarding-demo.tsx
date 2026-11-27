import { useState, useEffect } from "react";
import { useRouter } from "next/router";
import { OnboardingFlow } from "@/components/auth/OnboardingFlow";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { useAuthState } from "@/hooks/useAuthState";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowLeft, LogIn, Users, Headphones, Star, ArrowRight } from "lucide-react";

export default function OnboardingDemoPage() {
  const router = useRouter();
  const { userSignedIn, userInfo, isLoaded } = useAuthState();
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [userEmail, setUserEmail] = useState("");

  // Check if user is already authenticated
  useEffect(() => {
    if (isLoaded && userSignedIn && userInfo) {
      // If user is already authenticated, redirect to main app or skip onboarding
      // You can customize this behavior based on your needs
      if (userInfo.first_name && userInfo.last_name) {
        // User has completed profile, redirect to main app
        router.push("/petitions");
      } else {
        // User needs to complete onboarding
        setUserEmail(userInfo.email || "");
        setShowOnboarding(true);
      }
    }
  }, [isLoaded, userSignedIn, userInfo, router]);

  const handleAuthComplete = (result: any) => {
    setShowAuthDialog(false);

    if (result && result.isNewUser) {
      // New user - start onboarding
      setUserEmail(result.profile?.email || "");
      setShowOnboarding(true);
    } else {
      // Existing user - redirect to main app
      router.push("/petitions");
    }
  };

  const handleOnboardingComplete = () => {
    setShowOnboarding(false);
    // Redirect to main app after onboarding completion
    router.push("/petitions");
  };

  // Background app content (visible through translucent onboarding)
  const appContent = (
    <div className="min-h-screen bg-gradient-to-br from-purple-100 via-pink-50 to-indigo-100 dark:from-purple-900 dark:via-gray-800 dark:to-indigo-900">
      <div className="container mx-auto px-4 py-16">
        {/* Header */}
        <div className="text-center mb-12">
          <h1 className="text-4xl md:text-6xl font-bold text-gray-900 dark:text-white mb-4">
            Welcome to dLogos
          </h1>
          <p className="text-xl text-gray-600 dark:text-gray-400 max-w-2xl mx-auto mb-8">
            Join the conversation. Discover speakers, nominate podcast guests, and engage with a community of thoughtful individuals.
          </p>
          
          <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
            <Button 
              onClick={() => setShowAuthDialog(true)}
              size="lg" 
              className="gap-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700"
            >
              <LogIn className="w-5 h-5" />
              Get Started
            </Button>
            
            <Button 
              variant="outline" 
              size="lg" 
              onClick={() => router.push("/")}
              className="gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Home
            </Button>
          </div>
        </div>

        {/* Features Preview */}
        <div className="grid md:grid-cols-3 gap-8 max-w-4xl mx-auto">
          <Card className="text-center bg-gradient-to-br from-purple-100 to-indigo-100 dark:from-purple-900/50 dark:to-indigo-900/50 border-purple-200 dark:border-purple-700">
            <CardContent className="p-6">
              <div className="w-16 h-16 bg-gradient-to-br from-purple-500 to-indigo-500 rounded-full flex items-center justify-center mx-auto mb-4 shadow-lg shadow-purple-500/30">
                <Users className="w-8 h-8 text-white" />
              </div>
              <h3 className="text-xl font-semibold mb-2">Discover Speakers</h3>
              <p className="text-gray-600 dark:text-gray-400">
                Find and follow thought leaders, experts, and inspiring voices across various fields.
              </p>
            </CardContent>
          </Card>

          <Card className="text-center bg-gradient-to-br from-indigo-100 to-cyan-100 dark:from-indigo-900/50 dark:to-cyan-900/50 border-indigo-200 dark:border-indigo-700">
            <CardContent className="p-6">
              <div className="w-16 h-16 bg-gradient-to-br from-indigo-500 to-cyan-500 rounded-full flex items-center justify-center mx-auto mb-4 shadow-lg shadow-indigo-500/30">
                <Headphones className="w-8 h-8 text-white" />
              </div>
              <h3 className="text-xl font-semibold mb-2">Nominate Guests</h3>
              <p className="text-gray-600 dark:text-gray-400">
                Suggest speakers for your favorite podcasts and vote on nominations from the community.
              </p>
            </CardContent>
          </Card>

          <Card className="text-center bg-gradient-to-br from-green-100 to-emerald-100 dark:from-green-900/50 dark:to-emerald-900/50 border-green-200 dark:border-green-700">
            <CardContent className="p-6">
              <div className="w-16 h-16 bg-gradient-to-br from-green-500 to-emerald-500 rounded-full flex items-center justify-center mx-auto mb-4 shadow-lg shadow-green-500/30">
                <Star className="w-8 h-8 text-white" />
              </div>
              <h3 className="text-xl font-semibold mb-2">Build Community</h3>
              <p className="text-gray-600 dark:text-gray-400">
                Connect with like-minded individuals and participate in meaningful conversations.
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Call to Action */}
        <div className="text-center mt-16">
          <div className="inline-block bg-gradient-to-br from-orange-100 to-pink-100 dark:from-orange-900/50 dark:to-pink-900/50 rounded-2xl p-8 shadow-2xl border border-orange-200 dark:border-orange-700">
            <h2 className="text-2xl font-bold mb-4">Ready to get started?</h2>
            <p className="text-gray-600 dark:text-gray-300 mb-6">
              Sign up now and complete our interactive onboarding to personalize your experience.
            </p>
            <Button 
              onClick={() => setShowAuthDialog(true)}
              size="lg" 
              className="gap-2 bg-gradient-to-r from-orange-500 to-pink-500 hover:from-orange-600 hover:to-pink-600 shadow-lg shadow-orange-500/30"
            >
              Start Your Journey
              <ArrowRight className="w-5 h-5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Authentication Dialog */}
      <AuthenticationDialog 
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        onComplete={handleAuthComplete}
        allowEditEmail={true}
        title="Join dLogos"
        description="Enter your email to get started with your personalized experience"
      />
    </div>
  );

  return (
    <>
      {/* Background app content */}
      {appContent}
      
      {/* Onboarding overlay when active */}
      {showOnboarding && (
        <OnboardingFlow 
          email={userEmail}
          onComplete={handleOnboardingComplete}
        />
      )}
    </>
  );
}
