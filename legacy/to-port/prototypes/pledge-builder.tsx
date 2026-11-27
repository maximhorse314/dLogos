import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { 
  Check, 
  Circle,
  ChevronDown,
  ArrowLeft,
  Plus,
  ChevronRight,
  RefreshCw,
  Loader2,
  Clock,
  Upload,
  DollarSign
} from "lucide-react";
import { useFeatureFlagEnabled } from "posthog-js/react";
import Link from "next/link";

// Mock Data
const mockBeneficiary = {
  id: "ben-1",
  name: "Sam Altman",
  role: "CEO of OpenAI",
  description: "Primary recipient for this conversation",
  imageUrl: "/faces/face-1.jpg",
  icon: "🎯"
};

const mockRecentPledgers = [
  {
    id: "p1",
    name: "Sarah Chen",
    amount: 50,
    timeAgo: "2 minutes ago",
    imageUrl: "/faces/face-2.jpg"
  },
  {
    id: "p2",
    name: "Michael Rodriguez",
    amount: 100,
    timeAgo: "5 minutes ago",
    imageUrl: "/faces/face-3.jpg"
  },
  {
    id: "p3",
    name: "Emma Watson",
    amount: 75,
    timeAgo: "12 minutes ago",
    imageUrl: "/faces/face-4.jpg"
  },
  {
    id: "p4",
    name: "James Kim",
    amount: 200,
    timeAgo: "18 minutes ago",
    imageUrl: "/faces/face-5.jpg"
  },
  {
    id: "p5",
    name: "Lisa Anderson",
    amount: 50,
    timeAgo: "25 minutes ago",
    imageUrl: "/faces/face-6.jpg"
  }
];

const steps = [
  { id: 1, name: "Vote", status: "complete" },
  { id: 2, name: "Carve", status: "complete" },
  { id: 3, name: "Pledge", status: "current" },
  { id: 4, name: "Champion", status: "upcoming" }
];

