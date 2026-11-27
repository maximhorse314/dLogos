// ops-runner's one door to the app's database layer: the same Drizzle client and `Db` type the
// Next app's services take. Services are imported straight from `@/services/<feature>`; only the
// connection comes through here, so a test or a future pool swap changes one file.
export { getDb, type Db } from "@/db/client";
