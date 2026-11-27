import * as React from "react";
import NextLink from "next/link";
import { Text, type TextProps } from "./Text";
import { cn } from "@/utils/utils";

export interface LinkProps
  extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "className">,
    Pick<TextProps, "variant"> {
  external?: boolean;
  href?: string;
  textClassName?: string;
  linkClassName?: string;
}

export const Link = React.forwardRef<HTMLAnchorElement, LinkProps>(
  ({ variant = "linkS", external, href, textClassName, linkClassName, ...props }, ref) => {
    const externalProps = external
      ? { target: "_blank", rel: "noopener noreferrer" }
      : {};

    // If it's an external link or no href, render as regular anchor
    if (external || !href) {
      return (
        <Text
          as="a"
          className={textClassName}
          variant={variant}
          ref={ref as any}
          {...externalProps}
          {...props}
        />
      );
    }

    // For internal links, use Next.js Link with proper structure
    return (
      <NextLink href={href} className={linkClassName}>
        <Text
          variant={variant}
          as="span"
          className={cn("w-full", textClassName)}
          {...props}
        />
      </NextLink>
    );
  }
);
Link.displayName = "Link";

export default Link;