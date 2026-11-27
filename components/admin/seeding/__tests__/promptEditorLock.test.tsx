import React from "react";
import { render, screen } from "@testing-library/react";
import * as AccordionPrimitive from "@radix-ui/react-accordion";
import { SectionCardPromptEditor } from "@/components/admin/ui/primitives/SectionCard.PromptEditor";

function card(editable: boolean) {
  return render(
    <AccordionPrimitive.Root type="single" collapsible value="s1">
      <SectionCardPromptEditor
        value="s1"
        title="Topics"
        checked
        onCheckedChange={() => {}}
        open
        onToggleOpen={() => {}}
        onSave={() => {}}
        editable={editable}
      >
        <p>prompt body</p>
      </SectionCardPromptEditor>
    </AccordionPrimitive.Root>,
  );
}

describe("SectionCardPromptEditor lock (podcast managers)", () => {
  it("offers the pencil and Save to an admin", () => {
    card(true);
    expect(screen.getByRole("button", { name: "Edit prompt" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });

  it("offers neither when prompts are not editable, and the section still selects", () => {
    card(false);
    expect(screen.queryByRole("button", { name: "Edit prompt" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.getByRole("checkbox")).toBeInTheDocument();
  });
});
