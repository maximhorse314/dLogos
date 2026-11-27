// Served from legacy/to-port until /admin is ported (legacy/to-port/README.md).
export { default } from "@/legacy/to-port/api/v2/admin/podcasts/[id]/guests/[xHandle]/sponsor";

export const config = {
  api: {
    bodyParser: false, // formidable needs raw body for PUT with logo upload
  },
};
