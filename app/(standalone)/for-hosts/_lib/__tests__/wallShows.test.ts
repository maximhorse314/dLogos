import fs from "fs";
import path from "path";
import { WALL_SHOWS } from "../wallShows";
import { WALL_SIZE } from "../content";

describe("WALL_SHOWS, the committed wall snapshot", () => {
  it("fills every tile but yours", () => {
    expect(WALL_SHOWS).toHaveLength(WALL_SIZE - 1);
  });

  it("names each show once", () => {
    expect(new Set(WALL_SHOWS.map((show) => show.id)).size).toBe(WALL_SHOWS.length);
    expect(WALL_SHOWS.filter((show) => !show.name.trim())).toEqual([]);
  });

  it("points only at covers committed under public/, so no tile is a hole", () => {
    const missing = WALL_SHOWS.flatMap((show) => [show.image, show.imageSmall]).filter(
      (src) => !src.startsWith("/podcasters/wall/") || !fs.existsSync(path.join(process.cwd(), "public", src)),
    );
    expect(missing).toEqual([]);
  });
});
