import React from "react";

interface SignatureMilestoneProps {
  signatureCount: number;
  hasSigned?: boolean;
}

export const SignatureMilestone: React.FC<SignatureMilestoneProps> = ({ signatureCount, hasSigned = false }) => {
  // Calculate milestone goal based on current count
  let currentGoal = 50;
  
  if (signatureCount < 5) {
    currentGoal = 5;
  } else if (signatureCount < 10) {
    currentGoal = 10;
  } else if (signatureCount < 20) {
    currentGoal = 25;
  } else {
    // For larger numbers, calculate goal to make current count ~90% of the goal
    // Then round up to the next multiple of 10
    currentGoal = Math.ceil(signatureCount / 0.9 / 10) * 10;
  }
  
  // Calculate percentage for progress bar
  const percentage = Math.min((signatureCount / currentGoal) * 100, 100);
  
  return (
    <div className="bg-purple-50/70 dark:bg-purple-950/30 rounded-lg p-4 border border-purple-100 dark:border-purple-900/50">
      <div className="flex items-center gap-2 mb-2">
        <div className="bg-blue-100 dark:bg-blue-900/70 rounded-full p-1.5">
          <svg className="w-4 h-4 text-blue-600 dark:text-blue-400" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M3 13.5L7.5 18L21 4.5" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
        <p className="text-lg font-semibold text-purple-900 dark:text-purple-100">
          Help get this petition to {currentGoal.toLocaleString()}!
        </p>
      </div>
      
      {/* Progress Bar Container */}
      <div className="h-3 bg-purple-200 dark:bg-purple-800/40 rounded-full overflow-hidden relative">
        {/* Progress Bar Fill */}
        <div 
          className="h-full bg-gradient-to-r from-purple-500 to-indigo-600 rounded-full transition-all duration-1000 ease-out relative overflow-hidden"
          style={{ 
            width: `${percentage}%`, 
            boxShadow: "0 0 8px rgba(147, 51, 234, 0.3)"
          }}
        >
          {/* Smooth Flowing Effect */}
          <div className="absolute inset-0 overflow-hidden">
            <div 
              className="absolute inset-0 bg-gradient-to-r from-transparent via-white/15 to-transparent smooth-flow"
              style={{
                width: "200%",
                backgroundSize: "50% 100%",
                backgroundRepeat: "repeat-x"
              }}
            />
          </div>
          
          {/* Edge Highlight */}
          <div className="absolute top-0 h-[1px] w-full bg-white/30" />
        </div>
      </div>
      
      <p className="mt-3 text-sm text-purple-800 dark:text-purple-300">
        {hasSigned 
          ? "Share with three people who'd appreciate this call to dialogue. Each new voice strengthens the petition, often exponentially."
          : "Petitions with 1,000+ supporters are 5x more likely to win!"
        }
      </p>

      {/* Add keyframe animations */}
      <style jsx>{`
        .smooth-flow {
          animation: smoothFlow 2.5s linear infinite;
        }
        
        @keyframes smoothFlow {
          0% { transform: translateX(-50%); }
          100% { transform: translateX(0%); }
        }
      `}</style>
    </div>
  );
}; 