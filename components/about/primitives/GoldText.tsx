import { ReactNode } from "react";

interface GoldTextProps {
  children: ReactNode;
  className?: string;
}

export function GoldText({ children, className = "" }: GoldTextProps) {
  return (
    <span
      className={`bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent ${className}`}
    >
      {children}
    </span>
  );
}
