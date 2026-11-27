import type { NominationCatalyst } from "@/hooks/useNominationCatalysts";
import { championFaces } from "../championedBy";

/**
 * The "Championed by" row under the hero names only champions (claimed, or marked by
 * ops as backing it; both set `supported`) and only those with a face: an empty circle
 * would read as a broken image. The "+N" counts the other champions.
 */
const catalyst = (i: number, over: Partial<NominationCatalyst> = {}): NominationCatalyst =>
  ({
    id: `c-${i}`,
    podcast_id: "pod",
    x_handle: "@saylor",
    name: `Person ${i}`,
    image_url: `https://pbs.twimg.com/profile_images/${i}.jpg`,
    social_url: null,
    social_links: [],
    descriptor: `Role ${i}`,
    comment: `First sentence ${i}. Second sentence.`,
    supported: true,
    support_proof_url: null,
    rally_count: 0,
    display_order: i,
    created_at: "2026-10-01T00:00:00.000Z",
    catalyst_path: `/c/person${i}`,
    ...over,
  }) as NominationCatalyst;

describe("championFaces", () => {
  it("names only champions, never a researched catalyst who said nothing", () => {
    const { faces, more } = championFaces([catalyst(1, { supported: false }), catalyst(2), catalyst(3, { supported: false })]);
    expect(faces.map((f) => f.id)).toEqual(["c-2"]);
    expect(more).toBe(0);
  });

  it("skips champions without a photo or a name, and counts them in +N", () => {
    const { faces, more } = championFaces([catalyst(1, { image_url: null }), catalyst(2), catalyst(3, { name: " " })]);
    expect(faces.map((f) => f.id)).toEqual(["c-2"]);
    expect(more).toBe(2);
  });

  it("shows at most five faces and counts the other champions", () => {
    const list = Array.from({ length: 7 }, (_, i) => catalyst(i + 1));
    const { faces, more } = championFaces(list);
    expect(faces).toHaveLength(5);
    expect(more).toBe(2);
  });

  it("links each face to the champion's catalyst page", () => {
    const [face] = championFaces([catalyst(1)]).faces;
    expect(face.href).toBe("/c/person1");
    expect(championFaces([catalyst(2, { catalyst_path: null })]).faces[0].href).toBeNull();
  });

  it("renders the photo as stored and keeps only the first sentence of the why", () => {
    const [face] = championFaces([catalyst(1)]).faces;
    expect(face.imageUrl).toBe("https://pbs.twimg.com/profile_images/1.jpg");
    expect(face.why).toBe("First sentence 1.");
    expect(face.descriptor).toBe("Role 1");
  });

  it("caps a long why at 140 characters", () => {
    const [face] = championFaces([catalyst(1, { comment: "x".repeat(400) })]).faces;
    expect(face.why!.length).toBeLessThanOrEqual(140);
  });

  it("returns nothing for no catalysts", () => {
    expect(championFaces([])).toEqual({ faces: [], more: 0 });
  });
});
