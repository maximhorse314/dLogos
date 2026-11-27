"use client";

import { useState, useEffect } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PetitionSpeaker } from "@/interfaces/petition";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import Image from "next/image";

interface SpeakerCardDialogProps {
  speaker: PetitionSpeaker;
  allSpeakers: PetitionSpeaker[];
  currentIndex: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SpeakerCardDialog({ 
  speaker, 
  allSpeakers, 
  currentIndex,
  open,
  onOpenChange
}: SpeakerCardDialogProps) {
  const [currentSpeaker, setCurrentSpeaker] = useState<PetitionSpeaker>(speaker);
  const [speakerIndex, setSpeakerIndex] = useState<number>(currentIndex);
  const [messageIndex, setMessageIndex] = useState(0);
  
  // Initialize with the current speaker or use the provided speaker array
  const speakers = allSpeakers.length > 0 ? allSpeakers : [speaker];
  
  // Reset current speaker and index when dialog is opened with new data
  useEffect(() => {
    if (open) {
      setSpeakerIndex(currentIndex);
      setCurrentSpeaker(speakers[currentIndex]);
    }
  }, [open, currentIndex, speakers]);
  
  // Handle keyboard navigation
  useEffect(() => {
    if (!open) return;
    
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        navigateNext();
      } else if (e.key === "ArrowLeft") {
        navigatePrevious();
      }
    };
    
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, speakerIndex, speakers]);
  
  // Update current speaker when index changes
  useEffect(() => {
    if (speakers.length > 0) {
      setCurrentSpeaker(speakers[speakerIndex]);
    }
  }, [speakerIndex, speakers]);
  
  const navigateNext = () => {
    if (speakers.length <= 1) return;
    setSpeakerIndex((prevIndex) => (prevIndex + 1) % speakers.length);
  };
  
  const navigatePrevious = () => {
    if (speakers.length <= 1) return;
    setSpeakerIndex((prevIndex) => (prevIndex - 1 + speakers.length) % speakers.length);
  };
  
  // Generate contact message templates
  const generateContactMessages = (handle: string, petitionTitle?: string) => {
    const cleanHandle = handle.startsWith("@") ? handle : `@${handle}`;
    const title = petitionTitle ? ` regarding "${petitionTitle}"` : "";
    
    return [
      `Hi ${cleanHandle}! I'd love to see you join the conversation${title}. Would you be interested in participating?`,
      `${cleanHandle} Your perspective would be incredibly valuable${title}. Are you available to join?`,
      `Hello ${cleanHandle}! I'm reaching out about a petition that nominated you as a speaker${title}. Would you like to learn more?`,
      `${cleanHandle} We'd be honored to have your voice${title}. Could we connect about this opportunity?`,
      `A community has nominated you, ${cleanHandle}, for an important conversation${title}. Would you consider participating?`,
      `${cleanHandle} Your expertise would add so much depth to this discussion${title}. Interested in joining?`,
      `Hello ${cleanHandle}! There's a petition to hear your thoughts${title}. Would you be open to discussing?`,
      `${cleanHandle} We believe your voice matters${title}. Would you consider joining this conversation?`,
    ];
  };
  
  // Get a random message template
  const getRandomMessage = (handle: string, petitionTitle?: string) => {
    const messages = generateContactMessages(handle, petitionTitle);
    setMessageIndex((prev) => (prev + 1) % messages.length);
    return messages[messageIndex];
  };
  
  // Create Twitter intent URL with message
  const createTwitterIntentUrl = (handle: string, petitionTitle?: string) => {
    if (!handle) return "";
    
    const cleanHandle = handle.replace("@", "");
    const message = encodeURIComponent(getRandomMessage(handle, petitionTitle));
    
    return `https://twitter.com/intent/tweet?text=${message}&url=${encodeURIComponent(window.location.href)}`;
  };
  
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl p-0 overflow-hidden">
        <div className="p-10 max-h-[90vh] overflow-y-auto relative">
          {/* Navigation Controls - only show if multiple speakers */}
          {speakers.length > 1 && (
            <>
              {/* Left Navigation Arrow */}
              <button 
                onClick={navigatePrevious}
                aria-label="Previous speaker"
                className="absolute left-4 top-1/2 transform -translate-y-1/2 p-2 rounded-full bg-background/80 hover:bg-background shadow-md z-10"
              >
                <ChevronLeft size={24} />
              </button>
              
              {/* Right Navigation Arrow */}
              <button 
                onClick={navigateNext}
                aria-label="Next speaker"
                className="absolute right-4 top-1/2 transform -translate-y-1/2 p-2 rounded-full bg-background/80 hover:bg-background shadow-md z-10"
              >
                <ChevronRight size={24} />
              </button>
            </>
          )}
          
          {/* Speaker Name and Title */}
          <h2 className="text-3xl font-semibold text-foreground">{currentSpeaker.name}</h2>
          <p className="text-lg text-muted-foreground mt-1 mb-8">{currentSpeaker.bio}</p>
          
          <div className="flex flex-col lg:flex-row gap-8">
            {/* Speaker Image */}
            <div className="flex-shrink-0">
              <div className="w-full max-w-[400px]">
                {currentSpeaker.image_url ? (
                  <Image 
                    src={currentSpeaker.image_url} 
                    alt={currentSpeaker.name || ""} 
                    width={400}
                    height={533}
                    className="w-full h-auto object-cover rounded-md"
                  />
                ) : (
                  <div className="w-full aspect-[3/4] bg-primary/5 flex items-center justify-center rounded-md">
                    <span className="text-4xl text-foreground/40">
                      {currentSpeaker.name?.slice(0, 2).toUpperCase() || ""}
                    </span>
                  </div>
                )}
              </div>
              
              {/* Twitter Handle */}
              {currentSpeaker.x_handle && (
                <div className="mt-4 flex flex-col gap-3">
                  <a 
                    href={`https://twitter.com/${currentSpeaker.x_handle.replace("@", "")}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center text-primary hover:text-primary/80"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" className="mr-2 translate-y-[2px]">
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                    </svg>
                    <span className="flex items-center">@{currentSpeaker.x_handle.replace("@", "")}</span>
                  </a>
                  
                  <div className="flex flex-wrap gap-3 items-center">
                    {currentSpeaker.has_responded === true ? (
                      <div className="inline-flex items-center gap-1.5 text-emerald-600/90 dark:text-emerald-400/90">
                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                          <polyline points="22 4 12 14.01 9 11.01"></polyline>
                        </svg>
                        <span className="text-sm font-medium">Confirmed</span>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 text-rose-700/90 dark:text-rose-400/90">
                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="10"></circle>
                          <line x1="12" y1="8" x2="12" y2="12"></line>
                          <line x1="12" y1="16" x2="12.01" y2="16"></line>
                        </svg>
                        <span className="text-sm font-medium">No response</span>
                      </div>
                    )}
                    
                    <button
                      onClick={() => {
                        if (currentSpeaker.x_handle) {
                          const url = createTwitterIntentUrl(currentSpeaker.x_handle, "");
                          window.open(url, "_blank");
                        }
                      }}
                      className="inline-flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
                    >
                      Shout out
                    </button>
                  </div>
                </div>
              )}
            </div>
            
            {/* Speaker Details */}
            <div className="flex-1">
              {currentSpeaker.relevance && (
                <div>
                  <h3 className="text-xl font-semibold mb-4">Why They&apos;re Speaking</h3>
                  <p className="text-foreground/90 leading-relaxed">{currentSpeaker.relevance}</p>
                </div>
              )}
            </div>
          </div>
          
          {/* Speaker Navigation Indicator */}
          {speakers.length > 1 && (
            <div className="flex justify-center mt-8 gap-1">
              {speakers.map((_, idx) => (
                <div 
                  key={idx} 
                  className={`h-1.5 rounded-full ${
                    idx === speakerIndex ? "w-4 bg-primary" : "w-1.5 bg-primary/30"
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
} 
