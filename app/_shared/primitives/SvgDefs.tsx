import { ChevronSymbol } from "./BlinkerArrow";

/** The `<symbol>`s a page's server markup `<use>`s (the BlinkerArrow chevron),
 *  rendered once at the top of the page. */
export function SvgDefs() {
  return (
    <svg width={0} height={0} style={{ position: "absolute" }} aria-hidden="true">
      <ChevronSymbol />
    </svg>
  );
}
