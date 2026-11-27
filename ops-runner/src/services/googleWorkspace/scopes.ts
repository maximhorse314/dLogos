// One canonical scope list for all Google tools. Adding a new tool (Sheets, Docs,
// Calendar) extends this array; nothing else in the auth core changes.
export const GOOGLE_SCOPES = ["https://www.googleapis.com/auth/drive"] as const;
