import React, { useState, useEffect } from "react";

// CountdownTimer component to display time remaining until the scheduled date
const CountdownTimer = ({ scheduledDate }: { scheduledDate: Date }) => {
  const [timeLeft, setTimeLeft] = useState<{ days: number; hours: number; minutes: number; seconds: number } | null>(null);

  useEffect(() => {
    const calculateTimeLeft = () => {
      const now = new Date();
      const difference = scheduledDate.getTime() - now.getTime();

      if (difference <= 0) {
        setTimeLeft(null);
        return;
      }

      const days = Math.floor(difference / (1000 * 60 * 60 * 24));
      const hours = Math.floor((difference % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((difference % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((difference % (1000 * 60)) / 1000);

      setTimeLeft({ days, hours, minutes, seconds });
    };

    calculateTimeLeft();
    const timerId = setInterval(calculateTimeLeft, 1000);

    return () => clearInterval(timerId);
  }, [scheduledDate]);

  if (!timeLeft) {
    return <div className="text-sm font-medium text-primary">Event has started</div>;
  }

  return (
    <div className="flex items-center space-x-1 text-sm">
      <span className="font-semibold text-primary w-[1.5em] text-center">{timeLeft.days}d</span>
      <span className="text-primary">:</span>
      <span className="font-semibold text-primary w-[1.5em] text-center">{timeLeft.hours}h</span>
      <span className="text-primary">:</span>
      <span className="font-semibold text-primary w-[1.5em] text-center">{timeLeft.minutes}m</span>
      <span className="text-primary">:</span>
      <span className="font-semibold text-primary w-[1.5em] text-center">{timeLeft.seconds}s</span>
    </div>
  );
};

interface ScheduledEventProps {
  scheduledAt: string;
  location?: string;
  petitionSlug?: string;
}

export const ScheduledEvent: React.FC<ScheduledEventProps> = ({ scheduledAt, location, petitionSlug }) => {
  // Temporary condition for demo
  const showRecordingLinks = petitionSlug === "the-future-of-books-belongs-to-readers"; // Replace with real condition later

  if (showRecordingLinks) {
    return (
      <div className="flex items-center h-auto py-2 md:h-10 bg-primary/10 border border-primary/30 rounded-lg px-3 shadow-sm mr-2 flex-wrap md:flex-nowrap">
        <a
          href="https://zoom.us/rec/share/jPwAlHfRLGl8VyR6ETThfaXdkdHxtyR2H7pMAbBSKRoc1nfYth-1Xz3Hi3gu8CM.PAnuvfsx2fsi-lBZ?startTime=1745956921000"
          className="text-foreground font-medium hover:underline mr-3 flex items-center text-sm whitespace-nowrap"
          target="_blank"
          rel="noopener noreferrer"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="mr-2 text-primary"
          >
            <polygon points="5 3 19 12 5 21 5 3" />
          </svg>
          Watch Recording
        </a>
        <span className="text-primary mx-1 md:mx-2 hidden md:inline">|</span>
        <a
          href="/reports/The_Future_of_Books_Belongs_to_Readers_AAR.pdf"
          className="text-foreground font-medium hover:underline mx-0 md:mx-2 flex items-center text-sm whitespace-nowrap"
          target="_blank"
          rel="noopener noreferrer"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="mr-2 text-primary"
          >
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <line x1="8" y1="9" x2="16" y2="9" />
            <line x1="8" y1="13" x2="16" y2="13" />
            <line x1="8" y1="17" x2="12" y2="17" />
          </svg>
          Read Report
        </a>
      </div>
    );
  }

  const scheduledDate = new Date(scheduledAt);
  const formattedDate = scheduledDate.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    // year removed for mobile and tablet
  });
  const formattedDateWithYear = scheduledDate.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
  const formattedTime = scheduledDate.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true
  });

  return (
    <div className="flex items-center h-10 bg-primary/10 border border-primary/30 rounded-lg px-3 shadow-sm mr-2 hidden md:flex">
      <div className="flex items-center gap-2">
        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-primary">
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
        <span className="text-sm font-medium text-black dark:text-primary-foreground hidden lg:inline">Scheduled:</span>
        <div className="text-sm font-medium whitespace-nowrap text-black dark:text-primary-foreground">
          <span className="hidden lg:inline">{formattedDateWithYear}</span>
          <span className="lg:hidden">{formattedDate}</span>
          <span> · {formattedTime}</span>
        </div>
      </div>
      
      <div className="h-5 border-l border-primary/20 mx-2 hidden lg:block" />
      <div className="hidden lg:block">
        <CountdownTimer scheduledDate={scheduledDate} />
      </div>
      
      {location && (
        <>
          <div className="h-5 border-l border-primary/20 mx-2" />
          <a 
            href={location} 
            target="_blank" 
            rel="noopener noreferrer" 
            className="text-black dark:text-white hover:underline flex items-center text-sm font-medium ml-auto lg:ml-0"
          >
            <svg 
              xmlns="http://www.w3.org/2000/svg" 
              width="16" 
              height="16" 
              viewBox="0 0 24 24" 
              fill="none" 
              stroke="currentColor" 
              strokeWidth="2" 
              strokeLinecap="round" 
              strokeLinejoin="round" 
              className="mr-1 text-black dark:text-white"
            >
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
            </svg>
            Join
          </a>
        </>
      )}
    </div>
  );
}; 
