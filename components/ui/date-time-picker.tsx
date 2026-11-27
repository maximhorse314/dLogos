"use client";

import * as React from "react";
import { Calendar as CalendarIcon, Clock } from "lucide-react";
import { format } from "date-fns";
import { cn } from "utils/utils";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export interface DateTimePickerProps {
  date: Date | undefined;
  setDate: (date: Date | undefined) => void;
  className?: string;
}

export function DateTimePicker({
  date,
  setDate,
  className,
}: DateTimePickerProps) {
  const [selectedTime, setSelectedTime] = React.useState<string>(
    date
      ? format(date, "HH:mm")
      : format(new Date(new Date().setMinutes(0)), "HH:mm")
  );
  
  // Get user's timezone
  const [timezone, setTimezone] = React.useState<string>("");
  
  React.useEffect(() => {
    // Get user's timezone using Intl.DateTimeFormat
    const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setTimezone(userTimezone);
  }, []);

  // Update the date when the time changes
  React.useEffect(() => {
    if (date && selectedTime) {
      const [hours, minutes] = selectedTime.split(":");
      const newDate = new Date(date);
      newDate.setHours(parseInt(hours), parseInt(minutes));
      setDate(newDate);
    }
  }, [selectedTime, date, setDate]);

  const handleTimeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setSelectedTime(event.target.value);
  };

  const handleSelect = (selectedDate: Date | undefined) => {
    if (selectedDate) {
      // Keep the current time values when setting a new date
      if (date) {
        selectedDate.setHours(date.getHours(), date.getMinutes());
      } else if (selectedTime) {
        const [hours, minutes] = selectedTime.split(":");
        selectedDate.setHours(parseInt(hours), parseInt(minutes));
      }
    }
    setDate(selectedDate);
  };

  return (
    <div className={cn("grid gap-2", className)}>
      <TooltipProvider>
        <Tooltip>
          <Popover>
            <TooltipTrigger asChild>
              <PopoverTrigger asChild>
                <Button
                  id="date"
                  variant={"outline"}
                  className={cn(
                    "w-full justify-start text-left font-normal",
                    !date && "text-muted-foreground"
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {date ? format(date, "PPP") : <span>Pick a date</span>}
                  {timezone && <span className="ml-auto text-xs text-muted-foreground">{timezone}</span>}
                </Button>
              </PopoverTrigger>
            </TooltipTrigger>
            <PopoverContent className="w-auto p-0">
              <Calendar
                mode="single"
                selected={date}
                onSelect={handleSelect}
                initialFocus
              />
            </PopoverContent>
          </Popover>
          <TooltipContent>
            <p>Times shown in your local timezone: {timezone}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <div className="flex items-center gap-2">
        <Clock className="h-4 w-4 text-muted-foreground" />
        <Input
          type="time"
          value={selectedTime}
          onChange={handleTimeChange}
          className="w-full"
        />
      </div>
    </div>
  );
} 