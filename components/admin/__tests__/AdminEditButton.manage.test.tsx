// components/admin/__tests__/AdminEditButton.manage.test.tsx
//
// Verifies that the "Manage page" dropdown item appears in the nomination
// context and mounts ManageModal when clicked.

import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { AdminEditButton } from "@/components/admin/AdminEditButton";

// ── Dependency mocks ─────────────────────────────────────────────────────────

// next/navigation — AdminEditButton reads ?admin_seed (useSearchParams) for its auto-open
// BulkNominationsTool (inside the pencil) votes through this Server Action; its server code stays out of jsdom.
jest.mock("@/app/_shared/votes/actions", () => ({ castVoteAction: jest.fn() }));

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: jest.fn(), push: jest.fn(), back: jest.fn(), prefetch: jest.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

// useAccessToken — used for pledge/boost toggle fetch; not exercised here
jest.mock("@/hooks/useAccessToken", () => ({
  useAccessToken: () => ({ accessToken: null }),
}));

// dropdown-menu — render inline (Radix's portal + pointer-event dropdown does
// not open under fireEvent.click in jsdom). Rendering all parts inline makes the
// menu items always present and clickable, so this test exercises the gating +
// mount logic, not Radix's portal mechanics. The gating conditions still control
// whether each item's JSX is in the tree.
jest.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuItem: ({
    children,
    onClick,
    onSelect,
    disabled,
  }: {
    children: React.ReactNode;
    onClick?: (e: unknown) => void;
    onSelect?: (e: unknown) => void;
    disabled?: boolean;
  }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={(e) => {
        onClick?.(e);
        onSelect?.(e);
      }}
    >
      {children}
    </button>
  ),
}));

// next/dynamic — resolve the loader (which pulls the jest-mocked module) and
// render the resolved component. Resolution is a microtask, so tests that need
// the lazy modal use findBy*/waitFor.
jest.mock("next/dynamic", () => {
  const ReactLib = require("react");
  return {
    __esModule: true,
    default: (
      loader: () => Promise<unknown>,
      opts?: { loading?: React.ComponentType },
    ) => {
      const Dynamic = (props: Record<string, unknown>) => {
        const [Comp, setComp] = ReactLib.useState(null);
        ReactLib.useEffect(() => {
          let active = true;
          Promise.resolve(loader()).then((resolved: unknown) => {
            if (!active) return;
            const C = (resolved as { default?: React.ComponentType<unknown> })?.default
              ?? (resolved as React.ComponentType<unknown>);
            setComp(() => C);
          });
          return () => { active = false; };
        }, []);
        if (Comp) return ReactLib.createElement(Comp, props);
        return opts?.loading ? ReactLib.createElement(opts.loading) : null;
      };
      return Dynamic;
    },
  };
});

// ManageModal sentinel — mocked so we can assert it mounts without needing the
// real implementation (which has heavy dependencies).
jest.mock("@/components/admin/manage/ManageModal/ManageModal", () => ({
  ManageModal: ({ context, onClose }: { context: { podcast_id: string }; onClose: () => void }) => (
    <div data-testid="manage-modal" data-podcast-id={context.podcast_id}>
      <button onClick={onClose}>close</button>
    </div>
  ),
}));

// SeedingModal sentinel — mocked to avoid pulling in the full seeding tree
jest.mock("@/components/admin/seeding/SeedingModal", () => ({
  SeedingModal: () => <div data-testid="seeding-modal" />,
}));

// ── Test fixtures ─────────────────────────────────────────────────────────────

const podcast = {
  id: "podcast-123",
  name: "Test Podcast",
  slug: "test-podcast",
  image_url: undefined,
};

const speaker = {
  x_handle: "johndoe",
  first_name: "John",
  last_name: "Doe",
  image_url: undefined,
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function openDropdown() {
  // The trigger is the "Admin Tools" button (or any visible button that opens
  // the dropdown menu). We find it by role and click.
  const trigger = screen.getByRole("button", { name: /admin tools/i });
  fireEvent.click(trigger);
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("AdminEditButton — Manage page item", () => {
  it("renders \"Manage page\" in the nomination dropdown when seedability signal is present", () => {
    render(
      <AdminEditButton
        context="nomination"
        podcast={podcast}
        speaker={speaker}
        onSeedNominationSuccess={jest.fn()}
      />
    );
    openDropdown();
    expect(screen.getByText("Manage page")).toBeInTheDocument();
  });

  it("does NOT render \"Manage page\" when onSeedNominationSuccess is absent", () => {
    render(
      <AdminEditButton
        context="nomination"
        podcast={podcast}
        speaker={speaker}
        // onSeedNominationSuccess intentionally omitted
      />
    );
    openDropdown();
    expect(screen.queryByText("Manage page")).not.toBeInTheDocument();
  });

  it("does NOT render \"Manage page\" in podcast context even with podcast provided", () => {
    render(
      <AdminEditButton
        context="podcast"
        podcast={podcast}
        onSeedNominationSuccess={jest.fn()}
      />
    );
    openDropdown();
    expect(screen.queryByText("Manage page")).not.toBeInTheDocument();
  });

  it("mounts ManageModal after clicking 'Manage page'", async () => {
    render(
      <AdminEditButton
        context="nomination"
        podcast={podcast}
        speaker={speaker}
        onSeedNominationSuccess={jest.fn()}
      />
    );
    openDropdown();

    // Modal should NOT be in the DOM before clicking
    expect(screen.queryByTestId("manage-modal")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Manage page"));

    // Modal sentinel mounts after the dynamic loader resolves (microtask)
    const modal = await screen.findByTestId("manage-modal");
    expect(modal).toBeInTheDocument();
    expect(modal).toHaveAttribute("data-podcast-id", "podcast-123");
  });

  it("unmounts ManageModal when onClose is called", async () => {
    render(
      <AdminEditButton
        context="nomination"
        podcast={podcast}
        speaker={speaker}
        onSeedNominationSuccess={jest.fn()}
      />
    );
    openDropdown();
    fireEvent.click(screen.getByText("Manage page"));
    await screen.findByTestId("manage-modal");

    // Close via the sentinel's close button — conditional render unmounts it
    fireEvent.click(screen.getByText("close"));
    expect(screen.queryByTestId("manage-modal")).not.toBeInTheDocument();
  });

  it("keeps existing \"Seed with AI\" item alongside \"Manage page\"", () => {
    render(
      <AdminEditButton
        context="nomination"
        podcast={podcast}
        speaker={speaker}
        onSeedNominationSuccess={jest.fn()}
      />
    );
    openDropdown();
    expect(screen.getByText("Seed with AI")).toBeInTheDocument();
    expect(screen.getByText("Manage page")).toBeInTheDocument();
  });

  it("renders \"Manage page\" for an X-less nominee with a profile id + slug", () => {
    render(
      <AdminEditButton
        context="nomination"
        podcast={podcast}
        speaker={{ ...speaker, id: "sp-2", x_handle: "", slug: "jamie-lee" }}
        onSeedNominationSuccess={jest.fn()}
      />
    );
    openDropdown();
    expect(screen.getByText("Manage page")).toBeInTheDocument();
  });

  it("hides \"Manage page\" when the nominee has neither a handle nor a slug", () => {
    render(
      <AdminEditButton
        context="nomination"
        podcast={podcast}
        speaker={{ ...speaker, id: "sp-2", x_handle: "" }}
        onSeedNominationSuccess={jest.fn()}
      />
    );
    openDropdown();
    expect(screen.queryByText("Manage page")).not.toBeInTheDocument();
    expect(screen.getByText("Seed with AI")).toBeInTheDocument();
  });
});
