import { renderHook, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import React from "react";
import { useCurrentAdminProfile } from "../useCurrentAdminProfile";

jest.mock("@/hooks/useAccessToken", () => ({
  useAccessToken: () => ({ accessToken: "token-abc" }),
}));

const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as any;
});

const wrapper: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
    {children}
  </SWRConfig>
);

it("returns the admin profile from /api/v2/admin/me", async () => {
  fetchMock.mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({
      success: true,
      data: {
        id: "admin-id",
        first_name: "Ada",
        last_name: "Lovelace",
        x_handle: "@ada",
        image_url: "https://example.com/ada.png",
      },
    }),
  });

  const { result } = renderHook(() => useCurrentAdminProfile(), { wrapper });
  await waitFor(() => expect(result.current.profile?.id).toBe("admin-id"));
  expect(result.current.profile?.firstName).toBe("Ada");
  expect(result.current.profile?.xHandle).toBe("@ada");
  expect(result.current.profile?.imageUrl).toBe("https://example.com/ada.png");
});

it("returns null profile while loading", async () => {
  fetchMock.mockReturnValue(new Promise(() => {})); // never resolves
  const { result } = renderHook(() => useCurrentAdminProfile(), { wrapper });
  expect(result.current.profile).toBeNull();
  expect(result.current.isLoading).toBe(true);
});
