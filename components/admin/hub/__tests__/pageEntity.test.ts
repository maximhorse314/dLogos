// components/admin/hub/__tests__/pageEntity.test.ts
import { nominationHubEntity, podcastHubEntity, speakerHubEntity } from "@/components/admin/hub/pageEntity";

const PODCAST_ID = "23bc333e-295a-48d9-b873-0e3d5e882f95";
const PROFILE_ID = "803f38fc-96ed-40e4-bcb8-17326a90637f";
const podcast = { id: PODCAST_ID, slug: "jre", name: "The Joe Rogan Experience", imageUrl: "https://cdn/jre.jpg" };
const speaker = { id: PROFILE_ID, slug: "michael-saylor", name: "Michael Saylor", xHandle: "@saylor", imageUrl: "https://cdn/s.jpg" };

describe("pageEntity", () => {
  it("builds a podcast entity keyed on the podcast id", () => {
    const e = podcastHubEntity(podcast)!;
    expect(e.kind).toBe("podcast");
    expect(e.key).toBe(PODCAST_ID);
    expect(e.href).toMatch(/\/podcasts\/jre$/);
    expect(e.podcast).toEqual(podcast);
    expect(e.speaker).toBeUndefined();
  });

  it("builds a speaker entity slug-first, so an X-less speaker still links", () => {
    expect(speakerHubEntity({ ...speaker, xHandle: null })!.href).toMatch(/michael-saylor$/);
    expect(speakerHubEntity({ ...speaker, slug: null })!.href).toMatch(/saylor$/);
  });

  it("builds a nomination entity with the composite key both refs", () => {
    const e = nominationHubEntity(podcast, speaker)!;
    expect(e.key).toBe(`${PODCAST_ID}:${PROFILE_ID}`);
    expect(e.name).toBe("Michael Saylor on The Joe Rogan Experience");
    expect(e.href).toContain("/podcasts/jre/guests/michael-saylor");
    expect(e.podcast?.id).toBe(PODCAST_ID);
    expect(e.speaker?.id).toBe(PROFILE_ID);
  });

  it("falls back to the handle segment when the nominee has no slug", () => {
    expect(nominationHubEntity(podcast, { ...speaker, slug: null })!.href).toContain("/guests/saylor");
  });

  // Every hub route addresses an entity by uuid. A ref that cannot be built is
  // null so the page renders NO hub button, rather than one whose every read 400s.
  it("returns null when an id is missing", () => {
    expect(podcastHubEntity({ ...podcast, id: "" })).toBeNull();
    expect(speakerHubEntity({ ...speaker, id: null })).toBeNull();
    expect(nominationHubEntity(podcast, { ...speaker, id: null })).toBeNull();
    expect(nominationHubEntity({ ...podcast, id: "" }, speaker)).toBeNull();
  });

  it("returns null when a name is missing — the shell titles itself with it", () => {
    expect(podcastHubEntity({ ...podcast, name: "  " })).toBeNull();
    expect(speakerHubEntity({ ...speaker, name: "" })).toBeNull();
  });
});
