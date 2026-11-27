"use client";

import React from "react";
import { 
  X,
  HelpCircle,
  MessageCircle,
  ExternalLink,
  UserPlus
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DISCORD_INVITE_URL } from "@/constants/community";

interface HelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function HelpModal({ isOpen, onClose }: HelpModalProps) {
  if (!isOpen) return null;

  const handleJoinDiscord = () => {
    window.open(DISCORD_INVITE_URL, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="fixed inset-0 z-50">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative flex items-center justify-center min-h-screen p-4">
        <div className="w-full max-w-lg bg-background rounded-xl shadow-lg overflow-hidden animate-in slide-in-from-bottom-2 duration-300 font-author">
          {/* Header */}
          <div className="flex items-center justify-between p-6 border-b border-border">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-500/20 rounded-lg">
                <HelpCircle className="w-5 h-5 text-blue-500" />
              </div>
              <h2 className="text-xl font-semibold text-foreground">
                Get help & support
              </h2>
            </div>
            <button
              onClick={onClose}
              className="p-2 hover:bg-muted rounded-lg transition-colors"
            >
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
          </div>

          {/* Content */}
          <div className="p-6">
            {/* Main message */}
            <div className="mb-6 text-center">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full mb-2 p-2">
                <img 
                  src="/dLogos_logo.svg" 
                  alt="dLogos" 
                  className="w-full h-full object-contain"
                />
              </div>
              <h3 className="text-lg font-semibold text-foreground mb-2">
                Join our community of dialogue shapers
              </h3>
              <p className="text-muted-foreground">
                Connect with other pod fans, get instant help, share ideas, and be part of our growing community.
              </p>
            </div>

            {/* Features */}
            <div className="space-y-3 mb-6">
              <div className="flex items-start gap-3 p-3 bg-muted/50 rounded-lg">
                <MessageCircle className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-foreground">Quick Support</p>
                  <p className="text-xs text-muted-foreground">Get answers from our team and community members</p>
                </div>
              </div>
              
              <div className="flex items-start gap-3 p-3 bg-muted/50 rounded-lg">
                <UserPlus className="w-5 h-5 text-purple-500 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-foreground">Connect with Peers</p>
                  <p className="text-xs text-muted-foreground">Network with fellow dialogue shapers and creators</p>
                </div>
              </div>
              
              <div className="flex items-start gap-3 p-3 bg-muted/50 rounded-lg">
                <HelpCircle className="w-5 h-5 text-green-500 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-foreground">Stay Updated</p>
                  <p className="text-xs text-muted-foreground">Be the first to know about new features and updates</p>
                </div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-3">
              <Button
                variant="outline"
                onClick={onClose}
                className="flex-1"
              >
                Maybe later
              </Button>
              <Button
                onClick={handleJoinDiscord}
                className="flex-1 bg-blue-500 hover:bg-blue-600 text-white"
              >
                <ExternalLink className="w-4 h-4 mr-2" />
                Join community
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

