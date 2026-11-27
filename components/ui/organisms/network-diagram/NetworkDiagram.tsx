import React from "react";
import { cn } from "@/utils/utils";
import { SpeakerCard } from "@/components/ui/organisms/cards/speaker-card/SpeakerCard";
import { Avatar } from "@/components/ui/atoms/avatars/Avatar";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import Text from "@/components/ui/atoms/typography/Text";
import { NetworkDiagramProps } from "./NetworkDiagram.types";

export const NetworkDiagram: React.FC<NetworkDiagramProps> = ({
  speakerName,
  speakerImage,
  podcastName,
  podcastImage,
  metrics,
  attendees = [],
  className,
}) => {
  const renderMetric = () => {
    if (!metrics || metrics.length === 0) return null;
    
    const formatValue = (value: number, formatter?: (value: number) => string): string => {
      if (formatter) {
        return formatter(value);
      }
      return value.toLocaleString();
    };
    
    return (
      <div className="flex items-center gap-4">
        {metrics.map((metric, index) => (
          <div key={`metric-${metric.label || metric.icon || index}`} className="flex items-center space-x-1">
            <Icon variant={metric.icon as string} className="w-5 h-5 text-dld-white" />
            <Text as="span" variant="bodyS" className="text-dld-white/80">
              {formatValue(metric.value, metric.formatter)} {metric.label}
            </Text>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className={cn("relative w-full aspect-[1169/561] min-h-[310px]", className)}>
      {/* SVG Background with connections - Use the sec.svg as background */}
      <div className="absolute inset-0">
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 1169 561"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          preserveAspectRatio="xMidYMid meet"
          className="pointer-events-none"
        >
          {/* Connection Lines */}
          <path
            d="M621.898 227.556L528.398 317.197M621.898 227.556L159.398 53.3999M621.898 227.556L415.898 280.402M621.898 227.556L431.898 536.4M621.898 227.556L17.8984 280.402M621.898 227.556L288.898 388.4M621.898 227.556L502.398 20.3999M621.898 227.556L965.398 421.4M621.898 227.556L925.398 63.3999M621.898 227.556L1143.4 260.9"
            stroke="url(#paint0_linear_network)"
            strokeWidth="0.8"
          />

          {/* Gradients */}
          <defs>
            <linearGradient id="paint0_linear_network" x1="1171.9" y1="68.283" x2="-282.38" y2="550.559" gradientUnits="userSpaceOnUse">
              <stop stopColor="#947845" />
              <stop offset="0.392085" stopColor="#FFCC5F" />
              <stop offset="0.509615" stopColor="#E0C995" />
              <stop offset="0.990385" stopColor="#947845" stopOpacity="0" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      {/* Central Card - SpeakerCard Live Variant */}
      <div 
        className="absolute z-10 left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[90%] md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2 md:w-[60%] lg:left-1/2 lg:top-1/2 lg:-translate-x-1/2 lg:-translate-y-1/2 lg:w-[50%] xl:left-1/2 xl:top-1/2 xl:-translate-x-1/2 xl:-translate-y-1/2 xl:w-[37.6%] 2xl:left-[32.3%] 2xl:top-[17.3%] 2xl:translate-x-0 2xl:translate-y-0 h-[47.8%]"
      >
        <SpeakerCard
          variant="live"
          title={speakerName}
          primaryImage={speakerImage}
          secondaryTitle={podcastName}
          secondaryImage={podcastImage}
          logo={{
            src: "/dLogos_logo.svg",
            alt: "dLogos",
            width: 40,
            height: 40,
          }}
          className="bg-dld-black mx-auto"
          renderMetric={renderMetric}
        />
      </div>

      {/* Positioned Icons/Avatars around the network */}
      <NetworkNodes attendees={attendees} />
    </div>
  );
};

// Network Nodes (icons/avatars around the diagram)
interface NetworkNodesProps {
  attendees: Array<{
    id: string;
    avatarUrl: string;
  }>;
}

const NetworkNodes: React.FC<NetworkNodesProps> = ({ attendees }) => {
  // SVG viewBox: 0 0 1169 561
  // Connection endpoints converted to percentages and adjusted for icon/avatar size
  const socialIcons = [
    { 
      icon: "discord", 
      position: { 
        top: `${(53.3999 / 561) * 100}%`,    // 159.398, 53.3999 - top left
        left: `${(159.398 / 1169) * 100}%` 
      } 
    },
    { 
      icon: "tiktok", 
      position: { 
        top: `${(63.3999 / 561) * 100}%`,    // 925.398, 63.3999 - top right
        left: `${(925.398 / 1169) * 100}%` 
      } 
    },
    { 
      icon: "telegram", 
      position: { 
        top: `${(388.4 / 561) * 100}%`,      // 288.898, 388.4 - left bottom
        left: `${(288.898 / 1169) * 100}%` 
      } 
    },
    { 
      icon: "x", 
      position: { 
        top: `${(421.4 / 561) * 100}%`,      // 965.398, 421.4 - bottom right
        left: `${(965.398 / 1169) * 100}%` 
      } 
    },
    { 
      icon: "reddit", 
      position: { 
        top: `${(260.9 / 561) * 100}%`,      // 1143.4, 260.9 - far right
        left: `${(1143.4 / 1169) * 100}%` 
      } 
    },
  ];

  // Position attendees at remaining connection endpoints
  const attendeePositions = [
    { 
      top: `${(20.3999 / 561) * 100}%`,      // 502.398, 20.3999 - top center
      left: `${(502.398 / 1169) * 100}%` 
    },
    { 
      top: `${(280.402 / 561) * 100}%`,      // 17.8984, 280.402 - far left
      left: `${(17.8984 / 1169) * 100}%` 
    },
    { 
      top: `${(536.4 / 561) * 100}%`,        // 431.898, 536.4 - bottom center
      left: `${(431.898 / 1169) * 100}%` 
    },
  ];

  return (
    <>
      {/* Social Icons */}
      {socialIcons.map((social, idx) => {
        // All social icons now have components
        return (
          <div
            key={social.icon}
            className="absolute w-12 h-12 flex items-center justify-center"
            style={{
              ...social.position,
              transform: "translate(-50%, -50%)" // Center on endpoint
            }}
          >
            <Icon variant={social.icon} className="w-12 h-12" />
          </div>
        );
      })}

      {/* Attendee Avatars */}
      {attendees.slice(0, attendeePositions.length).map((attendee, idx) => (
        <div
          key={attendee.id}
          className="absolute"
          style={{
            ...attendeePositions[idx],
            transform: "translate(-50%, -50%)" // Center on endpoint
          }}
        >
          <Avatar
            src={attendee.avatarUrl}
            alt="Attendee"
            size="lg"
            variant="hexagon"
          />
        </div>
      ))}
    </>
  );
};

export default NetworkDiagram;

