import { deriveNomineeXHandle } from "../deriveNomineeXHandle";

describe("deriveNomineeXHandle", () => {
  test("uses the resolved nominee's x_handle, not the slug route segment", () => {
    // Post-phase-7 the [xHandle] URL segment is the profile slug
    // ("vaclav-smil"), so formatting it would yield "@vaclav-smil" — a handle
    // that matches nothing in topics/nominations. The resolved profile wins.
    expect(
      deriveNomineeXHandle({ x_handle: "@vaclavsmil" }, "vaclav-smil")
    ).toBe("@vaclavsmil");
  });

  test("normalizes a bare nominee handle to @lowercase", () => {
    expect(deriveNomineeXHandle({ x_handle: "VaclavSmil" }, "vaclav-smil")).toBe(
      "@vaclavsmil"
    );
  });

  test("X-less nominee yields null — never fabricates a handle from the slug", () => {
    // Fabricating "@plato" from the slug would silently create a bogus
    // reserved profile via the topics speaker-sync trigger on submission.
    expect(deriveNomineeXHandle({ x_handle: null }, "plato")).toBeNull();
    expect(deriveNomineeXHandle({}, "plato")).toBeNull();
  });

  test("falls back to formatting the route segment when nominee is unavailable", () => {
    expect(deriveNomineeXHandle(null, "somehandle")).toBe("@somehandle");
    expect(deriveNomineeXHandle(undefined, "@SomeHandle")).toBe("@somehandle");
  });

  test("non-string route segment with no nominee yields null", () => {
    expect(deriveNomineeXHandle(null, undefined)).toBeNull();
    expect(deriveNomineeXHandle(null, ["a", "b"])).toBeNull();
  });
});
