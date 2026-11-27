import React from "react";
import { cn } from "@/utils/utils";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import Text from "@/components/ui/atoms/typography/Text";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import { EngagementDiagramProps } from "./EngagementDiagram.types";

export const EngagementDiagram: React.FC<EngagementDiagramProps> = ({
  title,
  description,
  speakerName,
  speakerImage,
  metrics,
  attendees,
  className,
}) => {
  const formatValue = (value: number): string => {
    return value.toLocaleString();
  };

  // Find metrics by position
  const topMetric = metrics.find((m) => m.position === "top");
  const bottomLeftMetric = metrics.find((m) => m.position === "bottom-left");
  const bottomRightMetric = metrics.find((m) => m.position === "bottom-right");

  return (
    <div className={cn("flex flex-col gap-6 bg-dld-darkGrey rounded-3xl p-12 items-center", className)}>
      {/* Header */}
      <div className="text-center">
        <Text variant="h5" className="text-dld-white">
          {title}
        </Text>
        <Text variant="bodyM" className="text-dld-white/80 mt-4">
          {description}
        </Text>
      </div>

      {/* Diagram Container */}
      <div className="relative w-full mx-auto" style={{ aspectRatio: "414/313" }}>
        {/* Center Avatar - Using Avatar component positioned absolutely */}
        {/* Circle center is at (213, 181) in viewBox (414x313), radius is 55.5 */}
        {/* Avatar size: 103px diameter (reduced by 8px from 111px) = 24.88% of SVG width for responsive scaling */}
        <div 
          className="absolute z-10"
          style={{
            left: "51.45%", // 51.69% - 1px left (1px / 414px * 100 = 0.24%)
            top: "58.52%",  // 58.36% + 0.5px down (0.5px / 313px * 100 = 0.16%)
            transform: "translate(-50%, -50%)", // Centers the avatar on the circle center
            width: "24.88%", // 103 / 414 * 100 - scales with container width, fits nicely in circle
            aspectRatio: "1 / 1" // Maintains circular shape
          }}
        >
          <Avatar
            src={speakerImage.src}
            alt={speakerName || "Speaker"}
            variant="circle"
            className="w-full h-full ring-0"
            size="xl"
          />
        </div>

        <svg
          width="100%"
          height="100%"
          viewBox="0 0 414 313"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            {/* Connection Lines Gradient */}
            <linearGradient
              id="connectionGradient"
              x1={764.499}
              x2={-663.942}
              y1={25.222}
              y2={540.357}
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#947845" />
              <stop offset={0.392} stopColor="#FFCC5F" />
              <stop offset={0.51} stopColor="#E0C995" />
              <stop offset={0.99} stopColor="#947845" stopOpacity={0} />
            </linearGradient>

            {/* Comment Icon Gradient */}
            <linearGradient
              id="commentGradient"
              x1={15.5}
              x2={40}
              y1={271}
              y2={271}
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#947845" />
              <stop offset={0.5} stopColor="#FFCC5F" />
              <stop offset={0.75} stopColor="#E0C995" />
              <stop offset={1} stopColor="#fff" />
            </linearGradient>

            {/* Heart Icon Gradient */}
            <linearGradient
              id="heartGradient"
              x1={362.5}
              x2={399}
              y1={271}
              y2={271}
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#947845" />
              <stop offset={0.5} stopColor="#FFCC5F" />
              <stop offset={0.75} stopColor="#E0C995" />
              <stop offset={1} stopColor="#fff" />
            </linearGradient>

            {/* Share Icon Gradient */}
            <linearGradient
              id="shareGradient"
              x1={199}
              x2={230.5}
              y1={16}
              y2={16}
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#947845" />
              <stop offset={0.5} stopColor="#FFCC5F" />
              <stop offset={0.75} stopColor="#E0C995" />
              <stop offset={1} stopColor="#fff" />
            </linearGradient>


            {/* Center Circle Gradient */}
            <linearGradient
              id="centerCircleGradient"
              x1={213}
              x2={213}
              y1={110.731}
              y2={240.738}
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#fff" stopOpacity={0} />
              <stop offset={0.269} stopColor="#FFCC5F" />
              <stop offset={0.404} stopColor="#fff" stopOpacity={0.7} />
              <stop offset={0.587} stopColor="#E0C995" stopOpacity={0.4} />
              <stop offset={0.726} stopColor="#fff" stopOpacity={0.3} />
              <stop offset={1} stopColor="#FFCC5F" stopOpacity={0.7} />
            </linearGradient>

            {/* Hexagon Border Gradient */}
            <linearGradient
              id="hexagonBorderGradient"
              x1="0%"
              y1="0%"
              x2="100%"
              y2="100%"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#947845" />
              <stop offset="39.2%" stopColor="#FFCC5F" />
              <stop offset="50.96%" stopColor="#E0C995" />
              <stop offset="99.04%" stopColor="#947845" />
            </linearGradient>

            {/* Hexagon ClipPaths - Regular hexagons using objectBoundingBox for proper scaling */}
            {/* Large hexagon: 46x46 image, regular hexagon with side=0.5 (in 0-1 coordinates) */}
            {/* For regular hexagon point-up: width=1.0 (a=0.5), all 6 sides equal */}
            {/* Vertices from center (0.5, 0.5) at 60° intervals, distance=0.5 from center */}
            <clipPath id="hexagonLargeClip" clipPathUnits="objectBoundingBox">
              {/* Regular hexagon point-up: all 6 sides equal (side=0.5 in 0-1 coords) */}
              <path d="M0.5,0.0 L0.933,0.25 L0.933,0.75 L0.5,1.0 L0.067,0.75 L0.067,0.25 Z" />
            </clipPath>
            {/* Small hexagon: 31x31 image, regular hexagon with side=0.5 (in 0-1 coordinates) */}
            {/* For regular hexagon point-up: width=1.0 (a=0.5), all 6 sides equal */}
            <clipPath id="hexagonSmallClip" clipPathUnits="objectBoundingBox">
              {/* Regular hexagon point-up: all 6 sides equal (side=0.5 in 0-1 coords) */}
              <path d="M0.5,0.0 L0.933,0.25 L0.933,0.75 L0.5,1.0 L0.067,0.75 L0.067,0.25 Z" />
            </clipPath>
            
            {/* Hexagon border paths for gold gradient stroke - regular hexagons with equal sides */}
            {/* Large hexagon border: 50x50 regular hexagon, side=25, centered on image at (30, 25) */}
            {/* Image is 46x46 at (7, 2), so center is at (7+23, 2+23) = (30, 25) */}
            <path id="hexagonLargeBorder" d="M30,0 L51.65,12.5 L51.65,37.5 L30,50 L8.35,37.5 L8.35,12.5 Z" />
            {/* Small hexagon border: 35x35 regular hexagon, side=17.5, centered on image at (20, 17) */}
            {/* Image is 31x31 at (4.5, 1.5), so center is at (4.5+15.5, 1.5+15.5) = (20, 17) */}
            <path id="hexagonSmallBorder" d="M20,-0.5 L35.16,8.25 L35.16,25.75 L20,34.5 L4.84,25.75 L4.84,8.25 Z" />
            
          </defs>

          {/* Connection Lines */}
          <path
            stroke="url(#connectionGradient)"
            strokeWidth={0.8}
            d="m44.5 263.307 119.5-63.91M214.5 61v61.612m160 140.695L262 199.397"
          />

          {/* Bottom-left Metric Circle */}
          {bottomLeftMetric && (
            <g>
              <rect width={60} height={60} y={253} fill="#3C3C3C" rx={30} />
              <foreignObject x={0} y={253} width={60} height={60} overflow="visible">
                <div
                  style={{
                    width: "60px",
                    height: "60px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "2px",
                    boxSizing: "border-box",
                    margin: 0,
                    padding: 0,
                  }}
                >
                  <Icon
                    variant={bottomLeftMetric.icon}
                    style={{
                      width: "20px",
                      height: "20px",
                      stroke: "url(#commentGradient)",
                    }}
                  />
                  <Text variant="bodyS" className="text-white font-semibold text-xs">
                    {formatValue(bottomLeftMetric.value)}
                  </Text>
                </div>
              </foreignObject>
            </g>
          )}

          {/* Bottom-right Metric Circle */}
          {bottomRightMetric && (
            <g>
              <rect width={60} height={60} x={354} y={253} fill="#3C3C3C" rx={30} />
              <foreignObject x={354} y={253} width={60} height={60} overflow="visible">
                <div
                  style={{
                    width: "60px",
                    height: "60px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "2px",
                    boxSizing: "border-box",
                    margin: 0,
                    padding: 0,
                  }}
                >
                  <Icon
                    variant={bottomRightMetric.icon}
                    style={{
                      width: "20px",
                      height: "20px",
                      stroke: "url(#heartGradient)",
                    }}
                  />
                  <Text variant="bodyS" className="text-white font-semibold text-xs">
                    {formatValue(bottomRightMetric.value)}
                  </Text>
                </div>
              </foreignObject>
            </g>
          )}

          {/* Top Metric Circle */}
          {topMetric && (
            <g>
              <rect width={60} height={60} x={185} fill="#3C3C3C" rx={30} />
              <foreignObject x={185} y={0} width={60} height={60} overflow="visible">
                <div
                  style={{
                    width: "60px",
                    height: "60px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "2px",
                    boxSizing: "border-box",
                    margin: 0,
                    padding: 0,
                  }}
                >
                  <Icon
                    variant={topMetric.icon}
                    style={{
                      width: "20px",
                      height: "20px",
                      stroke: "url(#shareGradient)",
                    }}
                  />
                  <Text variant="bodyS" className="text-white font-semibold text-xs">
                    {formatValue(topMetric.value)}
                  </Text>
                </div>
              </foreignObject>
            </g>
          )}

          {/* Hexagonal Avatars - Using native SVG image elements for Safari compatibility */}
          {/* Hexagon 1 - Right of center (larger hexagon) */}
          {attendees[0] && (
            <g transform="translate(270, 150)">
              {/* Gold border hexagon */}
              <use href="#hexagonLargeBorder" stroke="url(#hexagonBorderGradient)" strokeWidth="2" fill="none" />
              {/* Avatar image with hexagon clip - 46x46 to match Avatar component size */}
              <image
                href={attendees[0].avatarUrl}
                x={7}
                y={2}
                width={46}
                height={46}
                clipPath="url(#hexagonLargeClip)"
                preserveAspectRatio="xMidYMid slice"
              />
            </g>
          )}

          {/* Hexagon 2 - Left of center (larger hexagon) */}
          {attendees[1] && (
            <g transform="translate(92, 150)">
              {/* Gold border hexagon */}
              <use href="#hexagonLargeBorder" stroke="url(#hexagonBorderGradient)" strokeWidth="2" fill="none" />
              {/* Avatar image with hexagon clip - 46x46 to match Avatar component size */}
              <image
                href={attendees[1].avatarUrl}
                x={7}
                y={2}
                width={46}
                height={46}
                clipPath="url(#hexagonLargeClip)"
                preserveAspectRatio="xMidYMid slice"
              />
            </g>
          )}

          {/* Hexagon 3 - Far right (smaller hexagon) */}
          {attendees[2] && (
            <g transform="translate(330, 160)">
              {/* Gold border hexagon */}
              <use href="#hexagonSmallBorder" stroke="url(#hexagonBorderGradient)" strokeWidth="2" fill="none" />
              {/* Avatar image with hexagon clip - 31x31 to match Avatar component size */}
              <image
                href={attendees[2].avatarUrl}
                x={4.5}
                y={1.5}
                width={31}
                height={31}
                clipPath="url(#hexagonSmallClip)"
                preserveAspectRatio="xMidYMid slice"
              />
            </g>
          )}

          {/* Hexagon 4 - Far left (smaller hexagon) */}
          {attendees[3] && (
            <g transform="translate(56, 160)">
              {/* Gold border hexagon */}
              <use href="#hexagonSmallBorder" stroke="url(#hexagonBorderGradient)" strokeWidth="2" fill="none" />
              {/* Avatar image with hexagon clip - 31x31 to match Avatar component size */}
              <image
                href={attendees[3].avatarUrl}
                x={4.5}
                y={1.5}
                width={31}
                height={31}
                clipPath="url(#hexagonSmallClip)"
                preserveAspectRatio="xMidYMid slice"
              />
            </g>
          )}

          {/* Center Circle Border */}
          <path
            stroke="url(#centerCircleGradient)"
            d="M213 125.5c30.652 0 55.5 24.848 55.5 55.5s-24.848 55.5-55.5 55.5-55.5-24.848-55.5-55.5 24.848-55.5 55.5-55.5Z"
          />
        </svg>
      </div>
    </div>
  );
};

export default EngagementDiagram;
