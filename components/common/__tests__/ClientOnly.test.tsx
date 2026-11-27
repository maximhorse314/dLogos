import "@testing-library/jest-dom";
import React from "react";
import { render, screen, act } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { ClientOnly } from "@/components/common/ClientOnly";

describe("ClientOnly", () => {
  it("renders fallback during SSR", () => {
    const html = renderToString(
      <ClientOnly fallback={<span data-testid="fallback">loading</span>}>
        <span data-testid="content">real</span>
      </ClientOnly>,
    );
    expect(html).toContain("loading");
    expect(html).not.toContain("real");
  });

  it("renders children after mount on the client", () => {
    render(
      <ClientOnly fallback={<span data-testid="fallback">loading</span>}>
        <span data-testid="content">real</span>
      </ClientOnly>,
    );
    // After useEffect runs, content replaces fallback
    expect(screen.getByTestId("content")).toBeInTheDocument();
    expect(screen.queryByTestId("fallback")).not.toBeInTheDocument();
  });

  it("renders nothing when no fallback provided and not yet mounted (SSR)", () => {
    const html = renderToString(
      <ClientOnly>
        <span>real</span>
      </ClientOnly>,
    );
    expect(html).not.toContain("real");
  });
});
