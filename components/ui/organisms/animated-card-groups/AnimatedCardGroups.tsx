import React, { memo } from "react";
import { motion } from "framer-motion";
import { SpeakerCard } from "@/components/ui/organisms/cards/speaker-card/SpeakerCard";
import { BaseSpeakerCardProps } from "@/components/ui/organisms/cards/speaker-card/SpeakerCard.types";
import { AnimationConfig, defaultAnimationConfig } from "./constants/animations";

interface AnimatedSpeakerLoopProps {
  speakers: BaseSpeakerCardProps[];
  mainContainerClass?: string;
  animationContainerClass?: string;
  cardContainerClass?: string;
  animationConfig?: AnimationConfig;
}

const AnimatedSpeakerLoop = memo(({ 
  speakers, 
  mainContainerClass = "overflow-hidden relative py-4",
  animationContainerClass = "flex animate-scroll",
  cardContainerClass = "flex-shrink-0 w-full sm:w-1/2 md:w-1/3 lg:w-1/4 xl:w-1/5 px-2",
  animationConfig = defaultAnimationConfig
}: AnimatedSpeakerLoopProps) => {
  const { loop, entry, hover } = animationConfig;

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
        {speakers.map((speaker, index) => (
          <motion.div
            key={`first-${index}`}
            className={cardContainerClass}
            initial={entry.initial}
            animate={entry.animate}
            transition={{ 
              delay: index * entry.transition.delay,
              duration: entry.transition.duration,
              ease: entry.transition.ease as any
            }}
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
              <SpeakerCard
                {...speaker}
                variant="simple"
                className="w-full"
              />
            </motion.div>
          </motion.div>
        ))}
        
        {/* Duplicate set for seamless loop */}
        {speakers.map((speaker, index) => (
          <motion.div
            key={`second-${index}`}
            className={cardContainerClass}
            initial={entry.initial}
            animate={entry.animate}
            transition={{ 
              delay: (index + speakers.length) * entry.transition.delay,
              duration: entry.transition.duration,
              ease: entry.transition.ease as any
            }}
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
              <SpeakerCard
                {...speaker}
                variant="simple"
                className="w-full"
              />
            </motion.div>
          </motion.div>
        ))}
      </div>
    </div>
  );
});

AnimatedSpeakerLoop.displayName = "AnimatedSpeakerLoop";

export default AnimatedSpeakerLoop;
