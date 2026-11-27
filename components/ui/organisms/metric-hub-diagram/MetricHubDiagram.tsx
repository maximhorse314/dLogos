import React from "react";
import { cn } from "@/utils/utils";
import { Tag } from "@/components/ui/atoms/tag/Tag";
import Text from "@/components/ui/atoms/typography/Text";
import { MetricHubDiagramProps, MetricNode } from "./MetricHubDiagram.types";

export const MetricHubDiagram: React.FC<MetricHubDiagramProps> = ({
  topic,
  metrics,
  className,
}) => {
  // SVG viewBox: 0 0 509 389
  // Central pill position: x="88.719" y="119.616" width="151" height="57"
  // Center of pill: ~164.219, 148.116

  // Line endpoints extracted from SVG path coordinates
  // Path: m163.219 153.286 (start) then relative moves to endpoints
  // Based on SVG path analysis and text positions
  const lineEndpoints = {
    "top-right": { x: 402.719, y: 60.167 }, // "348 COMMENTS" - top-right area
    "right": { x: 288.719, y: 343.595 }, // "35 NOMINEES" - right side
    "bottom-right": { x: 209.719, y: 34.616 }, // "18 QUESTIONS" - top area
    "bottom-left": { x: 40.719, y: 250.257 }, // "1,240 VOTES" - bottom-left
  };

  // Convert SVG coordinates to percentages for positioning
  // Add 18px gap between line endpoint and text label
  const getPositionStyles = (position: "top-right" | "right" | "bottom-right" | "bottom-left") => {
    const endpoint = lineEndpoints[position];
    // Center of pill: ~164.219, 148.116
    const centerX = 164.219;
    const centerY = 148.116;
    
    // Calculate direction vector from center to endpoint
    const dx = endpoint.x - centerX;
    const dy = endpoint.y - centerY;
    const distance = Math.sqrt(dx * dx + dy * dy);
    
    // Normalize direction vector
    const normalizedDx = dx / distance;
    const normalizedDy = dy / distance;
    
    // Offset by 18px (convert to percentage of viewBox)
    const offsetX = (18 / 509) * 100; // 18px as percentage of width
    const offsetY = (18 / 389) * 100; // 18px as percentage of height
    
    // Calculate new position with offset
    const offsetEndpointX = endpoint.x + (normalizedDx * 18);
    const offsetEndpointY = endpoint.y + (normalizedDy * 18);
    
    return {
      left: `${(offsetEndpointX / 509) * 100}%`,
      top: `${(offsetEndpointY / 389) * 100}%`,
    };
  };

  // Format value with commas
  const formatValue = (value: number | string): string => {
    if (typeof value === "number") {
      return value.toLocaleString();
    }
    return value;
  };

  return (
    <div className={cn("relative w-full aspect-[509/389] min-h-[300px]", className)}>
      {/* SVG Background with connection lines */}
      <div className="absolute inset-0">
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 509 389"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          preserveAspectRatio="xMidYMid meet"
          className="pointer-events-none"
        >
          {/* Connection Lines - from center to each metric position */}
          {metrics.map((metric, index) => {
            const endpoint = lineEndpoints[metric.position];
            // Center of pill: ~164.219, 148.116
            const centerX = 164.219;
            const centerY = 148.116;
            
            return (
              <path
                key={`line-${index}`}
                d={`M ${centerX} ${centerY} L ${endpoint.x} ${endpoint.y}`}
                stroke="url(#metricGradient)"
                strokeWidth="0.8"
              />
            );
          })}

          {/* Gradient Definition */}
          <defs>
            <linearGradient
              id="metricGradient"
              x1="659.886"
              x2="-320.859"
              y1="124.741"
              y2="477.613"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#947845" />
              <stop offset="0.392" stopColor="#ffcc5f" />
              <stop offset="0.51" stopColor="#e0c995" />
              <stop offset="0.99" stopColor="#947845" stopOpacity="0" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      {/* Central Tag - positioned at center of pill */}
      <div
        className="absolute z-10"
        style={{
          left: `${(164.219 / 509) * 100}%`,
          top: `${(148.116 / 389) * 100}%`,
          transform: "translate(-50%, -50%)",
        }}
      >
        <Tag
          label={topic}
          variant="default"
          size="lg"
          textVariant="h5"
          className="dark:bg-dld-black"
          textClassName="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent"
        />
      </div>

      {/* Metric Labels - positioned at line endpoints */}
      {metrics.map((metric, index) => {
        const positionStyles = getPositionStyles(metric.position);
        
        return (
          <div
            key={`metric-${index}`}
            className="absolute z-10"
            style={{
              ...positionStyles,
              transform: "translate(-50%, -50%)",
            }}
          >
            <Text
              variant="caption"
              className="text-dld-white uppercase whitespace-nowrap"
            >
              {formatValue(metric.value)} {metric.label}
            </Text>
          </div>
        );
      })}
    </div>
  );
};

export default MetricHubDiagram;

