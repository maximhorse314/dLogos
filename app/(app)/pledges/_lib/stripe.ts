import type { Appearance } from "@stripe/stripe-js";

/** The Elements appearance both Pages screens use: it follows the app's theme
 *  rather than pinning night (signed-out visitors are forced light). */
export function elementsAppearance(resolvedTheme: string | undefined): Appearance {
  const dark = resolvedTheme === "dark";
  return {
    theme: dark ? "night" : "stripe",
    variables: {
      colorPrimary: "#826BFF",
      ...(dark ? { colorBackground: "#0e0b16", colorText: "#ffffff" } : {}),
      colorDanger: "#f87171",
    },
  };
}
