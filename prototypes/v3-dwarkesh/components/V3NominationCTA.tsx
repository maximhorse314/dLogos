"use client";

import React from "react";
import { Sparkles, UserPlus, Lightbulb } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";

export function V3NominationCTA() {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-dld-violet/20 via-dld-violet/10 to-dld-violet/20 border border-dld-violet/20">
      {/* Glow effect */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(130,107,255,0.1)_0%,transparent_70%)]" />
      <div className="relative px-6 sm:px-10 py-8 sm:py-10 text-center">
        <div className="flex items-center justify-center gap-2 mb-3">
          <Sparkles className="w-5 h-5 text-dld-gold2" />
          <h3 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white font-author">Shape the Next Episode</h3>
          <Sparkles className="w-5 h-5 text-dld-gold2" />
        </div>
        <p className="text-gray-500 dark:text-gray-400 text-sm mb-6 max-w-lg mx-auto">
          Nominate a guest, suggest a topic, or vote to amplify the community&apos;s voice
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <Button variant="primary" size="sm">
            <UserPlus className="w-4 h-4" />
            Nominate a Guest
          </Button>
          <Button variant="secondary" size="sm">
            <Lightbulb className="w-4 h-4" />
            Suggest a Topic
          </Button>
        </div>
      </div>
    </div>
  );
}
