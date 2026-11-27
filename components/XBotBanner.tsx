import React, { useState } from "react";
import { ExternalLink, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

interface XBotBannerProps {
  onClose?: () => void;
}

export function XBotBanner({ onClose }: XBotBannerProps) {
  const [isVisible, setIsVisible] = useState(true);

  const handleClose = () => {
    setIsVisible(false);
    onClose?.();
  };

  if (!isVisible) return null;

  return (
    <TooltipProvider delayDuration={0}>
      <div className="bg-gradient-to-r from-blue-50 to-purple-50 dark:from-blue-950/30 dark:to-purple-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-3 sm:p-4 mb-6 relative">
      {/* Close button - always show */}
      <button
        onClick={handleClose}
        className="absolute top-1/2 right-2 -translate-y-1/2 p-1 hover:bg-white/50 dark:hover:bg-gray-800/50 rounded-full transition-colors"
        aria-label="Close banner"
      >
        <X className="h-4 w-4 text-gray-500 dark:text-gray-400" />
      </button>
      
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 pr-8 sm:pr-4">
        {/* Stacked Platform Icons - hidden on mobile */}
        <div className="flex-shrink-0 hidden sm:block">
          <div className="flex -space-x-2">
            {/* Telegram (back) */}
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="w-8 h-8 bg-gray-400 dark:bg-gray-600 rounded-full flex items-center justify-center shadow-md border-2 border-white dark:border-gray-800 opacity-100">
                  <svg 
                    className="w-4 h-4 text-white" 
                    viewBox="0 0 24 24" 
                    fill="currentColor"
                  >
                    <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.568 8.16c-.18 1.896-.962 6.502-1.359 8.627-.168.9-.499 1.201-.82 1.23-.697.064-1.226-.461-1.901-.903-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.244-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.831-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/>
                  </svg>
                </div>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                <p>Coming soon</p>
              </TooltipContent>
            </Tooltip>

            {/* Reddit (middle) */}
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="w-8 h-8 bg-gray-400 dark:bg-gray-600 rounded-full flex items-center justify-center shadow-md border-2 border-white dark:border-gray-800 opacity-100">
                  <svg 
                    className="w-4 h-4 text-white" 
                    viewBox="0 0 24 24" 
                    fill="currentColor"
                  >
                    <path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z"/>
                  </svg>
                </div>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                <p>Coming soon</p>
              </TooltipContent>
            </Tooltip>

            {/* X/Twitter (front) */}
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="w-8 h-8 bg-gradient-to-r from-blue-500 to-purple-600 rounded-full flex items-center justify-center shadow-md border-2 border-white dark:border-gray-800 cursor-pointer hover:scale-105 transition-transform">
                  <svg 
                    className="w-4 h-4 text-white" 
                    viewBox="0 0 24 24" 
                    fill="currentColor"
                  >
                    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                  </svg>
                </div>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                <p>Live</p>
              </TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="text-sm sm:text-base text-gray-700 dark:text-gray-200">
            <span className="font-medium">Podcast hosts and fans can vote on guests directly from X — tag @dlogosxyz, guest handles and the podcast </span>
          </div>
        </div>

        {/* Link button */}
        <div className="flex-shrink-0 w-full sm:w-auto">
          <a
            href="https://www.notion.so/dlogos/How-to-Use-the-dLogos-X-Bot-26803bc5ad758004a549f044c715eb88"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block w-full sm:w-auto"
          >
            <Button
              variant="outline"
              size="sm"
              className="w-full sm:w-auto bg-white/80 dark:bg-gray-800/80 hover:bg-white dark:hover:bg-gray-800 border-blue-200 dark:border-blue-700 text-blue-700 dark:text-blue-300 hover:text-blue-800 dark:hover:text-blue-200 text-xs sm:text-sm h-8 px-3 mr-2"
            >
              <span className="mr-1 sm:mr-2">Learn more</span>
              <ExternalLink className="h-3 w-3" />
            </Button>
          </a>
        </div>
      </div>
      </div>
    </TooltipProvider>
  );
}
