import * as React from "react";

export const Award = React.forwardRef<SVGSVGElement, React.SVGProps<SVGSVGElement>>(
  (props, ref) => {
    const id = React.useId();
    const gradientId = `award-gradient-${id}`;
    
    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width="14"
        height="22"
        fill="none"
        viewBox="0 0 14 22"
        {...props}
      >
        <path
          stroke={`url(#${gradientId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
          d="m10.477 11.89 1.515 8.526a.5.5 0 0 1-.81.47l-3.58-2.687a1 1 0 0 0-1.197 0l-3.586 2.686a.5.5 0 0 1-.81-.469l1.514-8.526M13 7A6 6 0 1 1 1 7a6 6 0 0 1 12 0"
        />
        <defs>
          <linearGradient id={gradientId} x1="-3.5" x2="15.5" y1="12" y2="12" gradientUnits="userSpaceOnUse">
            <stop stopColor="#947845" />
            <stop offset=".5" stopColor="#ffcc5f" />
            <stop offset=".75" stopColor="#e0c995" />
            <stop offset="1" stopColor="#fff" />
          </linearGradient>
        </defs>
      </svg>
    );
  }
);
Award.displayName = "Award";

export default Award;
