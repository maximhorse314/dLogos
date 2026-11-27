import * as React from "react";

export const StarFilled = React.forwardRef<SVGSVGElement, React.SVGProps<SVGSVGElement>>(
  (props, ref) => {
    const gradientId = React.useId();
    
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="22"
        height="22"
        fill="none"
        viewBox="0 0 22 22"
        ref={ref}
        {...props}
      >
        <path
          fill={`url(#${gradientId})`}
          stroke={`url(#${gradientId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          d="M10.527 1.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L5.398 20.01a.53.53 0 0 1-.77-.56l.88-5.14a2.12 2.12 0 0 0-.61-1.878L1.162 8.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z"
        />
        <defs>
          <linearGradient
            id={gradientId}
            x1="-3.945"
            x2="25.28"
            y1="10.536"
            y2="10.536"
            gradientUnits="userSpaceOnUse"
          >
            <stop stopColor="#947845" />
            <stop offset=".4" stopColor="#ffcc5f" />
            <stop offset=".7" stopColor="#e0c995" />
            <stop offset=".9" stopColor="#fff" />
          </linearGradient>
        </defs>
      </svg>
    );
  }
);
StarFilled.displayName = "StarFilled";

export default StarFilled;

