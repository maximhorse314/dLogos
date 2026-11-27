import React from "react";
import { act, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";

// The real <Link> needs the app router; the mock shows what HomeLink asks of it.
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, prefetch, children }: { href: string; prefetch: boolean | null; children: React.ReactNode }) => (
    <a href={href} data-prefetch={String(prefetch)}>
      {children}
    </a>
  ),
  useLinkStatus: () => ({ pending: false }),
}));

import { HomeLink } from "../HomeLink";
import { refreshViewer } from "../../lib/viewer/refresh";

const setHint = (signedIn: boolean) => {
  document.cookie = signedIn ? "dlogos_signed_in=1; path=/" : "dlogos_signed_in=; path=/; max-age=0";
};
const link = (container: HTMLElement) => container.querySelector("a")!;

afterEach(() => {
  setHint(false);
  document.documentElement.removeAttribute("data-auth");
});

describe("HomeLink: the site's home, by the signed-in hint", () => {
  it("is / without a prefetch in the static HTML, whoever asks", () => {
    setHint(true);
    const html = renderToString(<HomeLink prefetch>dLogos</HomeLink>);
    expect(html).toContain("href=\"/\"");
    expect(html).toContain("data-prefetch=\"false\"");
  });

  it("signed out: / with the landing's prefetch", () => {
    const { container } = render(<HomeLink prefetch>dLogos</HomeLink>);
    expect(link(container).getAttribute("href")).toBe("/");
    expect(link(container).dataset.prefetch).toBe("null");
  });

  it("keeps a caller's prefetch off", () => {
    const { container } = render(<HomeLink prefetch={false}>dLogos</HomeLink>);
    expect(link(container).dataset.prefetch).toBe("false");
  });

  it("signed in: /home, never prefetched (the proxy would redirect /)", () => {
    setHint(true);
    const { container } = render(<HomeLink prefetch>dLogos</HomeLink>);
    expect(link(container).getAttribute("href")).toBe("/home");
    expect(link(container).dataset.prefetch).toBe("false");
  });

  it("follows a sign-in and a sign-out", () => {
    const { container } = render(<HomeLink prefetch>dLogos</HomeLink>);
    act(() => {
      setHint(true);
      refreshViewer({ shell: true });
    });
    expect(link(container).getAttribute("href")).toBe("/home");
    act(() => {
      setHint(false);
      refreshViewer({ shell: true });
    });
    expect(link(container).getAttribute("href")).toBe("/");
  });

  it("follows the shell correcting a stale frame", async () => {
    setHint(true);
    const { container } = render(<HomeLink prefetch>dLogos</HomeLink>);
    await act(async () => {
      setHint(false);
      document.documentElement.setAttribute("data-auth", "out");
    });
    expect(link(container).getAttribute("href")).toBe("/");
  });
});
