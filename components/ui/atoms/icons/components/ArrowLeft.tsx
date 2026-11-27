import * as React from "react";

export const ArrowLeft = React.forwardRef<SVGSVGElement, React.SVGProps<SVGSVGElement>>(
  (props, ref) => {
    const { className, ...restProps } = props;
    
    // Check if className contains color-related classes (text-*, stroke-*)
    const hasColorClass = className && /(?:^|\s)(text-|stroke-)/.test(className);
    
    // Generate unique gradient ID for each instance (only if not using currentColor)
    const gradientId = React.useId();
    
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="8"
        height="13"
        fill="none"
        viewBox="0 0 8 13"
        ref={ref}
        className={className}
        {...restProps}
      >
        <path
          stroke={hasColorClass ? "currentColor" : `url(#${gradientId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.5"
          d="m7.638.345-6 6.316 6 5.684"
        />
        {!hasColorClass && (
          <defs>
            <linearGradient
              id={gradientId}
              x1="9.121"
              y1="6.345"
              x2="0.354"
              y2="6.345"
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#947845" />
              <stop offset=".4" stopColor="#ffcc5f" />
              <stop offset=".7" stopColor="#e0c995" />
              <stop offset=".9" stopColor="#fff" />
            </linearGradient>
          </defs>
        )}
      </svg>
    );
  }
);
ArrowLeft.displayName = "ArrowLeft";

export default ArrowLeft;

