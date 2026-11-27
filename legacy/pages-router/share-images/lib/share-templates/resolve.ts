import {
  fromShareParamCode,
  isShareParamCode,
  isShareParamHash,
  isCustomSlotCode,
  customSlotFromCode,
} from "../../../../../lib/share-templates/config";
import type { ResolvedShareParam, CustomSlotCode } from "../../../../../lib/share-templates/types";

/**
 * Decode a `?t=` value into a discriminated union the rest of the app can
 * pattern-match on. Returns null if the param isn't a known code, custom
 * slot, or content hash.
 */
export function resolveShareParam(param: string): ResolvedShareParam | null {
  if (isCustomSlotCode(param)) {
    const slot = customSlotFromCode(param);
    if (slot === null) return null;
    return { type: "custom", slot, code: param as CustomSlotCode };
  }
  if (isShareParamCode(param)) {
    const decoded = fromShareParamCode(param);
    if (!decoded) return null;
    return { type: "code", templateId: decoded.templateId, toneId: decoded.toneId, code: param };
  }
  if (isShareParamHash(param)) {
    return { type: "hash", hash: param };
  }
  return null;
}