export default function PledgeBuilderPrototype() {
  const flagValue = useFeatureFlagEnabled("prototype-features");
  const [isProduction, setIsProduction] = useState(false);
  const [pledgeAmount, setPledgeAmount] = useState("100");
  const [fundingOption, setFundingOption] = useState("send-now");
  const [currency, setCurrency] = useState("USD");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsProduction(window.location.hostname === "dlogos.xyz");
    }
  }, []);

  const prototypeFeaturesEnabled = isProduction ? flagValue : true;

  // Show loading state while checking feature flag (only in production)
  if (isProduction && flagValue === undefined) {
    return (
      <div className="flex justify-center items-center h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
      </div>
    );
  }

  // If features are disabled in production, show nothing
  if (isProduction && flagValue === false) {
    return null;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 via-white to-purple-50 dark:from-gray-900 dark:via-gray-800 dark:to-purple-900">
      <div className="container mx-auto px-4 py-8 max-w-5xl">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <Link href="/prototypes">
            <Button variant="ghost" className="gap-2">
              <ArrowLeft className="w-4 h-4" />
              Back to Prototypes
            </Button>
          </Link>
          
          <Badge variant="outline" className="bg-purple-100 dark:bg-purple-900 text-purple-800 dark:text-purple-200 border-purple-300 dark:border-purple-600">
            🧪 Internal Prototype
          </Badge>
        </div>

        {/* Title and Description */}
        <div className="text-center mb-8">
          <h1 className="text-3xl md:text-4xl font-bold text-gray-900 dark:text-white mb-3">
            Bring This Conversation to Life
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            Lorem ipsum
          </p>
        </div>

        {/* Progress Steps */}
        <div className="flex items-center justify-center gap-4 mb-12">
          {steps.map((step, index) => (
            <React.Fragment key={step.id}>
              <div className="flex items-center gap-2">
                {step.status === "complete" ? (
                  <div className="w-8 h-8 rounded-full bg-black dark:bg-white flex items-center justify-center">
                    <Check className="w-5 h-5 text-white dark:text-black" />
                  </div>
                ) : step.status === "current" ? (
                  <div className="w-8 h-8 rounded-full bg-gray-400 dark:bg-gray-600 flex items-center justify-center text-white font-medium">
                    {step.id}
                  </div>
                ) : (
                  <div className="w-8 h-8 rounded-full border-2 border-gray-300 dark:border-gray-600 flex items-center justify-center text-gray-400 font-medium">
                    {step.id}
                  </div>
                )}
                <span className={`text-sm font-medium ${
                  step.status === "upcoming" 
                    ? "text-gray-400 dark:text-gray-500" 
                    : "text-gray-900 dark:text-white"
                }`}>
                  {step.name}
                </span>
              </div>
              {index < steps.length - 1 && (
                <div className="w-8 h-0.5 bg-gray-300 dark:bg-gray-600" />
              )}
            </React.Fragment>
          ))}
          
          {/* Restart button */}
          <Button variant="ghost" size="sm" className="ml-4 gap-2">
            <RefreshCw className="w-4 h-4" />
            RESTART
          </Button>
        </div>

        {/* Main Content Grid */}
        <div className="grid lg:grid-cols-2 gap-8">
          {/* Left Column - Pledge Configuration */}
          <div className="space-y-8">
            {/* Pledge Amount */}
            <div>
              <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
                Pledge Amount
              </h3>
              
              <div className="flex items-center gap-3">
                <div className="relative flex-1">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-semibold text-gray-700 dark:text-gray-300">
                    $
                  </span>
                  <Input
                    type="number"
                    value={pledgeAmount}
                    onChange={(e) => setPledgeAmount(e.target.value)}
                    className="text-2xl font-semibold pl-10 pr-4 h-14 bg-gray-100 dark:bg-gray-800 border-none"
                  />
                </div>
                
                <Button 
                  variant="outline" 
                  className="h-14 px-6 gap-2 bg-gray-400 hover:bg-gray-500 text-white border-none"
                >
                  {currency}
                  <ChevronDown className="w-4 h-4" />
                </Button>
              </div>
            </div>

            {/* Primary Beneficiary */}
            <div>
              <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
                Fund Distribution
              </h3>
              
              <Card className="p-6 bg-gray-100 dark:bg-gray-800 border-none">
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 bg-white dark:bg-gray-700 rounded-lg flex items-center justify-center text-3xl">
                    {mockBeneficiary.icon}
                  </div>
                  
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <h4 className="text-lg font-semibold text-gray-900 dark:text-white">
                        {mockBeneficiary.name}
                      </h4>
                      <Badge variant="secondary" className="text-xs">
                        Primary
                      </Badge>
                    </div>
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      {mockBeneficiary.role}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-500 mt-1">
                      {mockBeneficiary.description}
                    </p>
                  </div>
                </div>
              </Card>
            </div>

            {/* Recent Pledgers - Social Proof */}
            <div>
              <h3 className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-3">
                Recent supporters
              </h3>
              
              <div className="space-y-2">
                {mockRecentPledgers.map((pledger) => (
                  <div 
                    key={pledger.id}
                    className="flex items-center gap-3 p-3 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700"
                  >
                    <Avatar className="w-8 h-8">
                      <AvatarImage src={pledger.imageUrl} alt={pledger.name} />
                      <AvatarFallback>
                        {pledger.name.split(" ").map(n => n[0]).join("")}
                      </AvatarFallback>
                    </Avatar>
                    
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                        {pledger.name}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-500">
                        {pledger.timeAgo}
                      </p>
                    </div>
                    
                    <div className="text-right">
                      <p className="text-sm font-semibold text-gray-900 dark:text-white">
                        ${pledger.amount}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column - Funding Options */}
          <div className="space-y-8">
            <div>
              <h3 className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-4">
                When would you like funds released?
              </h3>
              
              <RadioGroup value={fundingOption} onValueChange={setFundingOption}>
                <div className="space-y-3">
                  {/* Send Now */}
                  <label
                    htmlFor="send-now"
                    className={`flex items-center gap-4 p-4 rounded-lg border-2 cursor-pointer transition-all ${
                      fundingOption === "send-now"
                        ? "border-purple-500 bg-purple-50 dark:bg-purple-900/20"
                        : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
                    }`}
                  >
                    <div className="flex items-center gap-3 flex-1">
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                        fundingOption === "send-now"
                          ? "bg-purple-100 dark:bg-purple-900"
                          : "bg-gray-100 dark:bg-gray-700"
                      }`}>
                        <DollarSign className="w-5 h-5 text-gray-600 dark:text-gray-400" />
                      </div>
                      
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-gray-900 dark:text-white">
                            Send Now
                          </p>
                        </div>
                        <p className="text-xs text-gray-600 dark:text-gray-400">
                          Funds are released immediately to show commitment
                        </p>
                      </div>
                    </div>
                    
                    <RadioGroupItem value="send-now" id="send-now" />
                  </label>

                  {/* When invitation accepted */}
                  <label
                    htmlFor="when-accepted"
                    className={`flex items-center gap-4 p-4 rounded-lg border-2 cursor-pointer transition-all ${
                      fundingOption === "when-accepted"
                        ? "border-purple-500 bg-purple-50 dark:bg-purple-900/20"
                        : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
                    }`}
                  >
                    <div className="flex items-center gap-3 flex-1">
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                        fundingOption === "when-accepted"
                          ? "bg-purple-100 dark:bg-purple-900"
                          : "bg-gray-100 dark:bg-gray-700"
                      }`}>
                        <Check className="w-5 h-5 text-gray-600 dark:text-gray-400" />
                      </div>
                      
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-gray-900 dark:text-white">
                            When invitation accepted
                          </p>
                        </div>
                        <p className="text-xs text-gray-600 dark:text-gray-400">
                          Funds are released when the guest confirms participation
                        </p>
                      </div>
                    </div>
                    
                    <RadioGroupItem value="when-accepted" id="when-accepted" />
                  </label>

                  {/* When episode uploaded */}
                  <label
                    htmlFor="when-uploaded"
                    className={`flex items-center gap-4 p-4 rounded-lg border-2 cursor-pointer transition-all ${
                      fundingOption === "when-uploaded"
                        ? "border-purple-500 bg-purple-50 dark:bg-purple-900/20"
                        : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
                    }`}
                  >
                    <div className="flex items-center gap-3 flex-1">
                      <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                        fundingOption === "when-uploaded"
                          ? "bg-purple-100 dark:bg-purple-900"
                          : "bg-gray-100 dark:bg-gray-700"
                      }`}>
                        <Upload className="w-5 h-5 text-gray-600 dark:text-gray-400" />
                      </div>
                      
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-gray-900 dark:text-white">
                            When episode uploaded
                          </p>
                        </div>
                        <p className="text-xs text-gray-600 dark:text-gray-400">
                          Funds are released when the episode goes live
                        </p>
                      </div>
                    </div>
                    
                    <RadioGroupItem value="when-uploaded" id="when-uploaded" />
                  </label>
                </div>
              </RadioGroup>
            </div>

            {/* Action Buttons */}
            <div className="space-y-3">
              <Button 
                variant="outline" 
                className="w-full h-12 gap-2 border-2 border-gray-300 dark:border-gray-600"
              >
                <Plus className="w-4 h-4" />
                APP PAYMENT OPTIONS
              </Button>
              
              <Button 
                className="w-full h-12 gap-2 bg-black dark:bg-white text-white dark:text-black hover:bg-gray-800 dark:hover:bg-gray-200"
              >
                CONTRIBUTE LATER
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

