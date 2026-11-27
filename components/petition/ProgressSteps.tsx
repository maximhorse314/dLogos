import { ReactNode } from "react";

interface ProgressStepsProps {
  currentStep: 1 | 2 | 3;
  showTitle?: boolean;
  reducedPadding?: boolean;
  // Share functionality props
  onShareClick?: () => void;
  petitionTitle?: string;
  petitionSlug?: string;
}

export function ProgressSteps({ 
  currentStep, 
  showTitle = true,
  reducedPadding = false,
  onShareClick,
  petitionTitle,
  petitionSlug,
}: ProgressStepsProps) {
 

  // Original progress steps
  return (
    <div className={`pt-6 px-4 lg:px-6 ${reducedPadding ? "mb-0" : "mb-6"}`}>
      {showTitle && (
        <h2 className="text-lg font-medium text-muted-foreground text-center mb-4">Complete your support</h2>
      )}
      <div className="flex items-center justify-center gap-1 md:gap-4">
        {/* Step 1 */}
        <div className="flex items-center gap-2">
          <div className={`w-[1.4rem] h-[1.4rem] rounded-full flex items-center justify-center shadow-sm ${
            currentStep > 1 
              ? "bg-purple-600 text-white opacity-50" 
              : "border-2 border-purple-600 text-purple-600"
          }`}>
            {currentStep > 1 ? (
              <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            ) : (
              <span className="text-xs">1</span>
            )}
          </div>
          <span className={`text-sm hidden lg:inline text-purple-600 ${currentStep === 1 ? "" : "opacity-80"}`}>Sign</span>
        </div>
        
        {/* Line between steps 1 and 2 */}
        <hr className={`w-12 md:w-24 border-t-2 ${currentStep >= 2 ? "border-purple-600" : "border-gray-300"}`} />
        
        {/* Step 2 - Comment */}
        <div className="flex items-center gap-2 transition-all duration-200 group relative">
          <div className={`w-[1.4rem] h-[1.4rem] rounded-full flex items-center justify-center ${
            currentStep > 2 
              ? "bg-purple-600 text-white opacity-50"
              : currentStep === 2
                ? "border-2 border-purple-600 text-purple-600" 
                : "border-2 border-gray-300 text-gray-400"
          }`}>
            {currentStep > 2 ? (
              <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            ) : (
              <span className="text-xs">2</span>
            )}
          </div>
          <span className={`text-sm hidden lg:inline ${
            currentStep === 2 
              ? "font-bold text-purple-600" 
              : currentStep > 2 
                ? "text-purple-600 opacity-80" 
                : "text-gray-400"
          }`}>Comment</span>
        </div>
        
        {/* Line between steps 2 and 3 */}
        <hr className={`w-12 md:w-24 border-t-2 ${currentStep >= 3 ? "border-purple-600" : "border-gray-300"}`} />
        
        {/* Step 3 - Share */}
        <div 
          className={`flex items-center gap-2 transition-all duration-200 ${
            onShareClick ? "cursor-pointer hover:scale-105 active:scale-95" : ""
          }`}
          onClick={onShareClick}
        >
          <div className={`w-[1.4rem] h-[1.4rem] rounded-full ${
            currentStep === 3 
              ? "border-2 border-purple-600 text-purple-600" 
              : "border-2 border-gray-300 text-gray-400"
          } flex items-center justify-center`}>
            <span className="text-xs">3</span>
          </div>
          <span className={`text-sm hidden lg:inline ${
            currentStep === 3 ? "font-bold text-purple-600" : "text-gray-400"
          } ${onShareClick ? "cursor-pointer" : ""}`}>
            Share
          </span>
        </div>
      </div>
    </div>
  );
} 