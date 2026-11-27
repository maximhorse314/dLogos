// Served from legacy/to-port until /admin is ported (legacy/to-port/README.md).
export { default } from "@/legacy/to-port/api/v2/add-voters";

export const config = {
  maxDuration: 120, // 2 minutes - Apify profile scraping is slow for bulk uploads
};
