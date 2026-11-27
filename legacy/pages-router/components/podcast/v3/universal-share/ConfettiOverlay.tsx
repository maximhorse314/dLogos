import React from "react";

export function ConfettiOverlay({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative overflow-hidden">
      <div
        className="confetti-layer absolute inset-x-0 top-0 pointer-events-none"
        style={{ height: 120 }}
      />
      <style jsx>{`
        .confetti-layer {
          background-image: radial-gradient(circle 2px, #d4a843 100%, transparent 100%),
            radial-gradient(circle 2px, #a78bfa 100%, transparent 100%),
            radial-gradient(circle 3px, #5eead4 100%, transparent 100%),
            radial-gradient(circle 2px, #4ade80 100%, transparent 100%),
            radial-gradient(circle 2px, #d4a843 100%, transparent 100%),
            radial-gradient(circle 3px, #a78bfa 100%, transparent 100%),
            radial-gradient(circle 2px, #5eead4 100%, transparent 100%),
            radial-gradient(circle 2px, #4ade80 100%, transparent 100%),
            radial-gradient(circle 3px, #d4a843 100%, transparent 100%),
            radial-gradient(circle 2px, #a78bfa 100%, transparent 100%);
          background-size: 3px 3px, 3px 3px, 4px 4px, 3px 3px, 3px 3px, 4px 4px, 3px 3px, 3px 3px,
            4px 4px, 3px 3px;
          background-position: 10% 15%, 25% 45%, 40% 10%, 55% 60%, 70% 25%, 85% 50%, 15% 70%,
            50% 30%, 80% 75%, 35% 85%;
          background-repeat: no-repeat;
          opacity: 0;
          animation: confetti-fall 3s ease-out forwards;
        }

        @keyframes confetti-fall {
          0% {
            transform: translateY(-20px);
            opacity: 0;
          }
          20% {
            opacity: 0.4;
          }
          80% {
            opacity: 0.3;
          }
          100% {
            transform: translateY(60px);
            opacity: 0;
          }
        }
      `}</style>
      {children}
    </div>
  );
}
