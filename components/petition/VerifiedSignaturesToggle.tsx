"use client";

import { useState } from "react";

interface VerifiedSignaturesToggleProps {
  count: number;
  onCountClick?: () => void;
}

export function VerifiedSignaturesToggle({ count, onCountClick }: VerifiedSignaturesToggleProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <div className="text-center py-1 relative">
      <div className="flex items-center justify-center">
        <div
          className={`text-6xl font-extrabold ${onCountClick ? "cursor-pointer hover:text-purple-600 transition-colors" : ""}`}
          onClick={onCountClick}
        >
          {count.toLocaleString()}
        </div>
        <div className="bg-blue-600 rounded-full p-1.5 ml-2 -mt-10">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-white" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
          </svg>
        </div>
      </div>

      <div
        className="flex items-center justify-center mt-2 font-semibold text-sm cursor-pointer"
        onClick={() => setIsExpanded(!isExpanded)}
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
      >
        Verified signatures
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className={`h-4 w-4 ml-1 transition-transform ${isExpanded ? "rotate-180" : ""}`}
          viewBox="0 0 20 20"
          fill="currentColor"
        >
          <path fillRule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clipRule="evenodd" />
        </svg>
      </div>

      {isExpanded && (
        <div className="text-xs text-center text-muted-foreground mt-1">
          dLogos helps verifies signatures are from real people.
        </div>
      )}
    </div>
  );
} 
