import { createContext, useContext, useEffect, useState } from "react";
import {
  BRAND_CONFIG,
  getBrandFromHostname,
  type BrandConfig,
} from "@/utils/brand";

const BrandContext = createContext<BrandConfig>(BRAND_CONFIG.dlogos);

export function BrandProvider({ children }: { children: React.ReactNode }) {
  // Start with dlogos for SSR, immediately resolve on client
  // Using lazy initializer so it runs synchronously on first client render
  const [brand] = useState<BrandConfig>(() => {
    if (typeof window !== "undefined") {
      return BRAND_CONFIG[getBrandFromHostname(window.location.hostname)];
    }
    return BRAND_CONFIG.dlogos;
  });

  return (
    <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>
  );
}

export const useBrand = () => useContext(BrandContext);
