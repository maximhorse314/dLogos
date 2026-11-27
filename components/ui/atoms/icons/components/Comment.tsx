import * as React from "react";

export const Comment = React.forwardRef<SVGSVGElement, React.SVGProps<SVGSVGElement>>(
  (props, ref) => {
    const gradientId = React.useId();
    
    return (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width="22"
        height="22"
        fill="none"
        viewBox="0 0 22 22"
        {...props}
      >
        <path
          stroke={`url(#${gradientId})`}
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M1.992 15.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.72"
        />
        <defs>
          <linearGradient id={gradientId} x1="-5" x2="26.5" y1="9" y2="9" gradientUnits="userSpaceOnUse">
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
Comment.displayName = "Comment";

export default Comment;
