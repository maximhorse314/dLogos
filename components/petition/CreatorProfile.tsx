"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { 
  Avatar, 
  AvatarFallback, 
  AvatarImage 
} from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";

interface CreatorProfileProps {
  creatorId: string;
  creatorName: string;
  creatorImage?: string;
  createdAt: string;
  invert?: boolean; // For use in dark backgrounds
}

export function CreatorProfile({ 
  creatorId, 
  creatorName, 
  creatorImage, 
  createdAt,
  invert = false
}: CreatorProfileProps) {
  const [showProfile, setShowProfile] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  // This would be fetched from an API in a real application
  const creatorInfo = {
    bio: "Creator of petitions focused on environmental issues and social justice. Passionate about bringing important voices together.",
    socials: [
      { name: "Twitter", url: "https://twitter.com", icon: "twitter" },
      { name: "LinkedIn", url: "https://linkedin.com", icon: "linkedin" },
      { name: "Website", url: "https://example.com", icon: "globe" }
    ],
    backedPetitions: [
      { id: "1", title: "Climate Discussion", amount: 50 },
      { id: "2", title: "Tech Ethics Forum", amount: 25 },
      { id: "3", title: "Educational Reform", amount: 0 }, // $0 backed
      { id: "4", title: "Healthcare Initiative", amount: null } // No backing amount (just a supporter)
    ]
  };

  const toggleFollow = () => {
    setIsFollowing(!isFollowing);
    // In a real app, this would call an API to follow/unfollow
  };

  const handleMouseEnter = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    setShowProfile(true);
  };

  const handleMouseLeave = () => {
    timeoutRef.current = setTimeout(() => {
      setShowProfile(false);
    }, 300); // Small delay to prevent immediate closing when moving between elements
  };

  // Clean up timeout on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  // Close profile when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setShowProfile(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const textColor = invert ? "text-white" : "text-foreground";
  const highlightColor = invert ? "text-white" : "text-primary";

  return (
    <div className="relative inline-flex items-center group" ref={profileRef}>
      <button 
        className={`flex items-center space-x-2 hover:opacity-80 transition-opacity ${textColor}`}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        <Avatar className="h-8 w-8">
          {creatorImage ? (
            <AvatarImage src={creatorImage} alt={creatorName} />
          ) : (
            <AvatarFallback className="bg-primary/10 text-primary">
              {creatorName.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          )}
        </Avatar>
        <div>
          <span>Created by </span>
          <span className={`font-semibold ${highlightColor}`}>{creatorName}</span>
          <span className={`ml-2 text-sm ${invert ? "text-white/70" : "text-muted-foreground"}`}>
            on {new Date(createdAt).toLocaleDateString()}
          </span>
        </div>
      </button>

      {/* Profile popup */}
      {showProfile && (
        <Card 
          className="absolute left-0 top-full mt-2 z-50 w-80 p-4 shadow-xl animate-in fade-in-50 zoom-in-95"
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
        >
          <div className="flex items-center space-x-3 mb-3">
            <Avatar className="h-12 w-12">
              {creatorImage ? (
                <AvatarImage src={creatorImage} alt={creatorName} />
              ) : (
                <AvatarFallback className="bg-primary/10 text-primary text-lg">
                  {creatorName.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              )}
            </Avatar>
            <div>
              <h3 className="font-semibold">{creatorName}</h3>
              <Button 
                variant={isFollowing ? "outline" : "default"} 
                size="sm" 
                className="mt-1"
                onClick={toggleFollow}
              >
                {isFollowing ? "Following" : "Follow"}
              </Button>
            </div>
          </div>
          
          <p className="text-sm text-muted-foreground mb-3">
            {creatorInfo.bio}
          </p>
          
          <div className="flex space-x-2 mb-3">
            {creatorInfo.socials.map((social) => (
              <a 
                key={social.name} 
                href={social.url} 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-primary hover:text-primary/80"
                title={social.name}
              >
                {renderSocialIcon(social.icon)}
              </a>
            ))}
          </div>
          
          <div className="border-t border-border pt-3">
            <h4 className="text-sm font-semibold mb-2">Recently Backed Petitions</h4>
            <ul className="space-y-2">
              {creatorInfo.backedPetitions.map((petition) => (
                <li key={petition.id} className="text-sm">
                  <div className="flex justify-between items-center">
                    <Link href={`/petitions/${petition.id}`} className="text-primary hover:text-primary/80 hover:underline">
                      {petition.title}
                    </Link>
                    {petition.amount !== null ? (
                      petition.amount > 0 ? (
                        <Badge variant="outline" className="bg-primary/10 text-primary font-medium text-xs">
                          ${petition.amount}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="bg-primary/10 text-primary font-medium text-xs">
                          Supporter
                        </Badge>
                      )
                    ) : (
                      <Badge variant="outline" className="bg-primary/10 text-primary font-medium text-xs">
                        Supporter
                      </Badge>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      )}
    </div>
  );
}

function renderSocialIcon(type: string) {
  switch(type) {
    case "twitter":
      return (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8.29 20.251c7.547 0 11.675-6.253 11.675-11.675 0-.178 0-.355-.012-.53A8.348 8.348 0 0022 5.92a8.19 8.19 0 01-2.357.646 4.118 4.118 0 001.804-2.27 8.224 8.224 0 01-2.605.996 4.107 4.107 0 00-6.993 3.743 11.65 11.65 0 01-8.457-4.287 4.106 4.106 0 001.27 5.477A4.072 4.072 0 012.8 9.713v.052a4.105 4.105 0 003.292 4.022 4.095 4.095 0 01-1.853.07 4.108 4.108 0 003.834 2.85A8.233 8.233 0 012 18.407a11.616 11.616 0 006.29 1.84"></path>
        </svg>
      );
    case "linkedin":
      return (
        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z" />
        </svg>
      );
    case "globe":
      return (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3.055 11H5a2 2 0 012 2v1a2 2 0 002 2 2 2 0 012 2v2.945M8 3.935V5.5A2.5 2.5 0 0010.5 8h.5a2 2 0 012 2 2 2 0 104 0 2 2 0 012-2h1.064M15 20.488V18a2 2 0 012-2h3.064M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      );
    default:
      return null;
  }
} 
