/** @jest-environment node */
const Client = jest.fn();
jest.mock("@elastic/elasticsearch", () => ({ Client: function (config: unknown) { return Client(config) ?? { config }; } }));

const demo = jest.fn(() => false);
jest.mock("@/mocks/demo/flags", () => ({ isDemoMode: () => demo() }));

function load(): typeof import("@/services/elasticsearchClient") {
  let mod: typeof import("@/services/elasticsearchClient") | undefined;
  jest.isolateModules(() => {
    mod = jest.requireActual<typeof import("@/services/elasticsearchClient")>("@/services/elasticsearchClient");
  });
  return mod!;
}

beforeEach(() => {
  jest.clearAllMocks();
  demo.mockReturnValue(false);
});

describe("services/elasticsearchClient getElasticsearchClient", () => {
  it("builds one client per instance, with compression and the API key", async () => {
    process.env.ELASTICSEARCH_API_KEY = "key";
    const { getElasticsearchClient } = load();

    const first = await getElasticsearchClient();
    expect(await getElasticsearchClient()).toBe(first);
    expect(Client).toHaveBeenCalledTimes(1);
    expect(Client).toHaveBeenCalledWith(expect.objectContaining({ compression: true, auth: { apiKey: "key" } }));
    delete process.env.ELASTICSEARCH_API_KEY;
  });

  it("never builds a real client in demo mode", async () => {
    demo.mockReturnValue(true);
    const { getElasticsearchClient } = load();

    expect(await getElasticsearchClient()).toBeNull();
    expect(Client).not.toHaveBeenCalled();
  });

  it("answers null when construction fails, logging once", async () => {
    const errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    Client.mockImplementation(() => {
      throw new Error("bad node");
    });
    const { getElasticsearchClient } = load();

    expect(await getElasticsearchClient()).toBeNull();
    expect(await getElasticsearchClient()).toBeNull();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    errorSpy.mockRestore();
    Client.mockReset();
  });
});
