/** @jest-environment node */
// The blog agent's routes: the API key, the schema, the HTML refusal's wording and the statuses.
// Their reads and writes run on PGlite through services/blog (services/__tests__/pglite/blog.pglite.ts).
import { callRoute, closeContractServer, type RouteModule } from "@/__tests__/helpers/apiRoute";
import { AppError } from "@/lib/errors";

const createPost = jest.fn();
const listPostsForAgent = jest.fn();
const getPostById = jest.fn();
const updatePost = jest.fn();
const deletePost = jest.fn();
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/services/blog", () => ({
  createPost: (...a: unknown[]) => createPost(...a),
  listPostsForAgent: (...a: unknown[]) => listPostsForAgent(...a),
  getPostById: (...a: unknown[]) => getPostById(...a),
  updatePost: (...a: unknown[]) => updatePost(...a),
  deletePost: (...a: unknown[]) => deletePost(...a),
}));

const posts = require("@/app/api/v2/blog/posts/route") as RouteModule;
const one = require("@/app/api/v2/blog/posts/[id]/route") as RouteModule;
const KEY = "blog-agent-test-key";
const ID = "00000000-0000-4000-8000-000000000001";
const ENV = process.env.BLOG_API_KEY;

let ip = 0;
async function call(route: RouteModule, method: "GET" | "POST" | "PUT" | "DELETE", path: string, opts: { key?: string | null; body?: unknown; params?: Record<string, string> } = {}) {
  const out = await callRoute(route, {
    method,
    path,
    params: opts.params,
    headers: {
      "x-forwarded-for": `10.33.0.${++ip}`,
      "user-agent": "curl/8.7.1",
      ...(opts.key === null ? {} : { "x-api-key": opts.key ?? KEY }),
      ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
    },
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });
  return { status: out.status, body: JSON.parse(out.body) };
}

beforeAll(() => {
  process.env.BLOG_API_KEY = KEY;
});
afterAll(async () => {
  if (ENV === undefined) delete process.env.BLOG_API_KEY;
  else process.env.BLOG_API_KEY = ENV;
  await closeContractServer();
});
beforeEach(() => jest.clearAllMocks());

const draft = { title: "A draft", content_html: "<p>Body.</p>", status: "draft", created_by: "agent" };

describe("/api/v2/blog/posts", () => {
  it("creates the agent's draft (201) with its key, from curl", async () => {
    createPost.mockResolvedValueOnce({ id: ID, slug: "a-draft" });
    expect(await call(posts, "POST", "/api/v2/blog/posts", { body: draft })).toMatchObject({ status: 201, body: { success: true, data: { post: { id: ID, slug: "a-draft" } } } });
    expect(createPost).toHaveBeenCalledWith({}, expect.objectContaining({ title: "A draft", status: "draft", created_by: "agent" }));
  });

  it("refuses every call without the key, or with a wrong one (S1: writes were open)", async () => {
    expect(await call(posts, "POST", "/api/v2/blog/posts", { body: draft, key: null })).toMatchObject({ status: 401, body: { success: false, error: "unauthorized" } });
    expect((await call(posts, "GET", "/api/v2/blog/posts?status=all", { key: "wrong-key-of-another-size" })).status).toBe(401);
    expect((await call(one, "DELETE", `/api/v2/blog/posts/${ID}`, { key: null, params: { id: ID } })).status).toBe(401);
    expect(createPost).not.toHaveBeenCalled();
    expect(deletePost).not.toHaveBeenCalled();
  });

  it("words an HTML refusal with each issue, and a bad body as invalid_input", async () => {
    createPost.mockRejectedValueOnce(new AppError("blog_html_disallowed", { details: { issues: ["<script> is not allowed."] } }));
    expect(await call(posts, "POST", "/api/v2/blog/posts", { body: draft })).toMatchObject({
      status: 400,
      body: { success: false, error: "blog_html_disallowed", message: "Blog HTML contains disallowed content:\n• <script> is not allowed." },
    });
    expect(await call(posts, "POST", "/api/v2/blog/posts", { body: { title: "" } })).toMatchObject({ status: 400, body: { error: "invalid_input" } });
  });

  it("lists any status for the agent", async () => {
    listPostsForAgent.mockResolvedValueOnce({ posts: [], pagination: { page: 1, per_page: 2, total_count: 0, total_pages: 0 } });
    expect(await call(posts, "GET", "/api/v2/blog/posts?status=all&per_page=2")).toMatchObject({ status: 200, body: { success: true } });
    expect(listPostsForAgent).toHaveBeenCalledWith({}, expect.objectContaining({ status: "all", per_page: 2, page: 1, sort: "newest" }));
  });
});

describe("/api/v2/blog/posts/[id]", () => {
  it("reads, edits and deletes by id", async () => {
    getPostById.mockResolvedValueOnce({ id: ID });
    expect(await call(one, "GET", `/api/v2/blog/posts/${ID}`, { params: { id: ID } })).toMatchObject({ status: 200, body: { data: { post: { id: ID } } } });
    updatePost.mockResolvedValueOnce({ id: ID, status: "published" });
    expect(await call(one, "PUT", `/api/v2/blog/posts/${ID}`, { params: { id: ID }, body: { status: "published" } })).toMatchObject({ status: 200, body: { data: { post: { status: "published" } } } });
    expect(updatePost).toHaveBeenCalledWith({}, { id: ID, changes: { status: "published" } });
    deletePost.mockResolvedValueOnce({ deleted: true });
    expect(await call(one, "DELETE", `/api/v2/blog/posts/${ID}`, { params: { id: ID } })).toMatchObject({ status: 200, body: { data: { deleted: true } } });
  });

  it("answers an unknown post 404, a taken slug 409 with its name, and a bad id 400", async () => {
    getPostById.mockRejectedValueOnce(new AppError("not_found"));
    expect((await call(one, "GET", `/api/v2/blog/posts/${ID}`, { params: { id: ID } })).status).toBe(404);
    updatePost.mockRejectedValueOnce(new AppError("conflict"));
    expect(await call(one, "PUT", `/api/v2/blog/posts/${ID}`, { params: { id: ID }, body: { slug: "taken" } })).toMatchObject({
      status: 409,
      body: { message: "Slug \"taken\" is already in use by another post." },
    });
    expect((await call(one, "GET", "/api/v2/blog/posts/nope", { params: { id: "nope" } })).status).toBe(400);
  });
});
