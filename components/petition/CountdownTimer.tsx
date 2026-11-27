"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar, Clock } from "lucide-react";

interface CountdownTimerProps {
  targetDate: string;
  className?: string;
}

interface TimeRemaining {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  total: number;
}

export function CountdownTimer({ targetDate, className = "" }: CountdownTimerProps) {
  const [timeRemaining, setTimeRemaining] = useState<TimeRemaining>({
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
    total: 0,
  });

  const calculateTimeRemaining = useCallback((): TimeRemaining => {
    const target = new Date(targetDate).getTime();
    const now = new Date().getTime();
    const difference = target - now;

    // If the target date is in the past
    if (difference <= 0) {
      return {
        days: 0,
        hours: 0,
        minutes: 0,
        seconds: 0,
        total: 0,
      };
    }

    return {
      days: Math.floor(difference / (1000 * 60 * 60 * 24)),
      hours: Math.floor((difference % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)),
      minutes: Math.floor((difference % (1000 * 60 * 60)) / (1000 * 60)),
      seconds: Math.floor((difference % (1000 * 60)) / 1000),
      total: difference,
    };
  }, [targetDate]);

  useEffect(() => {
    // Initial calculation
    setTimeRemaining(calculateTimeRemaining());

    // Update every second
    const interval = setInterval(() => {
      const time = calculateTimeRemaining();
      setTimeRemaining(time);

      // Clear interval if countdown is over
      if (time.total <= 0) {
        clearInterval(interval);
      }
    }, 1000);

    // Cleanup on unmount
    return () => clearInterval(interval);
  }, [calculateTimeRemaining]);

  const isPastDate = useMemo(() => {
    return new Date(targetDate).getTime() < new Date().getTime();
  }, [targetDate]);

  if (isPastDate) {
    return (
      <div className={`flex items-center ${className}`}>
        <Badge variant="outline" className="text-green-500 border-green-500 font-medium flex items-center gap-1.5">
          <Calendar size={14} />
          Event has started
        </Badge>
      </div>
    );
  }

  return (
    <div className={`flex flex-col ${className}`}>
      <div className="flex items-center mb-2">
        <Badge variant="outline" className="font-medium flex items-center gap-1.5">
          <Calendar size={14} />
          Scheduled Conversation
        </Badge>
      </div>
      <Card className="bg-muted/30 border-muted shadow-sm">
        <CardContent className="p-3">
          <div className="flex items-center gap-1.5 text-sm">
            <Clock size={14} className="text-muted-foreground" />
            <span className="text-muted-foreground">Starts in:</span>
          </div>
          <div className="grid grid-cols-4 gap-1 mt-1.5">
            <div className="flex flex-col items-center">
              <span className="text-xl font-bold">{timeRemaining.days}</span>
              <span className="text-xs text-muted-foreground">days</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="text-xl font-bold">{timeRemaining.hours}</span>
              <span className="text-xs text-muted-foreground">hours</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="text-xl font-bold">{timeRemaining.minutes}</span>
              <span className="text-xs text-muted-foreground">mins</span>
            </div>
            <div className="flex flex-col items-center">
              <span className="text-xl font-bold">{timeRemaining.seconds}</span>
              <span className="text-xs text-muted-foreground">secs</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
} 