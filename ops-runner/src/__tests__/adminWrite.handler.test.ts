jest.mock("../services/writes/execute", () => ({ executeOperation: jest.fn() }));
import { runAdminWriteWork } from "../queue/handlers/adminWrite";
import { executeOperation } from "../services/writes/execute";

const ops = [
  { table: "topics", action: "delete", match: { creator_id: "c" } },
  { table: "topics", action: "insert", rows: [{ a: 1 }] },
] as any;

describe("runAdminWriteWork", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns results and succeeds when all ops succeed", async () => {
    (executeOperation as jest.Mock)
      .mockResolvedValueOnce({ table: "topics", action: "delete", items_affected: 3 })
      .mockResolvedValueOnce({ table: "topics", action: "insert", items_affected: 1 });
    const out = await runAdminWriteWork({ jobId: "j1", operations: ops });
    expect(out.error).toBeUndefined();
    expect(out.result).toEqual({ results: [
      { table: "topics", action: "delete", items_affected: 3 },
      { table: "topics", action: "insert", items_affected: 1 },
    ] });
    expect(executeOperation).toHaveBeenCalledTimes(2);
  });

  it("reports failure (with all results) when an op errors", async () => {
    (executeOperation as jest.Mock)
      .mockResolvedValueOnce({ table: "topics", action: "delete", items_affected: 0, error: "boom" })
      .mockResolvedValueOnce({ table: "topics", action: "insert", items_affected: 1 });
    const out = await runAdminWriteWork({ jobId: "j1", operations: ops });
    expect(out.error).toMatch(/1 operation/i);
    expect((out.result as any).results).toHaveLength(2);
  });
});
