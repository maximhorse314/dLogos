// DEPRECATED (architecture v2): the Pages-tree name for the App Router's web-people search
// (`app/_shared/search/webPeople.ts`: a fetch per settled query with an abort and a session cache,
// the performed event and the search budget at the same chokepoint). No client data library. Do not
// use from app/ (import the app module). See docs/features/api/route-ledger.md.
export { useWebPeopleSearch } from "@/app/_shared/search/webPeople";
