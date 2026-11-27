import type { JSX } from "react";
// Centralized typography tokens mapped from Figma to Tailwind utility classes.
// These tokens intentionally use exact pixel values from the design for
// size and line-height to ensure visual parity while allowing incremental
// migration into Tailwind's scale later if needed.

export type TypographyVariant =
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "h5"
  | "h6"
  | "h7"
  | "subheadline"
  | "bodyL"
  | "bodyM"
  | "bodyS"
  | "bodyXS"
  | "caption"
  | "captionS"
  | "linkL"
  | "linkS";

type Token = {
  // Suggested default HTML tag for the variant. Consumers may override.
  defaultTag: keyof JSX.IntrinsicElements;
  // Tailwind classes that encode font-size, line-height, weight, casing, tracking.
  className: string;
};

// Note on letter-spacing: design shows 0px for all; Tailwind default tracking is fine.
// Note on casing: where design specifies "Title" (capitalization), we keep content-driven
// casing; consumers can transform text externally if needed.
export const TYPOGRAPHY_TOKENS: Record<TypographyVariant, Token> = {
  h1: {
    defaultTag: "h1",
    className: "lg:text-[66px] text-[40px] lg:leading-[72px] leading-[44px] font-medium font-author",
  },
  h2: {
    defaultTag: "h2",
    className: "text-[48px] leading-[66px] font-medium font-author",
  },
  h3: {
    defaultTag: "h3",
    className: "text-[40px] leading-[44px] font-medium font-author",
  },
  h4: {
    defaultTag: "h4",
    className: "text-[32px] leading-[38px] font-medium font-author",
  },
  h5: {
    defaultTag: "h5",
    className: "text-[24px] leading-[32px] font-medium font-author",
  },
  h6: {
    defaultTag: "h6",
    className: "text-[18px] leading-[24px] font-medium font-author",
  },
  h7: {
    defaultTag: "h6",
    className: "text-[16px] leading-[18px] font-medium font-author",
  },
  subheadline: {
    defaultTag: "h6",
    className: "text-[22px] leading-[34px] font-normal font-dm-sans",
  },
  bodyL: {
    defaultTag: "p",
    className: "text-[18px] leading-[28px] font-normal font-dm-sans",
  },
  bodyM: {
    defaultTag: "p",
    className: "text-[16px] leading-[24px] font-normal font-dm-sans",
  },
  bodyS: {
    defaultTag: "p",
    className: "text-[14px] leading-[20px] font-normal font-dm-sans",
  },
  bodyXS: {
    defaultTag: "p",
    className: "text-[12px] leading-[18px] font-normal font-dm-sans",
  },
  caption: {
    defaultTag: "span",
    className: "text-[16px] leading-[24px] font-medium font-author",
  },
  captionS: {
    defaultTag: "span",
    className: "text-[12px] leading-[20px] font-medium font-author",
  },
  linkL: {
    defaultTag: "a",
    className:
      "text-[20px] leading-[32px] font-medium font-author",
  },
  linkS: {
    defaultTag: "a",
    className:
      "text-[16px] leading-[20px] font-medium font-author",
  },
};

export const DEFAULT_TYPOGRAPHY_VARIANT: TypographyVariant = "bodyM";
