import { act, render } from "@testing-library/react";
import { useSignedOutLightTheme } from "../signedOutTheme";

// The forced theme reaches React only after hydration, in a transition (a sync update to the theme
// context client-renders any boundary still hydrating); the class is pinned at once.

const seen: (string | undefined)[] = [];
function Probe() {
  seen.push(useSignedOutLightTheme());
  return null;
}

const html = document.documentElement;

beforeEach(() => {
  seen.length = 0;
  html.className = "";
  html.style.colorScheme = "";
});

describe("useSignedOutLightTheme", () => {
  it("signed out: renders unforced first, then light, and pins the class over a stored dark theme", async () => {
    html.setAttribute("data-auth", "out");
    html.classList.add("dark");
    await act(async () => {
      render(<Probe />);
    });
    expect(seen[0]).toBeUndefined();
    expect(seen.at(-1)).toBe("light");
    expect(html.classList.contains("dark")).toBe(false);
    expect(html.classList.contains("light")).toBe(true);
  });

  it("signed in: stays unforced and leaves the theme alone", async () => {
    html.setAttribute("data-auth", "in");
    html.classList.add("dark");
    await act(async () => {
      render(<Probe />);
    });
    expect(seen.every((theme) => theme === undefined)).toBe(true);
    expect(html.classList.contains("dark")).toBe(true);
  });

  it("follows the frame: a sign-in lifts the pin, a sign-out restores it", async () => {
    html.setAttribute("data-auth", "out");
    await act(async () => {
      render(<Probe />);
    });
    expect(seen.at(-1)).toBe("light");
    await act(async () => {
      html.setAttribute("data-auth", "in");
    });
    expect(seen.at(-1)).toBeUndefined();
    await act(async () => {
      html.setAttribute("data-auth", "out");
    });
    expect(seen.at(-1)).toBe("light");
  });
});
