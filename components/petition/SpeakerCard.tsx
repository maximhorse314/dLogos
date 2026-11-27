"use client";

import { useState, useEffect, forwardRef, useImperativeHandle, Ref } from "react";
import { 
  Avatar, 
  AvatarFallback, 
  AvatarImage 
} from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { PetitionSpeaker } from "@/interfaces/petition";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import Image from "next/image";

interface SpeakerCardProps {
  speaker: PetitionSpeaker;
  allSpeakers?: PetitionSpeaker[];
  currentIndex?: number;
}

export interface SpeakerCardHandle {
  openDialog: () => void;
}

export const SpeakerCard = forwardRef<SpeakerCardHandle, SpeakerCardProps>(
  ({ speaker, allSpeakers = [], currentIndex = 0 }, ref) => {
    const [open, setOpen] = useState(false);
    const [currentSpeakerIndex, setCurrentSpeakerIndex] = useState(currentIndex);
    
    const speakers = allSpeakers.length > 0 ? allSpeakers : [speaker];
    const currentSpeaker = speakers[currentSpeakerIndex];

    // Expose the openDialog method via ref
    useImperativeHandle(ref, () => ({
      openDialog: () => setOpen(true)
    }));

    // Handle keyboard navigation
    useEffect(() => {
      if (!open) return;
      
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "ArrowRight") {
          navigateNext();
        } else if (e.key === "ArrowLeft") {
          navigatePrevious();
        } else if (e.key === "Escape") {
          setOpen(false);
        }
      };
      
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }, [open, currentSpeakerIndex, speakers.length]);

    const navigateNext = () => {
      if (speakers.length <= 1) return;
      setCurrentSpeakerIndex((prev) => (prev + 1) % speakers.length);
    };

    const navigatePrevious = () => {
      if (speakers.length <= 1) return;
      setCurrentSpeakerIndex((prev) => (prev - 1 + speakers.length) % speakers.length);
    };

    const generateContactMessage = (handle: string) => {
      const cleanHandle = handle.startsWith("@") ? handle : `@${handle}`;
      const messages = [
        `Hi ${cleanHandle}! I'd love to see you join this important conversation. Would you be interested in participating?`,
        `${cleanHandle} Your perspective would be incredibly valuable for this discussion. Are you available to join?`,
        `Hello ${cleanHandle}! There's a community petition that has nominated you as a speaker. Would you like to learn more?`,
        `${cleanHandle} We'd be honored to have your voice in this conversation. Could we connect about this opportunity?`,
      ];
      return messages[Math.floor(Math.random() * messages.length)];
    };

    const handleContactClick = (e: React.MouseEvent) => {
      e.stopPropagation();
      
      if (!speaker.x_handle) return;
      
      const cleanHandle = speaker.x_handle.replace("@", "");
      const message = encodeURIComponent(generateContactMessage(speaker.x_handle));
      const url = `https://twitter.com/intent/tweet?text=${message}&url=${encodeURIComponent(window.location.href)}`;
      
      window.open(url, "_blank");
    };

    const getTwitterUrl = (handle: string) => {
      const cleanHandle = handle.replace("@", "");
      return `https://twitter.com/${cleanHandle}`;
    };

    return (
      <>
        {/* Speaker Card */}
        <Card 
          className="p-6 shadow-sm bg-card border border-border/30 hover:shadow-md hover:border-primary/30 transition-all duration-300 flex flex-col items-center cursor-pointer transform hover:scale-[1.02] hover:translate-y-[-4px] relative h-full"
          onClick={() => setOpen(true)}
        >
          {/* Twitter Handle - positioned at top right */}
          {speaker.x_handle && (
            <a 
              href={getTwitterUrl(speaker.x_handle)}
              target="_blank"
              rel="noopener noreferrer"
              className="absolute top-3 right-3 p-1.5 rounded-full hover:bg-primary/10 text-foreground hover:text-primary transition-colors"
              aria-label={`${speaker.name}'s Twitter profile`}
              onClick={(e) => e.stopPropagation()}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </a>
          )}
          
          {/* Avatar */}
          <div className="w-24 h-24 mb-4 group relative overflow-hidden rounded-full">
            <Avatar className="h-24 w-24 border border-border/20 group-hover:border-primary/40 transition-colors duration-300">
              {speaker.image_url ? (
                <AvatarImage 
                  src={speaker.image_url} 
                  alt={speaker.name} 
                  className="object-cover transition-transform duration-300 group-hover:scale-110"
                />
              ) : (
                <AvatarFallback className="bg-background text-foreground text-xl group-hover:bg-primary/10 transition-colors duration-300">
                  {speaker.name?.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              )}
            </Avatar>
          </div>

          {/* Name and Bio */}
          <h3 className="font-bold text-xl text-center group-hover:text-primary transition-colors duration-300 mb-1">
            {speaker.name}
          </h3>
          <p className="text-sm text-muted-foreground/90 text-center mb-3 line-clamp-4">
            {speaker.bio}
          </p>
          
          {/* Relevance */}
          {speaker.relevance && (
            <div className="mt-2 text-sm text-muted-foreground/90 text-center border-t border-border/30 pt-3 w-full">
              <h4 className="text-sm font-bold text-foreground mb-2">Relevance to Conversation</h4>
              <p className="line-clamp-4">{speaker.relevance}</p>
            </div>
          )}
          
          {/* Response Status */}
          <div className="w-full mt-auto pt-3 border-t border-border/30">
            <div className="flex items-center justify-center">
              {speaker.has_responded === true ? (
                <span className="text-emerald-600/90 dark:text-emerald-400/90 text-sm font-medium flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                    <polyline points="22 4 12 14.01 9 11.01"></polyline>
                  </svg>
                  Confirmed
                </span>
              ) : (
                <span className="text-rose-700/90 dark:text-rose-400/90 text-sm font-medium flex items-center gap-1.5">
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="8" x2="12" y2="12"></line>
                    <line x1="12" y1="16" x2="12.01" y2="16"></line>
                  </svg>
                  Awaiting response
                </span>
              )}
            </div>
          </div>
          
          {/* Contact Button */}
          {speaker.x_handle && (
            <div className="w-full px-1 mt-3 pt-3 border-t border-border/30">
              <Button
                onClick={handleContactClick}
                variant="outline"
                size="sm"
                className="w-full text-sm hover:bg-purple-50 hover:border-purple-200 dark:hover:bg-purple-950 dark:hover:border-purple-800 transition-colors group"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="mr-2 group-hover:text-purple-600 dark:group-hover:text-purple-400">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
                Nudge {speaker.name}
              </Button>
            </div>
          )}
        </Card>

        {/* Speaker Modal */}
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden">
            <DialogHeader>
              <DialogTitle className="sr-only">Speaker Details - {currentSpeaker.name}</DialogTitle>
            </DialogHeader>
            
            <div className="relative overflow-y-auto max-h-[calc(90vh-4rem)]">
              {/* Navigation Arrows */}
              {speakers.length > 1 && (
                <>
                  <Button
                    onClick={navigatePrevious}
                    variant="outline"
                    size="icon"
                    className="absolute left-4 top-1/2 transform -translate-y-1/2 z-10 bg-background/80 hover:bg-background"
                    aria-label="Previous speaker"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  
                  <Button
                    onClick={navigateNext}
                    variant="outline"
                    size="icon"
                    className="absolute right-4 top-1/2 transform -translate-y-1/2 z-10 bg-background/80 hover:bg-background"
                    aria-label="Next speaker"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </>
              )}

              <div className="p-6">
                {/* Speaker Header */}
                <div className="mb-6">
                  <h2 className="text-3xl font-semibold text-foreground mb-2">
                    {currentSpeaker.name}
                  </h2>
                  {currentSpeaker.has_responded !== true && (
                    <div className="inline-flex items-center gap-1.5 text-rose-700/90 dark:text-rose-400/90">
                      <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="12" cy="12" r="10"></circle>
                        <line x1="12" y1="8" x2="12" y2="12"></line>
                        <line x1="12" y1="16" x2="12.01" y2="16"></line>
                      </svg>
                      <span className="text-sm font-medium">Awaiting response</span>
                    </div>
                  )}
                  <p className="text-lg text-muted-foreground mt-1">{currentSpeaker.bio}</p>
                </div>

                <div className="flex flex-col lg:flex-row gap-8">
                  {/* Speaker Image and Social */}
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
                            {currentSpeaker.name?.slice(0, 2).toUpperCase()}
                          </span>
                        </div>
                      )}
                    </div>
                    
                    {/* Contact Button */}
                    {currentSpeaker.x_handle && (
                      <div className="mt-4">
                        <Button
                          onClick={(e) => {
                            e.preventDefault();
                            if (currentSpeaker.x_handle) {
                              const cleanHandle = currentSpeaker.x_handle.replace("@", "");
                              const message = encodeURIComponent(generateContactMessage(currentSpeaker.x_handle));
                              const url = `https://twitter.com/intent/tweet?text=${message}&url=${encodeURIComponent(window.location.href)}`;
                              window.open(url, "_blank");
                            }
                          }}
                          variant="outline"
                          size="sm"
                          className="hover:bg-purple-50 hover:border-purple-200 dark:hover:bg-purple-950 dark:hover:border-purple-800 transition-colors group"
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" className="mr-2 group-hover:text-purple-600 dark:group-hover:text-purple-400">
                            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                          </svg>
                          Nudge {currentSpeaker.name}
                        </Button>
                      </div>
                    )}
                  </div>
                  
                  {/* Speaker Details */}
                  <div className="flex-1">
                    {currentSpeaker.relevance && (
                      <div>
                        <h3 className="text-xl font-semibold mb-4">Relevance to Conversation</h3>
                        <p className="text-foreground/90 leading-relaxed">{currentSpeaker.relevance}</p>
                      </div>
                    )}
                  </div>
                </div>
                
                {/* Navigation Indicator */}
                {speakers.length > 1 && (
                  <div className="flex justify-center mt-8 gap-1">
                    {speakers.map((_, idx) => (
                      <div 
                        key={idx} 
                        className={`h-1.5 rounded-full transition-all ${
                          idx === currentSpeakerIndex ? "w-4 bg-primary" : "w-1.5 bg-primary/30"
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </>
    );
  }
);

SpeakerCard.displayName = "SpeakerCard";

