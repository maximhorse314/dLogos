import { render } from "@testing-library/react";
import { AvatarPhoto, MARK_REQUEST_PX } from "../AvatarPhoto";

// next/image is the jest.setup stand-in: it renders the width and height it is given, so these
// assert what AvatarPhoto asks the optimizer for (1x at that width, 2x at double).
const SRC = "https://pbs.twimg.com/profile_images/1/face_400x400.jpg";

function asked(ui: React.ReactElement): { width: string | null; height: string | null } {
  const el = render(ui).container.querySelector("img") as HTMLImageElement;
  return { width: el.getAttribute("width"), height: el.getAttribute("height") };
}

describe("AvatarPhoto", () => {
  it.each([24, 32, 40, 48, 64])("asks a %i px mark at the one small-mark width", (px) => {
    expect(MARK_REQUEST_PX).toBe(64);
    expect(asked(<AvatarPhoto src={SRC} alt="" width={px} height={px} />)).toEqual({ width: "64", height: "64" });
  });

  it("keeps a non-square mark's proportions", () => {
    expect(asked(<AvatarPhoto src={SRC} alt="" width={32} height={16} />)).toEqual({ width: "64", height: "32" });
  });

  it("leaves larger marks, fill and sized images alone", () => {
    expect(asked(<AvatarPhoto src={SRC} alt="" width={112} height={112} />)).toEqual({ width: "112", height: "112" });
    expect(asked(<AvatarPhoto src={SRC} alt="" width={48} height={48} sizes="48px" />)).toEqual({ width: "48", height: "48" });
    expect(asked(<AvatarPhoto src={SRC} alt="" fill sizes="40px" />)).toEqual({ width: null, height: null });
  });
});
