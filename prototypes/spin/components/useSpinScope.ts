import { useQuery } from "@tanstack/react-query";
import { spinKeys } from "@/lib/queryKeys";
import type { SpinScopeData } from "./scopeLogic";

export type SpinScopeInput = { kind: "podcast"; id: string } | { kind: "speaker"; id: string };

/** A page's own Spin pool (GET /api/v2/spin/scope). Read after mount: the page paints its locked side first. */
export function useSpinScope(scope: SpinScopeInput, enabled = true) {
  return useQuery({
    queryKey: spinKeys.scope(scope.kind, scope.id),
    enabled: enabled && Boolean(scope.id),
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<SpinScopeData> => {
      const res = await fetch(`/api/v2/spin/scope?${scope.kind}=${encodeURIComponent(scope.id)}`);
      const body = (await res.json().catch(() => null)) as { success?: boolean; data?: SpinScopeData; error?: string } | null;
      if (!res.ok || !body?.success || !body.data) throw new Error(body?.error || "spin_scope_unavailable");
      return body.data;
    },
  });
}
