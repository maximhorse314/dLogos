import React from "react";
import { renderToString } from "react-dom/server";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { readViewAsFan, setViewAsFan } from "@/lib/admin/viewAsFan";
import { viewAsFanFromCookies, VIEW_AS_FAN_COOKIE } from "@/lib/admin/viewAsFanCookie";
import { EnterFanViewButton, HideInFanView, ViewAsFanBanner } from "../ViewAsFan";

afterEach(() => {
  act(() => setViewAsFan(false));
});

describe("View as a fan in the App shell", () => {
  it("paints the server's answer: banner on and admin chrome off when the cookie is set", () => {
    const html = renderToString(
      <>
        <ViewAsFanBanner initial />
        <HideInFanView initial>
          <span>Admin</span>
        </HideInFanView>
      </>,
    );
    expect(html).toContain("data-view-as-fan-banner");
    expect(html).not.toContain("Admin</span>");

    const off = renderToString(
      <>
        <ViewAsFanBanner initial={false} />
        <HideInFanView initial={false}>
          <span>Admin</span>
        </HideInFanView>
      </>,
    );
    expect(off).not.toContain("data-view-as-fan-banner");
    expect(off).toContain("Admin");
  });

  it("the menu row turns it on, the banner turns it off, and the chrome follows live", () => {
    render(
      <>
        <ViewAsFanBanner initial={false} />
        <HideInFanView initial={false}>
          <EnterFanViewButton>View as a fan</EnterFanViewButton>
        </HideInFanView>
      </>,
    );
    expect(screen.queryByRole("region", { name: "Fan view" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "View as a fan" }));
    expect(readViewAsFan()).toBe(true);
    expect(screen.getByRole("region", { name: "Fan view" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "View as a fan" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Exit fan view" }));
    expect(readViewAsFan()).toBe(false);
    expect(screen.queryByRole("region", { name: "Fan view" })).toBeNull();
    expect(screen.getByRole("button", { name: "View as a fan" })).toBeInTheDocument();
  });

  it("follows a switch made elsewhere (the hub's header only sets the cookie)", () => {
    render(<ViewAsFanBanner initial={false} />);
    act(() => setViewAsFan(true));
    expect(screen.getByRole("region", { name: "Fan view" })).toBeInTheDocument();
  });

  it("the shell reads the cookie from the request's cookie string", () => {
    expect(viewAsFanFromCookies(`dlogos_user=x; ${VIEW_AS_FAN_COOKIE}=1`)).toBe(true);
    expect(viewAsFanFromCookies("dlogos_user=x")).toBe(false);
  });
});
