# Pledging Field Guide

How to test the pledging experience end to end, what to watch for while you do, and how to hand back feedback the team can act on. The goal is product feedback: does a fan understand it, trust it, and want it.

## Setup

| | |
|---|---|
| **Where** | `testnet.dlogos.xyz` (site password: `WeNeedMoreDialogue`) |
| **Test card** | `4242 4242 4242 4242`, any future expiry, any CVC, any ZIP |
| **Money safety** | Charging is switched off server-side. No card is ever charged on testnet, whatever you do. Pledge freely. |
| **Accounts** | Test signed in with your normal account AND logged out in a private window. The two paths are deliberately different. |
| **Devices** | At least one full pass on your phone. Money flows fail differently at 390px. |

The mental model you are testing against, in one sentence: **a pledge commits an amount toward making an episode happen, the card is saved but charged only if the episode is confirmed, the money is earmarked for the nomination's beneficiary minus a platform fee, and the pledger can revoke any time before confirmation.** Every piece of confusion you find is a gap between what the screen says and that sentence.

Vocabulary: **Pledge (gold)** is conditional money behind the episode. **Boost (blue)** is immediate money that promotes the nomination. They sit side by side on purpose. Whether testers can tell them apart is itself a test.

## How pledging works, end to end

**The fan's side.** A fan votes, says why, and lands on the Pledge step: pick an amount, see exactly where the money goes, save a card. Signed-in fans go straight through; an anonymous fan proves their email with a one-time code first, because a card cannot be keyed to an address nobody has shown they own. Payment confirms, the celebration fires, and the fan lands on the rally step. From then on the pledge lives at `/pledges`: one status tag, a Confirmation, and a revoke that works any time before the episode is confirmed.

The money model in four facts: the card is **saved, not charged**; it is charged **only if the episode is confirmed** before the pledge expires (90 days); the charge is **earmarked for the nomination's beneficiary** minus the dLogos platform fee; and the pledger can **revoke in full** at any point before confirmation. Boost is the sibling with the opposite deal: immediate money that promotes the nomination now.

**Where it is on.** Testnet, localhost and previews: everything on. Production: nothing (boost only) behind the `pledging-v1` flag; launch day is one PostHog toggle, no deploy, and the server kill switches independently refuse writes.

**The admin's side.**

- **Beneficiary, per nomination:** set or change it inline on the nomination page's "Where it goes" card, or in `/admin` -> Pledges -> Beneficiaries. The fan card reads "Chosen by dLogos".
- **Defaults:** a show-level default covers every nomination on a podcast, and a global default (Center for Humane Technology) covers everything else, so no nomination ever shows an empty "where it goes". The first pledge on a nomination pins whatever it resolved to as that nomination's own frozen assignment.
- **The freeze:** once a pledge is committed, the beneficiary those backers consented to is locked by the database itself. It unlocks only when every pledge on the nomination is revoked or expired AND none was ever charged; a single charged donation freezes it forever. Testnet also has an admin override toggle for demos; production ignores it structurally.
- **Close and re-open:** admin-close is revoke-all: every open pledge is canceled through the same path a fan's own revocation uses, every pledger gets one mandatory email, and new pledges are refused. With everything revoked and nothing ever charged the freeze lifts, the admin selects the new beneficiary, re-opens, and pledging resumes. This is the sanctioned wrong-beneficiary recovery, and it works in production.
- **Episode confirmed:** the admin confirmation is what arms charging. Until then every pledge is a saved card and a promise.

**The demo nomination.** Dario Amodei on All-In: `/podcasts/all-in-with-chamath-jason-sacks-friedberg-d5ca0794/guests/dario-amodei-335acb` — $540 pledged from 7 backers (one private, so the named list shows 6 of 7 and that disagreement is correct), $196 boosted, 26 votes with comments, Against Malaria Foundation as its pinned beneficiary. Its beneficiary is frozen, which is the freeze working.

## The seven journeys

### J1 — The full journey: vote into pledge

*Signed in, on a nomination you have not voted for.*

1. Find a nomination on `/explore` and press Vote.
2. Continue through the comment step into the Pledge step, then payment with the test card.
3. Watch the moment after Stripe confirms, then land on the rally step and try a share.

**Ask while they do it:**

- Before they press Pledge: "What do you think happens when you press this?"
- At the amount: "Why that number? Did the presets feel like the right choices?"
- At the card screen: "When exactly does this card get charged?" The only right answer is "only if the episode is confirmed." Anything else is a finding.
- After the celebration: "What just happened? What do you expect to happen next week?"
- On rally: "Did you want to share? What stopped you?"

### J2 — The returning voter

*Signed in, on a nomination where the rail already says "You are voter #N".*

1. Open the nomination page and press the gold Pledge button in the backing row.
2. You should see no name or email fields and no verification code, just a line naming who you are pledging as, then straight to amount and payment.

**Ask:**

- "Did the flow know who you were? At any point did it ask for something it should already know?"
- "How many steps did that feel like? How many would you tolerate?"

### J3 — The stranger with a card

*Logged out, private window. This is the person we least deserve trust from.*

1. Pledge from a nomination page without signing in: name, email, then the 6-digit code sent to that email, then payment.
2. Use a real inbox you can read. Staging mail can take a minute or two.

**Ask:**

