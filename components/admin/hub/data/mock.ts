// components/admin/hub/data/mock.ts
//
// The phase-1 HubDataSource: in-memory, mutable, seeded from fixtures. Every
// side effect is either reflected in state (notes, uploads, overrides) or
// announced (tools) so the prototype feels real without claiming anything it
// did not do: a "Post now" here is recorded with status "mock".

import { MILESTONE_RULES, DEFAULT_MILESTONE_TEMPLATES, hydrateMilestoneVariables, rulesFor } from "@/constants/milestone_registry";
import type { MilestoneRuleKey } from "@/constants/milestone_registry";
import { milestoneRuleState } from "../logic";
import { HubAliasSchema } from "@/schemas/adminHub";
import { catalystInvitePath } from "@/lib/catalysts/paths";
import { catalystReplyDraft } from "@/lib/catalysts/copy";
import { HUB_COPY } from "../copy";
import { toolsFor } from "../sections/toolsRegistry";
import { storedImageChoices } from "../storedCards";
import type {
  HubDataSource, HubEntity, HubLink, HubManager, HubMilestoneRuleState, HubNote, HubPost, HubOverview, HubCardGallery, HubProfileView,
  HubCause, HubCauseOrganization, HubCatalyst,
} from "../types";
import type { HubFixture } from "./fixtures";
import { FIXTURE_SNAPSHOT_DATE } from "./fixtures";
import { effectivePledgeEnabled, type NominationPledgeOverride } from "@/lib/pledging/pledgeSwitch";

export interface MockHubOptions {
  fixtures: HubFixture[];
  adminEmail: string;
  announce?: (message: string) => void;
}

interface EntityState {
  fixture: HubFixture;
  gallery: HubCardGallery;
  overrides: Partial<Record<MilestoneRuleKey, { override: string | null; muted: boolean }>>;
  history: HubPost[];
  notes: HubNote[];
  links: HubLink[];
  managers: HubManager[];
  /** null = auto. Only meaningful for a "speaker" entity. */
  profileView: HubProfileView;
  /** A nomination's own causes. Starts empty: the fixtures carry no pledges, so nothing is frozen. */
  causes: HubCause[];
  /**
   * A podcast's pledging switch. On a "nomination" entity the mock reads it as that
   * nomination's SHOW switch, since mock entities do not share state.
   */
  pledgeEnabled: boolean;
  /** A nomination's own override; null = use the show. Only meaningful for a "nomination" entity. */
  pledgeOverride: NominationPledgeOverride;
  /** A nomination's invited and championing catalysts. Starts empty. */
  catalysts: HubCatalyst[];
}

/** A stand-in address for a stored image the fixture does not name. */
const mockImageUrl = (e: HubEntity, token: string) => `https://share.mock/${encodeURIComponent(e.key)}/${token}.jpg`;

/**
 * The prototype's verified directory. Illustrative rows for the mock only, so the Causes
 * section has something to pick; the live source reads the real directory.
 */
const MOCK_CAUSE_ORGANIZATIONS: HubCauseOrganization[] = [
  { id: "mock-org-1", name: "Mock Literacy Fund", website_url: "https://example.org", display_description: "Mock data: reading programs.", is_active: true, is_501c3_verified: true, total_raised_cents: 0, total_backers_count: 0 },
  { id: "mock-org-2", name: "Mock Science Trust", website_url: "https://example.org", display_description: "Mock data: research grants.", is_active: true, is_501c3_verified: true, total_raised_cents: 0, total_backers_count: 0 },
];

let idCounter = 0;
const nextId = (prefix: string) => `${prefix}-${++idCounter}`;
const tick = () => Promise.resolve();

/**
 * Marks Shared with the view `share_link_aliases`' own rule, so the mock
 * cannot disagree with live: the newest enabled admin link, else the enabled
 * automatic one. Returns copies; state keeps no `shared` of its own.
 */
function withShared(links: HubLink[]): HubLink[] {
  const enabled = links.filter((l) => !l.disabled);
  const newestAdmin = enabled
    .filter((l) => l.source === "admin")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const pick = newestAdmin ?? enabled.find((l) => l.source === "auto");
  return links.map((l) => ({ ...l, shared: !!pick && l.id === pick.id }));
}

