import React, { memo } from "react";
import { motion } from "framer-motion";
import { PodcasterCard } from "@/components/ui/organisms/cards/podcaster-card/PodcasterCard";
import type { PodcasterData } from "@/types/podcaster";
import { AnimationConfig, defaultAnimationConfig } from "@/components/ui/organisms/animated-card-groups/constants/animations";
import { mapPodcasterDataToCardProps } from "@/utils/cardMappers";

interface AnimatedPodcasterLoopProps {
  podcasters: PodcasterData[];
  mainContainerClass?: string;
  animationContainerClass?: string;
  cardContainerClass?: string;
  animationConfig?: AnimationConfig;
}

const AnimatedPodcasterLoop = memo(({ 
  podcasters, 
  mainContainerClass = "overflow-hidden relative py-4",
  animationContainerClass = "flex animate-scroll",
  cardContainerClass = "flex-shrink-0 px-2",
  animationConfig = defaultAnimationConfig
}: AnimatedPodcasterLoopProps) => {
  const { loop, entry, hover } = animationConfig;

  // Responsive width for items - ensures seamless looping with any number of items
  const getItemWidth = () => {
    // Use responsive width to ensure items fill viewport and loop seamlessly
    return "w-80 sm:w-72 lg:w-64 xl:w-56"; // Larger on mobile, smaller on desktop for better coverage
  };

  return (
    <div className={mainContainerClass}>
      <div 
        className={animationContainerClass}
        style={{
          animationDuration: `${loop.duration}s`,
          animationTimingFunction: loop.ease
        }}
      >
        {/* First set of cards */}
        {podcasters.map((podcaster, index) => (
          <motion.div
            key={`first-${index}`}
            className={`${cardContainerClass} ${getItemWidth()}`}
            // No entry animation - items appear immediately
            whileHover={{
              scale: hover.scale,
              y: hover.y,
              transition: hover.transition
            }}
          >
            <motion.div
              className="relative"
              whileHover={{
                rotateY: hover.rotateY,
                transition: hover.transition
              }}
            >
              <div className="grayscale hover:grayscale-0 transition-all duration-300">
                <PodcasterCard
                  {...mapPodcasterDataToCardProps(podcaster)}
                  className="w-full"
                />
              </div>
            </motion.div>
          </motion.div>
        ))}
        
        {/* Duplicate set for seamless loop - positioned to start exactly where first set ends */}
        <div className="hidden sm:contents">
          {podcasters.map((podcaster, index) => (
            <motion.div
              key={`second-${index}`}
              className={`${cardContainerClass} ${getItemWidth()}`}
              // No entry animation - items appear immediately
              whileHover={{
                scale: hover.scale,
                y: hover.y,
                transition: hover.transition
              }}
            >
              <motion.div
                className="relative"
                whileHover={{
                  rotateY: hover.rotateY,
                  transition: hover.transition
                }}
              >
                <div className="grayscale hover:grayscale-0 transition-all duration-300">
                  <PodcasterCard
                    {...mapPodcasterDataToCardProps(podcaster)}
                    className="w-full"
                  />
                </div>
              </motion.div>
            </motion.div>
          ))}
        </div>
        
        {/* Third set to ensure seamless looping */}
        <div className="hidden sm:contents">
          {podcasters.map((podcaster, index) => (
            <motion.div
              key={`third-${index}`}
              className={`${cardContainerClass} ${getItemWidth()}`}
              // No entry animation - items appear immediately
              whileHover={{
                scale: hover.scale,
                y: hover.y,
                transition: hover.transition
              }}
            >
              <motion.div
                className="relative"
                whileHover={{
                  rotateY: hover.rotateY,
                  transition: hover.transition
                }}
              >
                <div className="grayscale hover:grayscale-0 transition-all duration-300">
                  <PodcasterCard
                    {...mapPodcasterDataToCardProps(podcaster)}
                    className="w-full"
                  />
                </div>
              </motion.div>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
});

AnimatedPodcasterLoop.displayName = "AnimatedPodcasterLoop";

export default AnimatedPodcasterLoop;
