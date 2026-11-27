import React from "react";

export const Telegram: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  const gradientId = React.useId();

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="19"
      fill="none"
      viewBox="0 0 24 19"
      {...props}
    >
      <defs>
        <linearGradient
          id={gradientId}
          x1="-5.933"
          x2="29.133"
          y1="9.5"
          y2="9.5"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#947845" />
          <stop offset=".4" stopColor="#ffcc5f" />
          <stop offset=".7" stopColor="#e0c995" />
          <stop offset=".9" stopColor="#fff" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${gradientId})`}
        d="M21.954.168s2.22-.823 2.035 1.175c-.062.822-.617 3.7-1.048 6.814l-1.48 9.223s-.124 1.351-1.234 1.586-2.775-.822-3.084-1.057c-.246-.176-4.625-2.82-6.167-4.112-.431-.353-.925-1.058.062-1.88l6.476-5.875c.74-.705 1.48-2.35-1.604-.352l-8.634 5.58s-.987.588-2.837.06L.431 10.153s-1.48-.88 1.048-1.762C7.646 5.631 15.232 2.812 21.954.168"
      />
    </svg>
  );
};

