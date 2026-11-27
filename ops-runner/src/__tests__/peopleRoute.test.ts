import express from "express";
import request from "supertest";
import peopleRoutes from "../http/routes/people";

jest.mock("../queue/jobs/personSearchAndCreate", () => ({
  personSearchAndCreateJob: { submit: jest.fn(async () => ({ jobId: "j1", deduped: false })) },
  PERSON_SEARCH_AND_CREATE_TYPE: "person-search-and-create",
}));
jest.mock("../log", () => ({ log: { error: jest.fn(), info: jest.fn(), warn: jest.fn() } }));

import { personSearchAndCreateJob } from "../queue/jobs/personSearchAndCreate";
import { log } from "../log";

function app() {
  const a = express();
  a.use(express.json());
  a.use(peopleRoutes);
  return a;
}

it("400s when query is missing", async () => {
  const res = await request(app()).post("/people/search-and-create").send({});
  expect(res.status).toBe(400);
  expect(res.body.success).toBe(false);
  expect(personSearchAndCreateJob.submit).not.toHaveBeenCalled();
});

it("400s when query is blank", async () => {
  const res = await request(app()).post("/people/search-and-create").send({ query: "   " });
  expect(res.status).toBe(400);
  expect(personSearchAndCreateJob.submit).not.toHaveBeenCalled();
});

it("submits with the normalized query as the dedupe key and returns 202", async () => {
  const res = await request(app()).post("/people/search-and-create").send({ query: "Sam Altman" });
  expect(res.status).toBe(202);
  expect(res.body.success).toBe(true);
  expect(res.body.data).toEqual({ jobId: "j1", deduped: false });
  expect(personSearchAndCreateJob.submit).toHaveBeenCalledWith({ query: "Sam Altman", force: false }, "sam altman");
});

it("passes force through when set", async () => {
  await request(app()).post("/people/search-and-create").send({ query: "Sam Altman", force: true });
  expect(personSearchAndCreateJob.submit).toHaveBeenCalledWith({ query: "Sam Altman", force: true }, "sam altman");
});

it("returns 200 when the submit is deduped", async () => {
  (personSearchAndCreateJob.submit as jest.Mock).mockResolvedValueOnce({ jobId: "j1", deduped: true });
  const res = await request(app()).post("/people/search-and-create").send({ query: "Sam Altman" });
  expect(res.status).toBe(200);
  expect(res.body.data.deduped).toBe(true);
});

it("500s and logs the error when submit throws", async () => {
  (personSearchAndCreateJob.submit as jest.Mock).mockRejectedValueOnce(new Error("queue unavailable"));
  const res = await request(app()).post("/people/search-and-create").send({ query: "Sam Altman" });
  expect(res.status).toBe(500);
  expect(res.body.error).toBe("queue unavailable");
  expect(log.error).toHaveBeenCalledWith("person-search-and-create: submit failed", {
    query: "Sam Altman",
    error: "queue unavailable",
  });
});
