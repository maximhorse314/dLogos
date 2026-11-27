// Served from legacy/to-port until /admin is ported (legacy/to-port/README.md).
export { default } from "@/legacy/to-port/api/v2/admin/pledges/organizations/[id]/image";

export const config = {
  api: {
    bodyParser: {
      // Base64 inflates by ~4/3, so the backdrop slot's 6MB file arrives as ~8MB of JSON. The limit
      // has to clear the LARGEST slot or the 6MB ceiling below is unreachable — the request would
      // die in the body parser with a 413 that says nothing about which rule refused it. The
      // per-slot `maxBytes` check is what actually enforces each ceiling.
      sizeLimit: "9mb",
    },
  },
};