- "Before the code arrived, did you know one was coming? Did the screen tell you why we ask?"
- "At the card screen, what were you feeling? Point at the exact thing that made you hesitate."
- "Would you put your own $25 in here today? If not, what one change would get you there?"

### J4 — Discovery: does the money read

*Any state. No pledging, just looking.*

1. Scan `/explore`, `/podcasts`, `/speakers` and the home dashboard. Cards with real pledges lead with the gold figure; hover it for top backers.
2. On a nomination page: the Pledges section, the supporters table's Pledging tab, pledge rows in the activity ticker and the live activity modal.

**Ask:**

- "Reading this card cold: what does $455 mean? Who has it, who gets it, when?"
- "Do you believe the number? What would make it feel real rather than decorative?"
- "Without clicking anything, what is the difference between the gold and blue figures?"

### J5 — Living with a pledge

*Signed in, after pledging. Go to `/pledges`.*

1. Read your pledge card cold: status tag, amounts, beneficiary, expiry.
2. Open the Confirmation. Then revoke the pledge through the confirmation dialog. Then pledge again with Pledge more.

**Ask:**

- "In one sentence, what is the state of your money right now?"
- Before they click revoke: "How confident are you this will work, and that nothing was charged?" Then have them do it.
- "Is there anything on this page you expected and could not find?"

### J6 — The phone pass

*Repeat J1 and J5 on a phone or a 390px window.*

Watch for: anything clipped or overlapping, the celebration fitting the screen, the payment form reachable above the keyboard, tap targets on the (i) rings and tabs.

### J7 — The admin pass

*Admins only (@dlogos.xyz account).*

1. On a nomination with no pledges: use the inline Set beneficiary slot on the Pledges section, pick an org, watch the card update in place.
2. On the Dario/All-In demo: confirm the control renders frozen with its reason (7 committed pledges name AMF).
3. In `/admin` -> Pledges: find the Beneficiaries pane, the global default line, and the Settings toggles.

**Ask:**

- "Without reading anything else, why can this one not be changed?"
- "Which of these controls would you be afraid to press, and what would make you confident?"

## Sharp questions, by what they measure

Use these verbatim. They are phrased to avoid leading, and each one has a specific failure it detects.

**Comprehension, the one that matters most.** A single tester answering any of these wrong outranks ten opinions about colors. This product is a promise about money; the promise has to survive a skim.

- "When exactly does your card get charged?"
- "What happens if the episode never happens?"
- "Where does the money go, and who decided that?"
- "What is the difference between Pledge and Boost?"

**Trust.**

- "Point at the exact line that made you hesitate."
- "What here feels like a real financial product, and what feels like a demo?"
- "If your card were charged wrongly, what would you do? Can you find that answer on the screen?"

**Friction.**

- "Which sentence did you read twice?"
- "Where did you slow down, and what were you looking for?"
- "Which step would you delete?"

**Motivation.**

- "What would make you pledge $50 instead of $10?"
- "Who is this for? Describe the person who does this."
- "After pledging, what did you want to do next, and did the product offer it?"

## How to run a session and capture what happened

- **Watch first, ask after.** Let the tester narrate out loud while they go. Do not rescue them when they stall; where they stall is the finding.
- **Never lead.** "Was that confusing?" teaches them to say yes. Ask "what just happened?" and let the gap show itself.
- **Capture quotes verbatim.** "Wait, am I paying now?" is evidence. "User was confused about billing" is a paraphrase that loses the moment.
- **Quote the exact copy string.** The words on screen are the product here; the whole system speaks in careful, legally honest sentences. If a sentence confused someone, we need the sentence, not the vicinity.
- **One issue per report.** A message with five problems gets triaged as one.
- **Expected vs actual, always.** "I expected the code screen to say an email was coming; instead the field just appeared" is actionable. "OTP is weird" is not.
- **Screenshot + URL + device + auth state.** Signed in and logged out are different products right now, and mobile is a third.
- **Write it down within minutes.** First-impression detail decays fast, and first impressions are most of what we are buying with this round.
- **Separate taste from failure.** "I would not phrase it this way" and "I misunderstood what I was agreeing to" are different classes; label them honestly.

### Severity, so triage is instant

| Tag | Means | Example |
|---|---|---|
| Blocker | Could not complete the journey, or misunderstood the money | "I thought I was charged today" |
| Friction | Completed it, but slowed, reread, or hesitated | Reread the fee line three times |
| Polish | Worked and read fine, looked off | Badge wraps at 390px |
| Idea | A want, not a wound | "I wish I could pledge monthly" |

### Paste this per finding

```
Journey: J2 (returning voter)     Device: iPhone 15 / desktop 1440
Auth: signed in / logged out      Severity: Blocker / Friction / Polish / Idea

What I did:
What I expected:
What happened (screenshot + URL):
Exact quote or copy string:
The one change I would make:
```

## Known on testnet, do not report

Charging is off by design, so no pledge ever reaches "Charged". Monthly cadence shows as coming soon. Some supporters and pledges are seeded demo data, so a few names repeat and some figures are synthetic. Emails from staging can lag by a minute or two. Production shows no pledging at all; that is a feature flag, not a bug. The freeze-lift, re-open and override behaviors ship with the current PR: until it merges and deploys, testnet's beneficiary freeze is absolute.

Everything else is fair game. The sharpest feedback this round can produce is a quote from someone who got the money model wrong, attached to the exact sentence that let them get it wrong.
