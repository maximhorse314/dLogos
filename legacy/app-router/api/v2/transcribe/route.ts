import handler, { config } from "./handler";
import { pagesRoute } from "@/lib/api/route";

export const { GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS } = pagesRoute(handler, config);
