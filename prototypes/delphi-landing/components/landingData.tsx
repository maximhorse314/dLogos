import { createContext, useContext, type ReactNode } from "react";
import { FALLBACK_DELPHI_LANDING_DATA, type DelphiLandingData } from "./landingDataFallback";

// The shape and the authored fallback live in a pure module so server code can
// import them; re-exported here for every existing caller.
export { FALLBACK_DELPHI_LANDING_DATA, type DelphiLandingData } from "./landingDataFallback";

const LandingDataContext = createContext<DelphiLandingData>(FALLBACK_DELPHI_LANDING_DATA);

export function LandingDataProvider({
  data,
  children,
}: {
  data?: DelphiLandingData;
  children: ReactNode;
}) {
  return (
    <LandingDataContext.Provider value={data ?? FALLBACK_DELPHI_LANDING_DATA}>
      {children}
    </LandingDataContext.Provider>
  );
}

export function useLandingData(): DelphiLandingData {
  return useContext(LandingDataContext);
}
