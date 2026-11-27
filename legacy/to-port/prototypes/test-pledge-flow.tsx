import { useEffect, useState } from "react";
import Link from "next/link";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { usePodcast } from "@/hooks/usePodcast";
import { UniversalShare } from "@/components/podcast/v3/universal-share/UniversalShare";

/**
 * Dev-only harness for exercising the REAL vote → pledge flow (UniversalShare →
 * StepPledge → PhaseOnePledgeFlow → Stripe) without hunting for a podcast that
 * happens to have pledging turned on.
 *
 * P5 NOTE, READ THIS BEFORE TRUSTING ANYTHING BELOW. `StepPledge` is RETIRED: UniversalShare
 * no longer has a pledge step, so forcing `pledge_enabled` here now lands on the topics and
 * questions step instead. This harness therefore no longer exercises a pledge flow at all,
 * and its FAQ still describes the PRE-D1 product (four now/later presets, an immediately
 * charged "now" portion, a fan-chosen charity) -- none of which is true any more. Whether it
 * is rewritten against the takeover or deleted is an open question for Ankit; it was left
 * alone rather than half-corrected.
 *
 * page_config.pledge_enabled is force-overridden client-side so the pledge step
 * always shows — nothing is written back to the DB.
 */
const PODCASTS = [
  { name: "The Joe Rogan Experience", slug: "the-joe-rogan-experience-684639a4" },
  { name: "Lex Fridman Podcast", slug: "lex-fridman-podcast-59df6319" },
  { name: "The Bill Simmons Podcast", slug: "the-bill-simmons-podcast-9e7c3a8d" },
  { name: "Strict Scrutiny", slug: "strict-scrutiny-40e24879" },
  { name: "Huberman Lab", slug: "huberman-lab-94fc914a" },
  { name: "Modern Wisdom", slug: "modern-wisdom-87ba05d4" },
  { name: "Dwarkesh Podcast", slug: "dwarkesh-podcast-9e1ec162" },
  { name: "The Tucker Carlson Show", slug: "the-tucker-carlson-show-9f8e7d6c" },
  { name: "Call Her Daddy", slug: "call-her-daddy-4c7b2a6f" },
];

const FAQ = [
  {
    q: "What am I actually paying for?",
    a: "A pledge is capital behind a specific guest appearing on a specific podcast. Voting is free; pledging is the costly signal. It is deliberately not a tip — part of it is conditional on the episode actually shipping.",
  },
  {
    q: "What is the “now / later” split?",
    a: "Every pledge splits in two. Four presets are available: 100% now, 20% now / 80% later (the default), 50/50, and 100% later. The “now” portion is charged the moment you confirm and is unconditional. The “later” portion is not charged — we save your card and wait.",
  },
  {
    q: "When does the “later” portion actually get charged?",
    a: "Only if the episode is verified as released within 90 days of the pledge. A dLogos admin verifies the release from the published episode URL, and only then do we charge the saved card off-session.",
  },
  {
    q: "What if the episode never happens?",
    a: "Nothing. At day 90 the conditional portion expires and your card is never charged for it. There is no refund because the money was never taken. The “now” portion stays with the beneficiary — it was never conditional.",
  },
  {
    q: "Can I cancel?",
    a: "You can cancel the later charge any time before the window closes, from your /pledges dashboard. The now portion is final at the moment of charge — the beneficiary has already been committed that money.",
  },
  {
    q: "What does dLogos take?",
    a: "5% of the pledge, with a $0.50 minimum. On a $5 pledge that's $0.50 (the minimum), on $100 it's $5.00. The fee is split proportionally across the now and later portions and is shown on the review screen before you confirm.",
  },
  {
    q: "Who receives the money?",
    a: "A verified 501(c)(3) you choose at pledge time. The org list is sourced from every.org's database of IRS-verified nonprofits — we mirror their name, description, logo and EIN. You can suggest a new org from the beneficiary picker. The beneficiary is locked once you pledge.",
  },
  {
    q: "Is my pledge tax-deductible?",
    a: "No. dLogos is a Public Benefit Corporation, not a charity. You pay dLogos; dLogos then makes a corporate charitable contribution to your chosen beneficiary. dLogos gets the deduction, not you. Same structure Humble Bundle uses.",
  },
  {
    q: "How much can I pledge?",
    a: "The default tiers are $5, $10, $25, $50, $100 and $250. A podcast can override this set per-page. $5 is the floor — below that Stripe's processing costs consume the contribution.",
  },
  {
    q: "What happens on the payment screen?",
    a: "If your split has a now portion, Stripe creates a PaymentIntent and charges it immediately. If you pick 100% later, there is nothing to charge today, so Stripe creates a SetupIntent instead — your card is saved but not billed. Either way you record consent before the card is touched.",
  },
  {
    q: "What if my card fails when the later charge runs?",
    a: "The pledge moves to a needs-action state and you get an email link to re-enter your card. You have the rest of the 90-day window to fix it; if you don't, the later portion is treated as expired. Stripe's Card Updater quietly handles most expirations before it gets that far.",
  },
  {
    q: "How does the money physically reach the charity?",
    a: "No Stripe Connect, no escrow. Your card is charged into dLogos's own Stripe balance, that moves to our bank account, and our admin team sends ACH batches (or checks) to the charity — weekly for now portions, right after verification for later portions. Each disbursement is recorded with its reference number and shows on your /pledges page.",
  },
];

