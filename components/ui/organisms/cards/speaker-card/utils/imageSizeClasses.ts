/**
 * Size classes for card images
 * Maps size tokens to Tailwind CSS classes
 */
export const imageSizeClasses: Record<"xs" | "sm" | "md" | "lg" | "xl" | "2xl" | "3xl", string> = {
  xs: "size-12",      // 48px
  sm: "size-16",      // 64px
  md: "size-20",      // 80px
  lg: "size-24",      // 96px
  xl: "size-28",      // 112px
  "2xl": "size-36",   // 144px
  "3xl": "size-40",   // 160px
};

/**
 * Default numeric sizes for Next.js Image component
 * Used for width/height props
 */
export const imageSizeValues: Record<"xs" | "sm" | "md" | "lg" | "xl" | "2xl" | "3xl", { width: number; height: number }> = {
  xs: { width: 48, height: 48 },
  sm: { width: 64, height: 64 },
  md: { width: 80, height: 80 },
  lg: { width: 96, height: 96 },
  xl: { width: 112, height: 112 },
  "2xl": { width: 144, height: 144 },
  "3xl": { width: 160, height: 160 },
};

/**
 * Check if a size is a predefined token
 */
export const isSizeToken = (size?: string): size is "xs" | "sm" | "md" | "lg" | "xl" | "2xl" | "3xl" => {
  return size !== undefined && size in imageSizeClasses;
};

/**
 * Get size class - supports both tokens and custom arbitrary values
 */
export const getSizeClass = (size?: string, defaultSize: "xs" | "sm" | "md" | "lg" | "xl" | "2xl" | "3xl" | string = "md"): string => {
  if (!size) {
    // If defaultSize is a token, use the mapping, otherwise use as-is
    if (isSizeToken(defaultSize)) {
      return imageSizeClasses[defaultSize];
    }
    return defaultSize;
  }
  if (isSizeToken(size)) {
    return imageSizeClasses[size];
  }
  // Custom size - use as-is (should be Tailwind arbitrary value like "size-[102px]")
  return size;
};

/**
 * Get numeric size values - extracts from custom sizes or uses token mapping
 */
export const getSizeValues = (size?: string, defaultSize: "xs" | "sm" | "md" | "lg" | "xl" | "2xl" | "3xl" | string = "md"): { width: number; height: number } => {
  if (!size) {
    // If defaultSize is a token, use the mapping, otherwise try to parse it
    if (isSizeToken(defaultSize)) {
      return imageSizeValues[defaultSize];
    }
    // Try to extract from defaultSize if it's a custom value
    const match = defaultSize.match(/\[(\d+)px\]/);
    if (match) {
      const value = parseInt(match[1], 10);
      return { width: value, height: value };
    }
    // Fallback to md if can't parse
    return imageSizeValues.md;
  }
  if (isSizeToken(size)) {
    return imageSizeValues[size];
  }
  // Extract numeric value from custom size string (e.g., "size-[102px]" -> 102)
  const match = size.match(/\[(\d+)px\]/);
  if (match) {
    const value = parseInt(match[1], 10);
    return { width: value, height: value };
  }
  // Fallback: try to parse defaultSize
  if (isSizeToken(defaultSize)) {
    return imageSizeValues[defaultSize];
  }
  const defaultMatch = defaultSize.match(/\[(\d+)px\]/);
  if (defaultMatch) {
    const value = parseInt(defaultMatch[1], 10);
    return { width: value, height: value };
  }
  // Final fallback
  return imageSizeValues.md;
};

