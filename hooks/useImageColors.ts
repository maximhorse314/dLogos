import { useState, useEffect, useCallback } from "react";

interface ImageColors {
  primary: string;
  secondary: string;
  tertiary: string;
  isLoading: boolean;
  error: string | null;
}

const DEFAULT_COLORS: ImageColors = {
  primary: "#6B7280", // gray-500
  secondary: "#9CA3AF", // gray-400
  tertiary: "#D1D5DB", // gray-300
  isLoading: false,
  error: null,
};

/**
 * Extracts dominant colors from an image URL using canvas sampling
 */
export function useImageColors(imageUrl: string | null | undefined): ImageColors {
  const [colors, setColors] = useState<ImageColors>({
    ...DEFAULT_COLORS,
    isLoading: !!imageUrl,
  });

  const extractColors = useCallback(async (url: string): Promise<Omit<ImageColors, "isLoading" | "error">> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          
          if (!ctx) {
            reject(new Error("Could not get canvas context"));
            return;
          }

          // Use a smaller size for faster processing
          const sampleSize = 50;
          canvas.width = sampleSize;
          canvas.height = sampleSize;
          
          ctx.drawImage(img, 0, 0, sampleSize, sampleSize);
          const imageData = ctx.getImageData(0, 0, sampleSize, sampleSize);
          const data = imageData.data;

          // Collect colors with their frequency
          const colorMap = new Map<string, { r: number; g: number; b: number; count: number }>();
          
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const a = data[i + 3];
            
            // Skip transparent pixels
            if (a < 128) continue;
            
            // Quantize colors to reduce variations (group similar colors)
            const qr = Math.round(r / 32) * 32;
            const qg = Math.round(g / 32) * 32;
            const qb = Math.round(b / 32) * 32;
            
            const key = `${qr},${qg},${qb}`;
            const existing = colorMap.get(key);
            
            if (existing) {
              existing.count++;
              // Average the actual colors for better accuracy
              existing.r = (existing.r * (existing.count - 1) + r) / existing.count;
              existing.g = (existing.g * (existing.count - 1) + g) / existing.count;
              existing.b = (existing.b * (existing.count - 1) + b) / existing.count;
            } else {
              colorMap.set(key, { r, g, b, count: 1 });
            }
          }

          // Sort by frequency and filter out very light/dark colors for better visual results
          const sortedColors = Array.from(colorMap.values())
            .filter(c => {
              const brightness = (c.r + c.g + c.b) / 3;
              // Filter out very dark or very light colors
              return brightness > 30 && brightness < 230;
            })
            .sort((a, b) => b.count - a.count);

          // Get top 3 distinct colors
          const selectedColors: { r: number; g: number; b: number }[] = [];
          
          for (const color of sortedColors) {
            if (selectedColors.length >= 3) break;
            
            // Check if this color is distinct enough from already selected colors
            const isDistinct = selectedColors.every(selected => {
              const diff = Math.abs(color.r - selected.r) + 
                          Math.abs(color.g - selected.g) + 
                          Math.abs(color.b - selected.b);
              return diff > 60; // Minimum color difference threshold
            });
            
            if (isDistinct || selectedColors.length === 0) {
              selectedColors.push({ r: Math.round(color.r), g: Math.round(color.g), b: Math.round(color.b) });
            }
          }

          // Ensure we have at least 3 colors by creating variations
          while (selectedColors.length < 3) {
            const base = selectedColors[0] || { r: 128, g: 128, b: 128 };
            const variation = {
              r: Math.min(255, Math.max(0, base.r + (selectedColors.length * 30))),
              g: Math.min(255, Math.max(0, base.g + (selectedColors.length * 20))),
              b: Math.min(255, Math.max(0, base.b + (selectedColors.length * 25))),
            };
            selectedColors.push(variation);
          }

          const toHex = (c: { r: number; g: number; b: number }) => 
            `#${c.r.toString(16).padStart(2, "0")}${c.g.toString(16).padStart(2, "0")}${c.b.toString(16).padStart(2, "0")}`;

          resolve({
            primary: toHex(selectedColors[0]),
            secondary: toHex(selectedColors[1]),
            tertiary: toHex(selectedColors[2]),
          });
        } catch (err) {
          reject(err);
        }
      };

      img.onerror = () => {
        reject(new Error("Failed to load image"));
      };

      // Handle CORS issues by using a proxy or fallback
      img.src = url;
    });
  }, []);

  useEffect(() => {
    if (!imageUrl) {
      setColors({ ...DEFAULT_COLORS, isLoading: false });
      return;
    }

    let cancelled = false;

    setColors(prev => ({ ...prev, isLoading: true, error: null }));

    extractColors(imageUrl)
      .then(extractedColors => {
        if (!cancelled) {
          setColors({
            ...extractedColors,
            isLoading: false,
            error: null,
          });
        }
      })
      .catch(err => {
        if (!cancelled) {
          // On error, fall back to default colors
          setColors({
            ...DEFAULT_COLORS,
            isLoading: false,
            error: err.message,
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [imageUrl, extractColors]);

  return colors;
}

/**
 * Generates CSS gradient styles from extracted colors
 */
export function getGradientStyles(colors: ImageColors) {
  const { primary, secondary, tertiary } = colors;
  
  return {
    // For glow effects
    glowGradient: `linear-gradient(to right, ${primary}, ${secondary}, ${tertiary})`,
    glowGradientReverse: `linear-gradient(to right, ${tertiary}, ${secondary}, ${primary})`,
    // For backgrounds
    bgGradient: `linear-gradient(to bottom right, ${primary}, ${tertiary})`,
    // Individual colors for Tailwind classes
    colors: { primary, secondary, tertiary },
  };
}