export function createMockHubDataSource(opts: MockHubOptions): HubDataSource {
  const announce = opts.announce ?? (() => {});
  const states = new Map<string, EntityState>();
  for (const f of opts.fixtures) {
    states.set(f.entity.key, {
      fixture: f,
      gallery: { ...f.gallery, uploads: f.gallery.uploads.map((u) => ({ ...u })), overrides: { ...f.gallery.overrides } },
      overrides: {},
      history: [...f.history],
      notes: [...f.notes],
      links: [],
      managers: [],
      profileView: null,
      causes: [],
      pledgeEnabled: false,
      pledgeOverride: null,
      catalysts: [],
    });
  }
  const state = (e: HubEntity): EntityState => {
    const s = states.get(e.key);
    if (!s) throw new Error(`No mock state for ${e.key}`);
    return s;
  };

  const ruleStates = (e: HubEntity): HubMilestoneRuleState[] => {
    const s = state(e);
    return rulesFor(e.kind).map((rule) => {
      const metric = s.fixture.metrics[rule.key] ?? { current: null, fired: [] };
      const st = milestoneRuleState(rule, null, metric.current, metric.fired);
      const ov = s.overrides[rule.key];
      // A manual post from the hub announces the CURRENT figure; the auto poster (phase 3)
      // hydrates with the threshold it fired at.
      const value = st.current ?? st.firedAt ?? 0;
      const variables = hydrateMilestoneVariables(rule.key, {
        entityName: e.name,
        podcastName: e.podcast?.name,
        speakerName: e.speaker?.name ?? s.fixture.latestGuestName,
        speakerHandle: e.speaker?.xHandle ?? null,
        href: e.href,
        value,
        extras: { top3: "1. Richard Heart, 2. Lily Tang Williams, 3. Michael Saylor", showsCount: String(metric.current ?? ""), nominationsCount: String(metric.current ?? "") },
      // The hub is a preview: a rule whose metric has not been read yet still
      // renders, with the hole visible. The poster job (phase 3) omits this and
      // fails loudly instead.
      }, { allowEmpty: true });
      return {
        ruleKey: rule.key,
        label: rule.label,
        description: rule.description,
        ladder: st.ladder,
        current: st.current,
        firedAt: st.firedAt,
        firedOn: st.firedAt !== null ? metric.firedOn ?? null : null,
        firedNote: st.firedAt !== null ? metric.firedNote ?? null : null,
        nextAt: st.nextAt,
        muted: ov?.muted ?? false,
        template: DEFAULT_MILESTONE_TEMPLATES[rule.key],
        override: ov?.override ?? null,
        variables,
      };
    });
  };

  return {
    sourceLabel: `Mock data (snapshot ${FIXTURE_SNAPSHOT_DATE})`,

    async overview(e) {
      await tick();
      const s = state(e);
      const rules = ruleStates(e);
      const next = rules.map((r) => (r.nextAt !== null && r.current !== null ? { ruleKey: r.ruleKey, label: r.label, at: r.nextAt, current: r.current } : null)).find(Boolean) ?? null;
      const last = [...s.history].sort((a, b) => b.postedAt.localeCompare(a.postedAt))[0];
      const overview: HubOverview = {
        stats: s.fixture.overviewStats.map((st) => {
          if (st.id === "next") return { ...st, value: next ? `${next.label} at ${next.at.toLocaleString("en-US")} (now ${next.current.toLocaleString("en-US")})` : null };
          // No posts is an ANSWER, not a gap: "unknown" would claim the read failed.
          if (st.id === "lastPost") return { ...st, value: last ? (MILESTONE_RULES.find((r) => r.key === last.ruleKey)?.label ?? "Composer") : HUB_COPY.overview.noPostYet };
          return st;
        }),
        nextMilestone: next,
        lastPost: last ? { ruleKey: last.ruleKey, label: MILESTONE_RULES.find((r) => r.key === last.ruleKey)?.label ?? "Composer", postedAt: last.postedAt, status: last.status } : null,
        ...(e.kind === "speaker" ? { profileView: s.profileView } : {}),
        ...(e.kind === "podcast" ? { pledgeEnabled: s.pledgeEnabled } : {}),
        ...(e.kind === "nomination"
          ? {
              nominationPledging: {
                show: s.pledgeEnabled,
                // The mock stores every show's switch explicitly.
                showIsDefault: false,
                override: s.pledgeOverride,
                effective: effectivePledgeEnabled(s.pledgeEnabled, s.pledgeOverride),
              },
            }
          : {}),
      };
      return overview;
    },

    async seeding(e) { await tick(); return state(e).fixture.seeding; },

    // A fresh copy every read: returning the same object made TanStack compare a
    // mutated gallery with itself and skip the re-render (M4).
    async cards(e) {
      await tick();
      const g = state(e).gallery;
      return { ...g, uploads: g.uploads.map((u) => ({ ...u })), overrides: { ...g.overrides }, families: [...g.families] };
    },

    async saveUpload(e, slot, file) {
      await tick();
      const url = typeof URL !== "undefined" && typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : `blob:mock/${file.name}`;
      const g = state(e).gallery;
      const u = g.uploads.find((x) => x.slot === slot);
      if (u) u.imageUrl = url;
    },

    async removeUpload(e, slot) {
      await tick();
      const g = state(e).gallery;
      const u = g.uploads.find((x) => x.slot === slot);
      if (u) { u.imageUrl = null; u.carouselPosition = null; }
    },

    async saveCarousel(e, slots) {
      await tick();
      const g = state(e).gallery;
      for (const u of g.uploads) u.carouselPosition = slots.includes(u.slot) ? slots.indexOf(u.slot) + 1 : null;
    },

    async saveShareOverrides(e, overrides, persist) {
      await tick();
      if (persist) state(e).gallery.overrides = { ...overrides };
    },

    async saveProfileView(e, value) {
      await tick();
      state(e).profileView = value;
    },

    async savePledgeEnabled(e, value) {
      await tick();
      state(e).pledgeEnabled = value;
    },

    async saveNominationPledgeOverride(e, value) {
      await tick();
      if (e.kind !== "nomination") throw new Error("Only a nomination has its own pledging setting.");
      state(e).pledgeOverride = value;
    },

    // No server to draw: each stored image is the fixture's URL for its token (or a
    // stand-in address), which the section polls like the live one.
    async storedShareImages(e, theme) {
      await tick();
      const urls = state(e).fixture.storedImages ?? {};
      return storedImageChoices(e, theme).map((c) => ({ ...c, url: c.token in urls ? (urls[c.token] ?? null) : mockImageUrl(e, c.token) }));
    },

    async regenerateShareImage(e, image, theme) {
      await tick();
      const choice = storedImageChoices(e, theme).find((c) => c.image === image);
      if (!choice) throw new Error("That card isn't stored for this page.");
      return state(e).fixture.storedImages?.[choice.token] ?? mockImageUrl(e, choice.token);
    },

    async milestones(e) {
      await tick();
      const s = state(e);
      return {
        // ENABLED, so the prototype demonstrates the post controls; TEST MODE, so
        // the banner still says nothing is posted. The live source reports
        // whatever `milestone_tweet_config` says, which is off until somebody
        // turns it on.
        config: { enabled: true, testMode: true },
        rules: ruleStates(e),
        // Labelled the way the live route labels them, so the prototype and the
        // real thing agree about what a show-wide history row says.
        history: [...s.history]
          .sort((a, b) => b.postedAt.localeCompare(a.postedAt))
          .map((p) => ({ ...p, ruleLabel: p.ruleKey ? MILESTONE_RULES.find((r) => r.key === p.ruleKey)?.label ?? null : null })),
      };
    },

    async saveMilestoneOverride(e, ruleKey, patch) {
      await tick();
      const s = state(e);
      const prev = s.overrides[ruleKey] ?? { override: null, muted: false };
      s.overrides[ruleKey] = { override: patch.override === undefined ? prev.override : patch.override, muted: patch.muted ?? prev.muted };
    },

    async post(e, input) {
      await tick();
      const s = state(e);
      const post: HubPost = {
        id: nextId("mock-post"),
        ruleKey: input.ruleKey,
        ruleLabel: input.ruleKey ? MILESTONE_RULES.find((r) => r.key === input.ruleKey)?.label ?? null : null,
        content: input.text,
        cardUrl: input.cardUrl,
        postedAt: new Date().toISOString(),
        status: input.test ? "test_mode" : "mock",
        tweetUrl: null,
        isTest: input.test,
        source: "manual",
        postedBy: opts.adminEmail,
      };
      s.history.unshift(post);
      return { post, message: input.test ? HUB_COPY.compose.postedTest : HUB_COPY.compose.postedMock };
    },

    /**
     * NO-OP ANNOUNCEMENTS, deliberately. Both of these resolve a REAL post on X,
     * and the mock has no post on X to resolve — writing "sent" into the mock
     * history would teach the prototype's reader that a paste here changes
     * something, which is the one thing a prototype must not do about money or
     * about the public account. They announce what the live source would do and
     * hand back a sentence the section can show.
     */
    async markPosted(_e, postId, tweetUrl) {
      await tick();
      const message = HUB_COPY.milestones.mockMarkPosted(postId, tweetUrl);
      announce(message);
      return message;
    },

    async retryPost(_e, postId) {
      await tick();
      const message = HUB_COPY.milestones.mockRetry(postId);
      announce(message);
      return message;
    },

    async notes(e) { await tick(); return [...state(e).notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt)); },

    async addNote(e, body) {
      await tick();
      const note: HubNote = { id: nextId("mock-note"), body, authorEmail: opts.adminEmail, createdAt: new Date().toISOString() };
      state(e).notes.unshift(note);
      return note;
    },

    async links(e) { await tick(); return withShared(state(e).links); },

    /**
     * Every alias in the mock, not just this page's: the live check is against a
     * UNIQUE index across all pages, and a mock that only looked at the open page
     * would report a taken alias as free — the one answer the control exists to
     * get right.
     */
    async checkAlias(_e, alias) {
      await tick();
      const parsed = HubAliasSchema.safeParse(alias);
      if (!parsed.success) return { alias: alias.trim().toLowerCase(), available: false, reason: "format" };
      const taken = Array.from(states.values()).some((st) => st.links.some((l: HubLink) => l.alias === parsed.data));
      return { alias: parsed.data, available: !taken, reason: taken ? "taken" : null };
    },

    async createAlias(e, alias) {
      await tick();
      const parsed = HubAliasSchema.safeParse(alias);
      if (!parsed.success) throw new Error(HUB_COPY.links.badFormat);
      if (Array.from(states.values()).some((st) => st.links.some((l: HubLink) => l.alias === parsed.data))) {
        throw new Error(HUB_COPY.links.taken);
      }
      const link: HubLink = {
        id: nextId("mock-link"),
        alias: parsed.data,
        disabled: false,
        createdAt: new Date().toISOString(),
        source: "admin",
        shared: false,
      };
      state(e).links.unshift(link);
      return withShared(state(e).links).find((l) => l.id === link.id) ?? link;
    },

    async setAliasDisabled(e, alias, disabled) {
      await tick();
      const link = state(e).links.find((l) => l.alias === alias);
      if (!link) throw new Error(HUB_COPY.links.notFound);
      link.disabled = disabled;
      return withShared(state(e).links).find((l) => l.id === link.id) ?? link;
    },

    async removeAlias(e, alias) {
      await tick();
      const s = state(e);
      s.links = s.links.filter((l) => l.alias !== alias);
    },

    async managers(e) { await tick(); return [...state(e).managers]; },

    async addManager(e, email) {
      await tick();
      const s = state(e);
      const normalized = email.trim().toLowerCase();
      if (s.managers.some((m) => m.email === normalized)) throw new Error(`${normalized} already manages this podcast.`);
      s.managers.push({ id: nextId("mock-manager"), email: normalized, addedByEmail: opts.adminEmail, createdAt: new Date().toISOString() });
      return `${normalized} can now manage this podcast.`;
    },

    async removeManager(e, email) {
      await tick();
      const s = state(e);
      s.managers = s.managers.filter((m) => m.email !== email);
      return `${email} can no longer manage this podcast.`;
    },

    async spinRound(lanes) {
      await tick();
      const results = lanes.map((lane, i) => ({ lane, added: 4 - i, dropped: 2 + i, error: null, message: `Added ${4 - i} mock pairings.` }));
      const added = results.reduce((sum, r) => sum + r.added, 0);
      return { lanes: results, added, storedTotal: 120 + added };
    },

    async causes(e) {
      await tick();
      return {
        scope: e.kind === "podcast" ? "show" : "nomination",
        causes: [...state(e).causes],
        showDefaults: [],
        nominationsWithOwnCauses: 0,
        pledgeEnabled: true,
      };
    },

    async causeOrganizations() { await tick(); return [...MOCK_CAUSE_ORGANIZATIONS]; },

    async saveCause(e, input) {
      await tick();
      const s = state(e);
      const org = MOCK_CAUSE_ORGANIZATIONS.find((o) => o.id === input.organizationId);
      if (!org) throw new Error("That organization is not active and 501c3-verified, so it cannot receive pledges.");
      if (s.causes.some((c) => c.organization_id === org.id && c.position !== input.position)) {
        throw new Error("That organization is already one of this nomination's beneficiaries, in another slot.");
      }
      const now = new Date().toISOString();
      const existing = s.causes.find((c) => c.position === input.position);
      if (existing) {
        Object.assign(existing, { organization_id: org.id, organization_name_snapshot: org.name, chosen_by: input.chosenBy, updated_at: now });
        return null;
      }
      s.causes.push({
        id: nextId("mock-cause"),
        podcast_id: e.podcast?.id ?? "",
        nominee_profile_id: e.speaker?.id ?? null,
        organization_id: org.id,
        organization_name_snapshot: org.name,
        organization_ein_snapshot: null,
        set_by: null,
        set_by_role: "admin",
        position: input.position,
        chosen_by: input.chosenBy,
        created_at: now,
        updated_at: null,
        organization_eligible: true,
        freeze_active: false,
        committed_pledge_count: 0,
        pledging_closed: false,
      });
      return null;
    },

    async removeCause(e, causeId) {
      await tick();
      const s = state(e);
      s.causes = s.causes.filter((c) => c.id !== causeId);
      return "Beneficiary removed.";
    },

    async catalysts(e) {
      await tick();
      return state(e).catalysts.map((c) => ({ ...c }));
    },

    /**
     * Invites by handle, or by a post link (whose author is the path's first part): the mock
     * reads no post, so the quote is a placeholder that says so.
     */
    async inviteCatalyst(e, input) {
      await tick();
      const fromPost = input.postUrl?.match(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/);
      if (input.postUrl && !fromPost) throw new Error("That doesn't look like a link to a post on X.");
      const bare = (fromPost?.[1] ?? input.handle ?? "").replace(/^@/, "").toLowerCase();
      if (!bare) throw new Error("Paste a link to the person's post on X, or their X handle.");
      const handle = `@${bare}`;
      const s = state(e);
      const existing = s.catalysts.find((c) => c.person.handle === handle);
      const now = new Date().toISOString();
      // The same link and reply the route builds, so the mock cannot drift from it.
      const invitePath = catalystInvitePath(
        { x_handle: handle, slug: null },
        e.podcast && e.speaker ? { podcastSlug: e.podcast.slug, guestSlug: e.speaker.slug } : null,
      )!;
      const row: HubCatalyst = existing ?? {
        catalystId: nextId("mock-catalyst"),
        person: { profileId: nextId("mock-profile"), name: bare, handle, slug: null, imageUrl: null, bio: null, hasAccount: false },
        post: fromPost ? { url: input.postUrl!, text: "Mock data: the mock reads no posts.", postedAt: now } : null,
        invitedAt: now,
        claimedAt: null,
        claimSource: null,
        champion: false,
        refCode: "mock1234",
        broughtCount: 0,
        pagePath: `/c/${bare}`,
        invitePath,
      };
      if (!existing) s.catalysts.unshift(row);
      const inviteUrl = `https://dlogos.xyz${invitePath}`;
      return {
        catalystId: row.catalystId,
        created: !existing,
        newInvite: !existing,
        person: row.person,
        refCode: row.refCode ?? "mock1234",
        invitePath,
        inviteUrl,
        replyDraft: catalystReplyDraft({
          handle,
          guestName: e.speaker?.name ?? "this guest",
          podcastName: e.podcast?.name ?? "this show",
          // Mock data: a made-up count (the route refuses a nomination with no votes, so never 0).
          voteCount: 12,
          votesSinceAsked: row.post ? 0 : null,
          url: inviteUrl,
        }),
        message: existing ? "Already invited. The same link and draft." : "Invite ready.",
      };
    },

    async setCatalystChampion(e, catalystId, champion) {
      await tick();
      const row = state(e).catalysts.find((c) => c.catalystId === catalystId);
      if (!row) throw new Error("That catalyst no longer exists.");
      Object.assign(row, champion
        ? { champion: true, claimedAt: row.claimedAt ?? new Date().toISOString(), claimSource: row.claimSource ?? "admin" }
        : { champion: false, claimedAt: null, claimSource: null });
      return null;
    },

    async removeCatalyst(e, catalystId) {
      await tick();
      const s = state(e);
      s.catalysts = s.catalysts.filter((c) => c.catalystId !== catalystId);
      return null;
    },

    tools(e) {
      const tools = toolsFor(e.kind);
      return { tools, open: (id) => { const t = tools.find((x) => x.id === id); announce(HUB_COPY.tools.mockOpens(t?.label ?? id)); } };
    },
  };
}
