// Served from legacy/to-port until /admin is ported (legacy/to-port/README.md).
export { default } from "@/legacy/to-port/api/v2/blog/upload";

export const config = {
  api: {
    // We read the stream ourselves: the raw path is binary, and the byte cap has
    // to be enforced as bytes arrive rather than after a body is fully buffered.
    bodyParser: false,
  },
};
