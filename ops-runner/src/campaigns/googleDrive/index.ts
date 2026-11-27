import { ensureFolderPath, findFolder, createFolder } from "../../services/googleDrive";
import type { DriveDeps, DriveFile } from "../../services/googleDrive";
import { log } from "../../log";
import type { CampaignVars } from "../types";

// Fixed per the campaign-ops spec; not registry-driven since it's a flat, unchanging set.
const SUBFOLDER_NAMES = [
  "Default Templates",
  "Memes",
  "Fan Quotes",
  "Fan Videos",
  "Milestones",
  "Key Catalysts",
  "Boosting",
] as const;

export type CampaignSubfolderName = (typeof SUBFOLDER_NAMES)[number];

export interface BuiltDriveCampaignFolders {
  campaignFolderId: string;
  campaignFolderUrl: string;
  subfolders: Record<CampaignSubfolderName, DriveFile>;
}

async function ensureChildFolder(deps: DriveDeps, name: string, parentId: string): Promise<DriveFile> {
  const existing = await findFolder(deps, name, parentId);
  return existing ?? (await createFolder(deps, name, parentId));
}

/**
 * Create (or find, idempotently) the campaign's Drive folder tree directly under the
 * Shared Drive root: <Campaign Name> with its 7 fixed subfolders. Mirrors
 * buildLinearCampaignFromTemplate/buildSlackCampaignChannel's shape — one entry point
 * per integration, reading the same CampaignVars. Re-running for the same campaign name
 * creates nothing new.
 */
export async function buildDriveCampaignFolders(
  deps: DriveDeps,
  vars: CampaignVars
): Promise<BuiltDriveCampaignFolders> {
  const campaignFolderId = await ensureFolderPath(deps, vars.campaignName);

  const subfolders = {} as Record<CampaignSubfolderName, DriveFile>;
  for (const name of SUBFOLDER_NAMES) {
    subfolders[name] = await ensureChildFolder(deps, name, campaignFolderId);
  }

  log.info("drive campaign folders built", { campaignFolderId, campaignName: vars.campaignName });

  return {
    campaignFolderId,
    campaignFolderUrl: `https://drive.google.com/drive/folders/${campaignFolderId}`,
    subfolders,
  };
}
