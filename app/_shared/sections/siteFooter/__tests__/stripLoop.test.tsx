import { render } from "@testing-library/react";
import { StripLoop } from "../islands/StripLoop";

const chip = (n: number, hidden: boolean) => (
  <a key={n} href={`/n${n}`} tabIndex={hidden ? -1 : undefined}>
    {`chip ${n}`}
  </a>
);

function renderLoop(count: number, fill: number) {
  const ids = Array.from({ length: count }, (_, i) => i);
  return render(
    <StripLoop chips={ids.map((i) => chip(i, false))} copies={ids.map((i) => chip(i, true))} fill={fill} style={{}} />,
  );
}

describe("StripLoop", () => {
  it("fills both sets from one copy of each chip, only the first pass in the tab order", () => {
    const { container } = renderLoop(3, 9);
    const [first, second] = Array.from(container.querySelectorAll("ul"));
    expect(first.querySelectorAll("li")).toHaveLength(9);
    expect(second.querySelectorAll("li")).toHaveLength(9);
    expect(second.getAttribute("aria-hidden")).toBe("true");
    expect(first.getAttribute("aria-hidden")).toBeNull();

    const focusable = Array.from(container.querySelectorAll("a")).filter((a) => a.tabIndex >= 0);
    expect(focusable.map((a) => a.getAttribute("href"))).toEqual(["/n0", "/n1", "/n2"]);
    expect(Array.from(first.querySelectorAll("a")).map((a) => a.textContent)).toEqual(
      ["chip 0", "chip 1", "chip 2", "chip 0", "chip 1", "chip 2", "chip 0", "chip 1", "chip 2"],
    );
  });

  it("draws enough chips with one nomination", () => {
    const { container } = renderLoop(1, 8);
    expect(container.querySelectorAll("li")).toHaveLength(16);
    expect(Array.from(container.querySelectorAll("a")).filter((a) => a.tabIndex >= 0)).toHaveLength(1);
  });
});
