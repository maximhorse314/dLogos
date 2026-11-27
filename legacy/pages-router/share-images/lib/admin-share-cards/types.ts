/**
 * Types for the retired HTML share-card templates (`share_card_templates`).
 * The admin editor is gone; only the public read + render routes under
 * pages/api/v2/share-cards/templates still use these.
 *
 * DB columns are snake_case; API + UI shape is camelCase. The mapper in
 * rowMapper.ts converts between the two — types here describe the camelCase
 * shape used everywhere outside the DB.
 */

export type BindingType = "text" | "number" | "image" | "html" | "color";
export type BindingSource = "manual" | "nomination" | "podcast" | "computed";

export interface Binding {
  /** Token name as it appears in the template HTML (e.g. "guestName"). */
  token: string;
  /** Human label shown in the binding editor. */
  label: string;
  type: BindingType;
  /** Value used in thumbnail render + initial form value. */
  default?: string;
  /** "nomination" auto-fills from a picked nomination; "manual" requires admin entry. */
  source: BindingSource;
  required?: boolean;
  /** Only meaningful for type="text" / "html". */
  maxLength?: number;
}

export interface ShareCardTemplate {
  id: string;
  name: string;
  description: string | null;
  html: string;
  bindings: Binding[];
  thumbnailUrl: string | null;
  needsPodcast: boolean;
  needsGuest: boolean;
  isPublic: boolean;
  createdBy: string | null;
  createdAt: string;  // ISO 8601
  updatedAt: string;  // ISO 8601
  archivedAt: string | null;
}

/**
 * Subset of ShareCardTemplate visible to public readers.
 * Excludes audit fields (createdBy, archivedAt — always null when public).
 */
export type PublicShareCardTemplate = Omit<
  ShareCardTemplate,
  "createdBy" | "archivedAt"
>;
