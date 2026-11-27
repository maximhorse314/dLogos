// hooks/queries/__tests__/useAdminPrompts.test.tsx
import { act, renderHook, waitFor } from "@testing-library/react";

jest.mock("@/utils/auth", () => ({ getFEAccessToken: async () => "tok" }));
jest.mock("@/components/admin/seeding/promptClient", () => ({
  fetchActivePrompts: jest.fn(),
  savePromptEdits: jest.fn(),
}));

import { fetchActivePrompts, savePromptEdits } from "@/components/admin/seeding/promptClient";
import { clearResources } from "@/components/admin/hub/data/hubResource";
import { useAdminPromptsQuery, useSavePromptMutation } from "@/hooks/queries/useAdminPrompts";

const ROW = { key: "nomination.updates", user_prompt: "old", provider: "claude" };

beforeEach(() => {
  jest.clearAllMocks();
  clearResources();
});

it("useAdminPromptsQuery indexes active prompts by key, read with the hub's token", async () => {
  (fetchActivePrompts as jest.Mock).mockResolvedValue([ROW]);
  const { result } = renderHook(() => useAdminPromptsQuery());
  await waitFor(() => expect(result.current.isLoading).toBe(false));
  expect(result.current.byKey["nomination.updates"]).toEqual(ROW);
  expect(fetchActivePrompts).toHaveBeenCalledWith("tok");
});

it("useSavePromptMutation replaces the cached row with the server's", async () => {
  (fetchActivePrompts as jest.Mock).mockResolvedValue([ROW]);
  (savePromptEdits as jest.Mock).mockResolvedValue({ ...ROW, user_prompt: "new" });
  const { result } = renderHook(() => ({ list: useAdminPromptsQuery(), save: useSavePromptMutation() }));
  await waitFor(() => expect(result.current.list.isLoading).toBe(false));
  await act(async () => {
    await result.current.save.mutateAsync({ key: ROW.key, patch: { user_prompt: "new" } });
  });
  expect(savePromptEdits).toHaveBeenCalledWith(ROW.key, { user_prompt: "new" }, "tok");
  expect(result.current.list.byKey[ROW.key].user_prompt).toBe("new");
  expect(fetchActivePrompts).toHaveBeenCalledTimes(1);
});
