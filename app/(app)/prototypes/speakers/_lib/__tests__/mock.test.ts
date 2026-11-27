import { MockLayerSchema, ResearchDossierSchema } from "../schema";
import { mockIntegrityIssues } from "../integrity";
import { hassabisMock } from "../../_data/mock/hassabis";
import { lebronMock } from "../../_data/mock/lebron";
import { mamdaniMock } from "../../_data/mock/mamdani";
import { muskMock } from "../../_data/mock/musk";
import { makeResearch } from "./fixtures";

const MOCKS = { hassabis: hassabisMock, mamdani: mamdaniMock, lebron: lebronMock, musk: muskMock };

describe.each(Object.entries(MOCKS))("%s mock layer", (_key, raw) => {
  // The real dossiers arrive in Task 7 (registry.test re-runs this against them). Any valid dossier
  // with two causes already checks the mock's own relationships.
  const research = ResearchDossierSchema.parse(makeResearch());

  it("parses", () => {
    expect(MockLayerSchema.safeParse(raw).success).toBe(true);
  });

  it("is internally consistent", () => {
    expect(mockIntegrityIssues(research, MockLayerSchema.parse(raw))).toEqual([]);
  });
});

it("gives every speaker a distinct cast of fictional fans", () => {
  const names = Object.values(MOCKS).flatMap((m) => m.fans.map((f) => f.name));
  expect(new Set(names).size).toBe(names.length);
});
