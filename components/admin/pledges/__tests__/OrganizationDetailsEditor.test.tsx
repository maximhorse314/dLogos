import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OrganizationDetailsEditor } from "@/components/admin/pledges/OrganizationDetailsEditor";
import type { VerifiedOrganization } from "@/interfaces/pledge";

/**
 * The editor's job is to send ONE patch of curated fields and to never offer the legal identity
 * as editable. The route rejects `name`/`ein` outright, so a form that offered them would only
 * produce a 400 an admin cannot act on — they are shown here, as context, and that is pinned.
 */

const ORG: VerifiedOrganization = {
  id: "org-1",
  name: "Center for Humane Technology",
  display_name: null,
  website_url: "https://www.humanetech.com",
  display_description: "Realigning technology with humanity.",
  long_description: null,
  social_links: [{ name: "X", url: "https://x.com/humanetech" }],
  ein: "82-3492182",
  is_active: true,
  is_501c3_verified: true,
  total_raised_cents: 0,
  total_backers_count: 0,
  image_url: null,
};

describe("OrganizationDetailsEditor", () => {
  it("opens in place and seeds every field from the row", async () => {
    const user = userEvent.setup();
    render(<OrganizationDetailsEditor organization={ORG} onSave={jest.fn()} />);

    await user.click(screen.getByRole("button", { name: /edit details/i }));

    expect(screen.getByLabelText(/display name/i)).toHaveValue("");
    expect(screen.getByLabelText(/^website$/i)).toHaveValue("https://www.humanetech.com");
    expect(screen.getByLabelText(/details \(short\)/i)).toHaveValue(
      "Realigning technology with humanity."
    );
    expect(screen.getByDisplayValue("https://x.com/humanetech")).toBeInTheDocument();
  });

  it("shows the legal name and EIN as context, never as fields", async () => {
    const user = userEvent.setup();
    render(<OrganizationDetailsEditor organization={ORG} onSave={jest.fn()} />);

    await user.click(screen.getByRole("button", { name: /edit details/i }));

    expect(screen.getByText(/Center for Humane Technology/)).toBeInTheDocument();
    expect(screen.getByText(/82-3492182/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^ein$/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/legal name/i)).not.toBeInTheDocument();
  });

  it("saves the whole set of curated fields in one patch", async () => {
    const user = userEvent.setup();
    const onSave = jest.fn().mockResolvedValue({});
    render(<OrganizationDetailsEditor organization={ORG} onSave={onSave} />);

    await user.click(screen.getByRole("button", { name: /edit details/i }));
    await user.type(screen.getByLabelText(/display name/i), "Humane Tech");
    await user.type(screen.getByLabelText(/long description/i), "A longer account.");
    await user.click(screen.getByRole("button", { name: /save details/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith("org-1", {
      display_name: "Humane Tech",
      display_description: "Realigning technology with humanity.",
      long_description: "A longer account.",
      website_url: "https://www.humanetech.com",
      social_links: [{ name: "X", url: "https://x.com/humanetech" }],
    });
  });

  it("adds a link row", async () => {
    const user = userEvent.setup();
    const onSave = jest.fn().mockResolvedValue({});
    render(<OrganizationDetailsEditor organization={ORG} onSave={onSave} />);

    await user.click(screen.getByRole("button", { name: /edit details/i }));
    await user.click(screen.getByRole("button", { name: /add link/i }));

    const labels = screen.getAllByPlaceholderText(/label \(e\.g\./i);
    expect(labels).toHaveLength(2);
    await user.type(labels[1], "Annual report");
    await user.type(screen.getAllByPlaceholderText("https://…")[1], "https://humanetech.com/report");
    await user.click(screen.getByRole("button", { name: /save details/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][1].social_links).toEqual([
      { name: "X", url: "https://x.com/humanetech" },
      { name: "Annual report", url: "https://humanetech.com/report" },
    ]);
  });

  it("removes a link row, and an emptied list saves as an empty list", async () => {
    const user = userEvent.setup();
    const onSave = jest.fn().mockResolvedValue({});
    render(<OrganizationDetailsEditor organization={ORG} onSave={onSave} />);

    await user.click(screen.getByRole("button", { name: /edit details/i }));
    await user.click(screen.getByRole("button", { name: /remove link 1/i }));
    await user.click(screen.getByRole("button", { name: /save details/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    // [] rather than the field being absent: removing every link is a decision to have none.
    expect(onSave.mock.calls[0][1].social_links).toEqual([]);
  });

  it("drops a row the admin added and never filled in", async () => {
    const user = userEvent.setup();
    const onSave = jest.fn().mockResolvedValue({});
    render(<OrganizationDetailsEditor organization={ORG} onSave={onSave} />);

    await user.click(screen.getByRole("button", { name: /edit details/i }));
    await user.click(screen.getByRole("button", { name: /add link/i }));
    await user.click(screen.getByRole("button", { name: /save details/i }));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][1].social_links).toEqual([
      { name: "X", url: "https://x.com/humanetech" },
    ]);
  });

  it("refuses a link that is not http(s) before it reaches the route", async () => {
    const user = userEvent.setup();
    const onSave = jest.fn().mockResolvedValue({});
    render(<OrganizationDetailsEditor organization={ORG} onSave={onSave} />);

    await user.click(screen.getByRole("button", { name: /edit details/i }));
    const url = screen.getByDisplayValue("https://x.com/humanetech");
    await user.clear(url);
    await user.type(url, "javascript:alert(1)");
    await user.click(screen.getByRole("button", { name: /save details/i }));

    expect(await screen.findByText(/http\(s\) URL/i)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("surfaces the server's refusal instead of closing as if it saved", async () => {
    const user = userEvent.setup();
    const onSave = jest.fn().mockRejectedValue(new Error("website_url must be an absolute http(s) URL"));
    render(<OrganizationDetailsEditor organization={ORG} onSave={onSave} />);

    await user.click(screen.getByRole("button", { name: /edit details/i }));
    await user.click(screen.getByRole("button", { name: /save details/i }));

    expect(await screen.findByText(/must be an absolute http\(s\) URL/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /save details/i })).toBeInTheDocument();
  });
});
