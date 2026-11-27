"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import { Shield, CheckCircle } from "lucide-react";

import Text from "@/components/ui/atoms/typography/Text";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/atoms/button/Button";

const NEWSLETTER_STORAGE_KEY = "dlogos_newsletter_subscribed";

interface NewsletterSubscriptionProps {
  /** Optional title override */
  title?: React.ReactNode;
  /** Optional description override */
  description?: string;
  /** Optional class name for the section wrapper */
  className?: string;
  /** Hide the dLogos logo */
  hideLogo?: boolean;
}

export function NewsletterSubscription({
  title = <>Subscribe to the <i>Art of Dialogos</i></>,
  description = "Every week, we curate the dialogues shaping our world. Get the best conversations, standout podcast moments, and trending nominations delivered straight to your inbox.",
  className = "",
  hideLogo = false,
}: NewsletterSubscriptionProps) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState("");
  const [isAlreadySubscribed, setIsAlreadySubscribed] = useState(false);

  // Check localStorage on mount
  useEffect(() => {
    const subscribed = localStorage.getItem(NEWSLETTER_STORAGE_KEY);
    if (subscribed === "true") {
      setIsAlreadySubscribed(true);
    }
  }, []);

  const handleSubscribe = async () => {
    if (!email) {
      setStatus("error");
      setMessage("Please enter your email");
      return;
    }

    setStatus("loading");
    setMessage("");

    try {
      const response = await fetch("/api/v2/newsletter/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();

      if (data.success) {
        setStatus("success");
        setMessage(data.data?.message || "Successfully subscribed!");
        setEmail("");
        // Save to localStorage
        localStorage.setItem(NEWSLETTER_STORAGE_KEY, "true");
        setIsAlreadySubscribed(true);
      } else {
        setStatus("error");
        setMessage(data.message || data.error || "Failed to subscribe. Please try again.");
      }
    } catch {
      setStatus("error");
      setMessage("Something went wrong. Please try again.");
    }
  };

  return (
    <section className={className}>
      <Card className="relative overflow-hidden border-0">
        {/* Background Image */}
        <div className="absolute inset-0">
          <Image
            src="/images/speaker_background.svg"
            alt=""
            fill
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-br from-gray-900/90 via-purple-900/80 to-gray-900/90" />
        </div>
        <CardContent className="relative z-10 p-8 md:p-12">
          <div className="flex flex-col items-center text-center max-w-2xl mx-auto">
            {/* dLogos Logo */}
            {!hideLogo && (
              <div className="mb-6">
                <Image 
                  src="/dLogos_logo.svg" 
                  alt="dLogos" 
                  width={64}
                  height={64}
                />
              </div>
            )}
            
            {/* Content */}
            <Text variant="h3" className="text-white mb-3">
              {title}
            </Text>
            <Text variant="bodyL" className="text-gray-300 mb-6">
              {description}
            </Text>
            
            {/* Email Input + Button */}
            {isAlreadySubscribed || status === "success" ? (
              <div className="flex items-center gap-2 text-green-400 mb-4">
                <CheckCircle className="w-5 h-5" />
                <Text variant="bodyM" className="text-green-400">
                  {status === "success" ? message : "You have subscribed"}
                </Text>
              </div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row gap-3 w-full max-w-md mb-4">
                  <Input
                    type="email"
                    placeholder="Enter your email"
                    value={email}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)}
                    onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
                      if (e.key === "Enter") handleSubscribe();
                    }}
                    className="flex-1 h-12 px-4 rounded-xl border border-white/20 bg-white/10 text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                    disabled={status === "loading"}
                  />
                  <Button
                    variant="primary"
                    size="lg"
                    onClick={handleSubscribe}
                    disabled={status === "loading"}
                  >
                    {status === "loading" ? "Subscribing..." : "Subscribe"}
                  </Button>
                </div>
                {status === "error" && message && (
                  <Text variant="bodyS" className="text-red-400 mb-4">
                    {message}
                  </Text>
                )}
              </>
            )}
            
            {/* No spam promise */}
            <div className="flex items-center gap-2 text-gray-400">
              <Shield className="w-4 h-4" />
              <Text variant="bodyS" className="text-gray-400">
                No spam, ever. Unsubscribe anytime.
              </Text>
            </div>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

export default NewsletterSubscription;

