import { useCallback, useState } from "react";

/**
 * Generic hook for "Surprise Me" functionality
 * Randomly selects an item from the provided list
 * Includes animation delay for a shuffle effect
 * 
 * @template T - The type of items in the array
 * @param items - Array of items to choose from
 * @param onSelect - Callback function when an item is selected
 * @param animationDuration - Duration of the shuffle animation in milliseconds (default: 600)
 * @returns Object with handleSurpriseMe function, isDisabled boolean, and isAnimating state
 * 
 * @example
 * const { handleSurpriseMe, isDisabled, isAnimating } = useSurprise(speakers, onSpeakerSelect);
 * 
 * <Button onClick={handleSurpriseMe} disabled={isDisabled || isAnimating}>
 *   {isAnimating ? "SHUFFLING..." : "SURPRISE ME"}
 * </Button>
 */
export const useSurprise = <T,>(
  items: T[],
  onSelect: (item: T) => void,
  animationDuration: number = 600
) => {
  const [isAnimating, setIsAnimating] = useState(false);

  const handleSurpriseMe = useCallback(() => {
    if (items.length === 0 || isAnimating) return;

    setIsAnimating(true);

    // Shuffle through random items quickly before selecting
    const shuffleCount = 8; // Number of items to shuffle through
    const shuffleInterval = animationDuration / shuffleCount;
    let currentIndex = 0;

    const shuffleIntervalId = setInterval(() => {
      if (currentIndex < shuffleCount - 1) {
        // Just increment for shuffle effect
        currentIndex++;
      } else {
        clearInterval(shuffleIntervalId);
        
        // Select the final random item
        const randomItem = items[Math.floor(Math.random() * items.length)];
        
        // Small delay before final selection for smoother transition
        setTimeout(() => {
          onSelect(randomItem);
          setIsAnimating(false);
        }, 50);
      }
    }, shuffleInterval);
  }, [items, onSelect, animationDuration, isAnimating]);

  const isDisabled = items.length === 0;

  return {
    handleSurpriseMe,
    isDisabled,
    isAnimating,
  };
};

