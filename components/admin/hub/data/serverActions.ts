// components/admin/hub/data/serverActions.ts
//
// The live hub's Server Actions, as one object the source reads through (`HubServerActions` in
// ./live). Every hub read and write the source makes is one of these (custom images go straight to
// Storage through a signed upload the actions mint and confirm).
// Tests hand the source fakes through `LiveHubOptions.actions` instead.

import {
  addHubManagerAction,
  clearHubImageAction,
  confirmHubImageAction,
  prepareHubImageAction,
  addHubNoteAction,
  checkHubAliasAction,
  createHubAliasAction,
  generateSpinPairingsAction,
  hubCardsAction,
  hubLinksAction,
  hubManagersAction,
  hubNotesAction,
  hubOverviewAction,
  hubSeedingAction,
  removeHubAliasAction,
  removeHubManagerAction,
  saveHubCarouselAction,
  saveHubShareOverridesAction,
  setHubAliasDisabledAction,
} from "@/app/_shared/admin/hubActions";
import {
  hubMilestonesAction,
  markHubPostPostedAction,
  retryHubPostAction,
  saveMilestoneOverrideAction,
  submitHubPostAction,
} from "@/app/_shared/admin/milestoneActions";
import { manageJobStatusesAction, submitManageSaveAction } from "@/app/_shared/admin/seedingActions";
import {
  hubCauseOrganizationsAction,
  hubCausesAction,
  removeHubCauseAction,
  saveHubCauseAction,
  saveNominationPledgeOverrideAction,
} from "@/app/_shared/admin/pledgeHubActions";
import { hubCatalystsAction, inviteCatalystAction, removeCatalystAction, setCatalystChampionAction } from "@/app/_shared/admin/catalystActions";
import type { HubServerActions } from "./live";

export const HUB_SERVER_ACTIONS: HubServerActions = {
  overview: hubOverviewAction,
  seeding: hubSeedingAction,
  cards: hubCardsAction,
  saveCarousel: saveHubCarouselAction,
  saveShareOverrides: saveHubShareOverridesAction,
  milestones: hubMilestonesAction,
  saveMilestoneOverride: saveMilestoneOverrideAction,
  post: submitHubPostAction,
  markPosted: markHubPostPostedAction,
  retryPost: retryHubPostAction,
  notes: hubNotesAction,
  addNote: addHubNoteAction,
  links: hubLinksAction,
  checkAlias: checkHubAliasAction,
  createAlias: createHubAliasAction,
  setAliasDisabled: setHubAliasDisabledAction,
  removeAlias: removeHubAliasAction,
  managers: hubManagersAction,
  addManager: addHubManagerAction,
  removeManager: removeHubManagerAction,
  manageSave: submitManageSaveAction,
  manageStatuses: manageJobStatusesAction,
  spinRound: generateSpinPairingsAction,
  saveNominationPledgeOverride: saveNominationPledgeOverrideAction,
  causes: hubCausesAction,
  causeOrganizations: hubCauseOrganizationsAction,
  saveCause: saveHubCauseAction,
  removeCause: removeHubCauseAction,
  catalysts: hubCatalystsAction,
  inviteCatalyst: inviteCatalystAction,
  setCatalystChampion: setCatalystChampionAction,
  removeCatalyst: removeCatalystAction,
  prepareImage: prepareHubImageAction,
  confirmImage: confirmHubImageAction,
  clearImage: clearHubImageAction,
};
