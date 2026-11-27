import { fireEvent, render, screen } from "@testing-library/react";
import { CampaignView, FIRST_CAMPAIGN } from "../CampaignView";

describe("CampaignView", () => {
  it("renders the first state read-only, as the server does, without a controlled-input warning", () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    render(<CampaignView state={FIRST_CAMPAIGN} cta={<a href="#call">Book a call</a>} />);
    const radios = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(radios[0].checked).toBe(true);
    expect(radios.every((r) => r.readOnly)).toBe(true);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("hands each change to the island with the control it came from", () => {
    const onChange = jest.fn();
    render(<CampaignView state={FIRST_CAMPAIGN} cta={null} onChange={onChange} />);
    fireEvent.click(screen.getAllByRole("radio")[1]);
    expect(onChange).toHaveBeenCalledWith("ask", expect.objectContaining({ askKey: expect.not.stringMatching(FIRST_CAMPAIGN.askKey) }));
    fireEvent.click(screen.getAllByRole("checkbox")[0]);
    expect(onChange).toHaveBeenLastCalledWith("voice", expect.objectContaining({ voiceKeys: [expect.any(String)] }));
  });
});
