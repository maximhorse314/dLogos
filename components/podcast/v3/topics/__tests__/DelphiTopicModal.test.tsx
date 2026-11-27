// The delphi takeover replaces the old-register add-topic dialogs, so what has
// to hold is that it still offers BOTH things a fan could shape (topic and
// question) and that submitting still goes through the same `useTopics`
// create call — POST /api/v2/topics — rather than a new path of its own.
jest.mock("@/hooks/useAuthState", () => ({
  useAuthState: jest.fn(),
}));

const mockCreateTopic = jest.fn();
jest.mock("@/hooks/useTopics", () => ({
  useTopics: jest.fn(() => ({ createTopic: mockCreateTopic })),
}));

// The component revalidates every topics list after a successful create; the
// global mutate is irrelevant to the wiring under test and reaches SWR's cache.
jest.mock("swr", () => ({ mutate: jest.fn() }));

jest.mock("@/components/ui/use-toast", () => ({ toast: jest.fn() }));

import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { useAuthState } from "@/hooks/useAuthState";
import { useTopics } from "@/hooks/useTopics";
import { DelphiTopicModal } from "../DelphiTopicModal";

const mockUseAuthState = useAuthState as jest.Mock;
const mockUseTopics = useTopics as jest.Mock;

const baseProps = {
  open: true,
  onClose: jest.fn(),
  podcastId: "pod-1",
  speakerXHandle: "@demis",
  speakerProfileId: "profile-1",
  guestName: "Demis Hassabis",
};

beforeEach(() => {
  jest.clearAllMocks();
  mockUseAuthState.mockReturnValue({ userSignedIn: true, userInfo: { id: "user-1" } });
  mockCreateTopic.mockResolvedValue({ id: "topic-1", type: "statement", title: "AI safety" });
});

describe("DelphiTopicModal", () => {
  it("renders the heading and the topic/question toggle, with Topic selected", () => {
    render(<DelphiTopicModal {...baseProps} />);

    expect(screen.getByText("Shape this conversation.")).toBeInTheDocument();

    const topic = screen.getByRole("radio", { name: "Topic" });
    const question = screen.getByRole("radio", { name: "Question" });
    expect(topic).toHaveAttribute("aria-checked", "true");
    expect(question).toHaveAttribute("aria-checked", "false");
  });

  it("switches the input to the question side when the toggle is used", () => {
    render(<DelphiTopicModal {...baseProps} />);

    fireEvent.click(screen.getByRole("radio", { name: "Question" }));

    expect(screen.getByRole("radio", { name: "Question" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByLabelText("Your question")).toBeInTheDocument();
  });

  it("submits through useTopics.createTopic with the selected type and the speaker identity", async () => {
    const onClose = jest.fn();
    render(<DelphiTopicModal {...baseProps} onClose={onClose} />);

    fireEvent.change(screen.getByLabelText("Your topic"), { target: { value: "  AI safety  " } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add to the board" }));
    });

    expect(mockCreateTopic).toHaveBeenCalledWith({
      type: "statement",
      title: "AI safety",
      podcastId: "pod-1",
      speakerXHandle: "@demis",
      speakerProfileId: "profile-1",
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("keeps the old dialog's rule that a question ends with a question mark", async () => {
    render(<DelphiTopicModal {...baseProps} />);

    fireEvent.click(screen.getByRole("radio", { name: "Question" }));
    fireEvent.change(screen.getByLabelText("Your question"), {
      target: { value: "What changed your mind" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add to the board" }));
    });

    expect(mockCreateTopic).not.toHaveBeenCalled();
    expect(screen.getByText("Questions end with a question mark.")).toBeInTheDocument();
  });

  it("asks for sign-in instead of submitting when the fan is signed out", async () => {
    mockUseAuthState.mockReturnValue({ userSignedIn: false, userInfo: null });
    const onAuthRequired = jest.fn();
    render(<DelphiTopicModal {...baseProps} onAuthRequired={onAuthRequired} />);

    fireEvent.change(screen.getByLabelText("Your topic"), { target: { value: "AI safety" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add to the board" }));
    });

    expect(onAuthRequired).toHaveBeenCalled();
    expect(mockCreateTopic).not.toHaveBeenCalled();
  });

  it("closes on Escape", () => {
    const onClose = jest.fn();
    render(<DelphiTopicModal {...baseProps} onClose={onClose} />);

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(onClose).toHaveBeenCalled();
  });

  it("never renders a list of its own, so the section's topics query is not duplicated", () => {
    render(<DelphiTopicModal {...baseProps} />);
    expect(mockUseTopics).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }));
  });

  it("renders nothing when closed", () => {
    render(<DelphiTopicModal {...baseProps} open={false} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
