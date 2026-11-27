import { render, screen } from "@testing-library/react";
import { speakerEntry } from "../../_lib/registry";
import { SpeakerCard } from "../SpeakerCard";

describe("SpeakerCard", () => {
  it("links to the speaker's page and names them in a heading", () => {
    const entry = speakerEntry("mamdani");
    render(
      <ul>
        <SpeakerCard speakerKey="mamdani" entry={entry} />
      </ul>,
    );
    expect(screen.getByRole("link").getAttribute("href")).toBe("/prototypes/speakers/mamdani");
    expect(screen.getByRole("heading", { name: entry.research.identity.name })).toBeTruthy();
  });
});
