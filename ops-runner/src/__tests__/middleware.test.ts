import { withMiddleware, withTiming } from "../services/llm/middleware";
import type { GenerateFn, LLMResult, Middleware } from "../services/llm/types";

const baseResult: LLMResult = { text: "hi", usage: { tokens_in: 1, tokens_out: 1 }, raw: {} };

describe("withMiddleware", () => {
  it("applies middlewares left-to-right (outermost first)", async () => {
    const order: string[] = [];
    const base: GenerateFn = async () => {
      order.push("base");
      return baseResult;
    };
    const tag = (name: string): Middleware => (next) => async (req) => {
      order.push(`before:${name}`);
      const r = await next(req);
      order.push(`after:${name}`);
      return r;
    };
    const wrapped = withMiddleware(base, [tag("a"), tag("b")]);
    await wrapped({ user: "x" });
    expect(order).toEqual(["before:a", "before:b", "base", "after:b", "after:a"]);
  });

  it("withTiming records elapsed_ms on the result stats channel", async () => {
    const base: GenerateFn = async () => baseResult;
    const wrapped = withMiddleware(base, [withTiming]);
    const r = await wrapped({ user: "x" });
    expect(typeof (r as LLMResult & { elapsed_ms?: number }).elapsed_ms).toBe("number");
  });
});
