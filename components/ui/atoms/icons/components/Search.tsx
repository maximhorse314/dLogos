import * as React from "react";

export const Search: React.FC<React.SVGProps<SVGSVGElement>> = (props) => {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="20"
      height="20"
      fill="none"
      viewBox="0 0 20 20"
      {...props}
    >
      <path
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
        d="m18.75 18.75-4.34-4.34m2.34-5.66a8 8 0 1 1-16 0 8 8 0 0 1 16 0"
      />
    </svg>
  );
};

export default Search;