export default function TestPledgeFlowPage() {
  const flagValue = useFeatureFlagEnabled("prototype-features");
  const [isProduction, setIsProduction] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setIsProduction(window.location.hostname === "dlogos.xyz");
    }
  }, []);

  const [selectedSlug, setSelectedSlug] = useState("");
  const [modalOpen, setModalOpen] = useState(false);

  const { podcast, isLoading } = usePodcast(selectedSlug);

  if (isProduction && flagValue === undefined) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
      </div>
    );
  }
  if (isProduction && flagValue === false) {
    return null;
  }

  const basePageConfig = podcast?.page_config;
  const pledgeReadyPodcast = podcast
    ? {
        ...podcast,
        page_config: {
          hero: basePageConfig?.hero ?? {
            show_stats: true,
            show_top_nominees: true,
            show_activity_feed: true,
          },
          sections: basePageConfig?.sections ?? [],
          ...basePageConfig,
          pledge_enabled: true,
          pledge_amounts: basePageConfig?.pledge_amounts ?? [500, 1000, 2500, 5000, 10000, 25000],
        },
      }
    : undefined;

  return (
    <div className="min-h-screen px-4 py-10">
      <div className="mx-auto max-w-5xl">
        <div className="mb-8 flex items-center justify-between">
          <Link href="/prototypes">
            <Button variant="ghost" className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Back to Prototypes
            </Button>
          </Link>
          <Badge
            variant="outline"
            className="border-purple-300 bg-purple-100 text-purple-800 dark:border-purple-600 dark:bg-purple-900 dark:text-purple-200"
          >
            🧪 Dev harness
          </Badge>
        </div>

        <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Pledge Prototype</h1>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
              Pick a podcast to open the real vote → pledge → rally flow. Pledging is force-enabled for the prototype —
              nothing is written to the DB. Completing a Stripe payment requires being signed in on this browser.
            </p>

            <div className="mt-6 grid gap-2 sm:grid-cols-2">
              {PODCASTS.map((entry) => {
                const isSelected = selectedSlug === entry.slug;
                return (
                  <Button
                    key={entry.slug}
                    variant="outline"
                    className="h-auto justify-start whitespace-normal px-4 py-3 text-left"
                    onClick={() => {
                      setSelectedSlug(entry.slug);
                      setModalOpen(true);
                    }}
                  >
                    {isSelected && isLoading && <Loader2 className="mr-2 h-4 w-4 shrink-0 animate-spin" />}
                    {entry.name}
                  </Button>
                );
              })}
            </div>
          </div>

          <aside>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              How pledging works
            </h2>
            <Accordion type="single" collapsible className="mt-3">
              {FAQ.map((item) => (
                <AccordionItem key={item.q} value={item.q}>
                  <AccordionTrigger className="py-3 text-left text-sm font-medium hover:no-underline">
                    {item.q}
                  </AccordionTrigger>
                  <AccordionContent className="text-sm leading-relaxed text-gray-600 dark:text-gray-400">
                    {item.a}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </aside>
        </div>
      </div>

      {pledgeReadyPodcast && (
        <UniversalShare isOpen={modalOpen} onClose={() => setModalOpen(false)} podcast={pledgeReadyPodcast} />
      )}
    </div>
  );
}
