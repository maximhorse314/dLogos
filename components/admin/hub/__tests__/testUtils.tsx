// components/admin/hub/__tests__/testUtils.tsx
import React from "react";
import { act, render, type RenderOptions } from "@testing-library/react";
import { HubDataSourceProvider } from "@/components/admin/hub/HubDataSourceContext";
import { clearResources } from "@/components/admin/hub/data/hubResource";
import { HubDraftProvider } from "@/components/admin/hub/HubDraftContext";
import { HubFlowGuardProvider } from "@/components/admin/hub/HubFlowGuardContext";
import { createMockHubDataSource } from "@/components/admin/hub/data/mock";
import { HUB_FIXTURES, fixtureFor } from "@/components/admin/hub/data/fixtures";
import type { HubDataSource, HubEntityKind, HubViewer } from "@/components/admin/hub/types";

/**
 * Renders a hub section over the mock source, inside an awaited `act` (React 19 retries a render
 * that suspended on a hub read only there), with a fresh read cache.
 */
export async function renderWithHub(
  ui: React.ReactElement,
  opts: { kind?: HubEntityKind; announce?: (m: string) => void; source?: HubDataSource; viewer?: HubViewer } & RenderOptions = {},
) {
  const { kind = "nomination", announce, source, viewer, ...rest } = opts;
  const src = source ?? createMockHubDataSource({ fixtures: HUB_FIXTURES, adminEmail: "ankit@dlogos.xyz", announce });
  const entity = fixtureFor(kind).entity;
  clearResources();
  let utils!: ReturnType<typeof render>;
  await act(async () => {
    utils = render(
    <><HubDataSourceProvider source={src} entity={entity} viewer={viewer}>
        <HubDraftProvider>
          <HubFlowGuardProvider>{ui}</HubFlowGuardProvider>
        </HubDraftProvider>
      </HubDataSourceProvider>
    </>,
    rest,
  );
  });
  return { ...utils, source: src, entity };
}
