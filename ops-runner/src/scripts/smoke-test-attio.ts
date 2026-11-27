/**
 * One-off, real-Attio-workspace smoke test for the base Attio service
 * (services/attio) — creates one real list, upserts one real person, and adds
 * that person to the list. Marks everything "[TEST — safe to delete]" so it's
 * easy to find and remove afterward (mirrors the Linear/Slack smoke-test
 * precedent — see docs/tech-debt.md and journal history for the convention).
 *
 * Run:
 *   ATTIO_API_KEY=... bun run src/scripts/smoke-test-attio.ts
 */
import { getAttioClient, createList, upsertPerson, addRecordToList } from "../services/attio";

async function main() {
  const deps = getAttioClient();

  const list = await createList(deps, { name: "[TEST — safe to delete] Ops Runner Smoke Test" });
  console.log("Created list:", list);

  const person = await upsertPerson(deps, {
    email: "ops-runner-smoke-test@dlogos.xyz",
    firstName: "Ops Runner",
    lastName: "Smoke Test",
  });
  console.log("Upserted person:", person);

  const entry = await addRecordToList(deps, { listId: list.id, recordId: person.recordId });
  console.log("Added to list:", entry);

  console.log("\nSmoke test passed. Delete the list + person record in Attio when done reviewing.");
}

main().catch((err) => {
  console.error("smoke test failed:", err);
  process.exit(1);
});
