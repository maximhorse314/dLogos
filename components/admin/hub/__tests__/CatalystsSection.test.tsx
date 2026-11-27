// components/admin/hub/__tests__/CatalystsSection.test.tsx
import React from "react";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import { renderWithHub } from "./testUtils";
import { CatalystsSection } from "@/components/admin/hub/sections/CatalystsSection";
import { HUB_COPY } from "@/components/admin/hub/copy";
import { hiddenSectionsFor } from "@/components/admin/hub/access";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES, fixtureFor } from "@/components/admin/hub/data/fixtures";

jest.mock("sonner", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));
jest.mock("@/utils/clipboard", () => ({ copyText: jest.fn(async () => true) }));
import { toast } from "sonner";
import { copyText } from "@/utils/clipboard";

const C = HUB_COPY.catalysts;

beforeEach(() => jest.clearAllMocks());

describe("CatalystsSection", () => {
  it("is on a nomination's rail only, and never a manager's", () => {
    expect(hiddenSectionsFor(fixtureFor("nomination").entity, "admin")).not.toContain("catalysts");
    expect(hiddenSectionsFor(fixtureFor("podcast").entity, "admin")).toContain("catalysts");
    expect(hiddenSectionsFor(fixtureFor("speaker").entity, "admin")).toContain("catalysts");
    expect(hiddenSectionsFor(fixtureFor("nomination").entity, "manager")).toContain("catalysts");
  });

  it("invites by handle, shows the reply to post and the person in the list", async () => {
    await renderWithHub(<CatalystsSection />);
    expect(await screen.findByText(C.empty)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(C.handleLabel), { target: { value: "@NoraQuinn" } });
    fireEvent.click(screen.getByRole("button", { name: C.invite }));

    const reply = await screen.findByTestId("hub-catalyst-reply");
    // No post on file, so the reply cannot say they asked: it speaks to the votes, and the link names the nomination.
    expect(reply.textContent).toMatch(/^@noraquinn \d+ people want Michael Saylor on The Joe Rogan Experience\. Champion it: /);
    expect(reply.textContent).toContain("?claim&nom=the-joe-rogan-experience-684639a4/michael-saylor-cedb7d");
    expect(toast.success).toHaveBeenCalledWith(C.invited("@noraquinn"));
    // `catalyst_v1:invite_created` is captured on the server (inviteCatalystAction), not here.
    const row = await screen.findByTestId("hub-catalyst");
    expect(within(row).getByText("@noraquinn")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: C.copyReply }));
    await waitFor(() => expect(copyText).toHaveBeenCalledWith(reply.textContent));
  });

  it("marks someone as championing, then takes it back", async () => {
    await renderWithHub(<CatalystsSection />);
    fireEvent.change(await screen.findByLabelText(C.handleLabel), { target: { value: "ellisward" } });
    fireEvent.click(screen.getByRole("button", { name: C.invite }));
    const mark = await screen.findByRole("button", { name: C.markChampion });

    fireEvent.click(mark);
    expect(await screen.findByRole("button", { name: C.unmarkChampion })).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith(C.marked);
    expect(screen.getByTestId("hub-catalyst").textContent).toMatch(new RegExp(`${C.championing}, ${C.viaAdmin}`));

    fireEvent.click(screen.getByRole("button", { name: C.unmarkChampion }));
    expect(await screen.findByRole("button", { name: C.markChampion })).toBeInTheDocument();
  });

  it("removes a row only after asking", async () => {
    await renderWithHub(<CatalystsSection />);
    fireEvent.change(await screen.findByLabelText(C.handleLabel), { target: { value: "ellisward" } });
    fireEvent.click(screen.getByRole("button", { name: C.invite }));
    await screen.findByTestId("hub-catalyst");

    fireEvent.click(screen.getAllByRole("button", { name: C.remove })[0]);
    expect(screen.getByText(C.confirmRemove("@ellisward"))).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: C.remove }).at(-1)!);
    expect(await screen.findByText(C.empty)).toBeInTheDocument();
  });

  it("shows the route's own sentence when it refuses an invite", async () => {
    const base = createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz" });
    const source = {
      ...base,
      inviteCatalyst: jest.fn(async () => {
        throw new Error("We couldn't read that post. It may be deleted or from a protected account.");
      }),
    };
    await renderWithHub(<CatalystsSection />, { source });
    fireEvent.change(await screen.findByLabelText(C.postLabel), { target: { value: "https://x.com/a/status/1" } });
    fireEvent.click(screen.getByRole("button", { name: C.invite }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("We couldn't read that post. It may be deleted or from a protected account."),
    );
    expect(source.inviteCatalyst).toHaveBeenCalledWith(expect.anything(), { postUrl: "https://x.com/a/status/1" });
  });
});
