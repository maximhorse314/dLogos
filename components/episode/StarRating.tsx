import React from "react";
import { Star } from "lucide-react";

/**
 * Display-only star row with half-star support (value on the 0.5 grid).
 * Interactive rating lives in RateThisEpisode; every read-only surface
 * (reviews list, profile shelf, hero) should render through this.
 */
export function StarRating({
  value,
  starClassName = "w-3.5 h-3.5",
  className = "",
}: {
  value: number;
  starClassName?: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex text-dld-goldInk ${className}`}
      role="img"
      aria-label={`${value} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const fill = value >= star ? "full" : value >= star - 0.5 ? "half" : "none";
        return (
          <span key={star} className="relative inline-block" data-star-fill={fill}>
            <Star
              className={`${starClassName} ${
                fill === "none" ? "text-gray-300 dark:text-gray-600" : "text-dld-goldInk/40"
              }`}
              strokeWidth={1.5}
            />
            {fill !== "none" && (
              <span
                className={`absolute inset-0 overflow-hidden ${fill === "half" ? "w-1/2" : ""}`}
              >
                <Star className={`${starClassName} fill-current`} strokeWidth={1.5} />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}
