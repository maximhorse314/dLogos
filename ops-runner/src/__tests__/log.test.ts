import { log } from "../log";

describe("log", () => {
  afterEach(() => jest.restoreAllMocks());

  it("writes info to stdout", () => {
    const out = jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    const err = jest.spyOn(process.stderr, "write").mockImplementation(() => true);

    log.info("all good", { a: 1 });

    expect(out).toHaveBeenCalledTimes(1);
    expect(err).not.toHaveBeenCalled();
    expect(JSON.parse((out.mock.calls[0][0] as string).trim())).toMatchObject({
      level: "info",
      msg: "all good",
      a: 1,
    });
  });

  // PM2 routes a process's stdout/stderr into separate log files by stream, not content —
  // error/warn must go to stderr or they're invisible in the *-error-*.log files.
  it("writes error and warn to stderr, not stdout", () => {
    const out = jest.spyOn(process.stdout, "write").mockImplementation(() => true);
    const err = jest.spyOn(process.stderr, "write").mockImplementation(() => true);

    log.error("something broke", { jobId: "j1" });
    log.warn("heads up");

    expect(out).not.toHaveBeenCalled();
    expect(err).toHaveBeenCalledTimes(2);
    expect(JSON.parse((err.mock.calls[0][0] as string).trim())).toMatchObject({
      level: "error",
      msg: "something broke",
      jobId: "j1",
    });
    expect(JSON.parse((err.mock.calls[1][0] as string).trim())).toMatchObject({
      level: "warn",
      msg: "heads up",
    });
  });
});
