import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

interface NorthStarMetricProps {
  current: number;
  target: number;
}

export function NorthStarMetric({ current, target }: NorthStarMetricProps) {
  // Calculate raw percentage
  const rawPercentage = (current / target) * 100;
  
  // For display: use 2 decimal places for values below 1%, 1 decimal place for values below 10%, otherwise round
  let displayPercentage: string;
  if (rawPercentage < 1) {
    displayPercentage = rawPercentage.toFixed(2);
  } else if (rawPercentage < 10) {
    displayPercentage = rawPercentage.toFixed(1);
  } else {
    displayPercentage = Math.round(rawPercentage).toString();
  }
  
  // For progress bar: use the raw percentage capped at 100%
  const progressValue = Math.min(rawPercentage, 100);
  
  return (
    <Card className="w-full">
      <CardHeader className="pb-2">
        <CardTitle className="text-2xl font-bold text-center">North Star Metric</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col items-center justify-center space-y-4">
          <div className="text-4xl md:text-5xl font-extrabold tracking-tight">
            <span className="text-primary">{current.toLocaleString()}</span>
            <span className="text-muted-foreground"> / {target.toLocaleString()}</span>
          </div>
          <div className="text-xl text-center text-muted-foreground font-medium">
            Signatures
          </div>
          <div className="w-full flex items-center gap-2">
            <Progress value={progressValue} className="h-3" />
            <span className="text-sm font-semibold w-16">{displayPercentage}%</span>
          </div>
        </div>
      </CardContent>
    </Card>
  );
} 