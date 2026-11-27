// Served from legacy/to-port until /admin is ported (legacy/to-port/README.md).
export { default } from "@/legacy/to-port/api/v2/admin/speakers/[xHandle]/photo";

export const config = {
  api: { bodyParser: false },
};
