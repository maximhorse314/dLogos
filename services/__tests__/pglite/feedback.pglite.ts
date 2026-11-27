// `recordFeedback` / `submitFeedback` (no attachments) against real SQL (PGlite). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { feedbacks } from "@/db/schema";
import { recordFeedback, submitFeedback } from "@/services/feedback";

test("recordFeedback inserts one row and returns its id", async () => {
  const db = await getDemoDb();
  const { id } = await recordFeedback(db, { profileId: null, rating: 3, comment: "pglite", metadata: { kind: "test" } });
  const [row] = await db.select().from(feedbacks).where(eq(feedbacks.id, id));
  assert.equal(row.rating, 3);
  assert.equal(row.comment, "pglite");
  assert.deepEqual(row.metadata, { kind: "test" });
});

test("submitFeedback without attachments stores the trimmed comment and the client IP", async () => {
  const db = await getDemoDb();
  const sender = { profileId: null, pageUrl: "https://dlogos.xyz/x", userAgent: "node", ip: "5.6.7.8, 10.0.0.1" };
  const { id, attachments } = await submitFeedback(db, { sender, rating: 5, comment: "  hello  " });
  assert.deepEqual(attachments, []);
  const [row] = await db.select().from(feedbacks).where(eq(feedbacks.id, id));
  assert.equal(row.comment, "hello");
  assert.equal((row.metadata as { ip: string }).ip, "5.6.7.8");
});
