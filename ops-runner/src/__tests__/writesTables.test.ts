import { WRITE_TABLE_POLICY } from "../services/writes/policy";
import { WRITE_TABLES } from "../services/writes/execute";

// The executor runs only on tables the policy allows, and every allowed table has its Drizzle
// table: adding a table to one without the other fails here, not at the first write.
it("the executor's tables are exactly the policy's", () => {
  expect(Object.keys(WRITE_TABLES).sort()).toEqual(Object.keys(WRITE_TABLE_POLICY).sort());
});
