import * as React from "react";

export const Featured = React.forwardRef<SVGSVGElement, React.SVGProps<SVGSVGElement>>(
  (props, ref) => {
    const gradientId = React.useId();
    
    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="22"
        fill="none"
        viewBox="0 0 20 22"
        {...props}
      >
        <path
          stroke={`url(#${gradientId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M14.85 17.58a9 9 0 1 0-9.7 0M6 13a5 5 0 1 1 8 0m-3 3a1 1 0 0 0-2 0l.5 4.5a.5.5 0 1 0 1 0zm0-6a1 1 0 1 1-2 0 1 1 0 0 1 2 0"
        />
        <defs>
          <linearGradient id={gradientId} x1="-23.5" x2="32.5" y1="13.765" y2="13.765" gradientUnits="userSpaceOnUse">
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
Featured.displayName = "Featured";

export default Featured;
