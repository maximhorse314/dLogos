# Product design tips: money, cause, and trust surfaces

Extracted from a research pass over the best cause/giving/crowdfunding products (charity:water, Kickstarter, every.org, GoFundMe, Watsi, GiveDirectly), run 2026-08-18 while designing the pledge card. These are compositional rules, not taste: each one names the product that teaches it. Reuse them whenever a surface asks someone for money or asks them to trust where it goes.

## The lessons

### 1. Type never sits on imagery (charity:water)

The best nonprofit design in the world puts copy on clean ground beside or below imagery, never over it. Scrims, blurs and text-shadows are patches for a composition problem; the fix is structural. Cause imagery lives in its own window; every sentence lives on paper. Corollary: if a design needs a scrim system to stay legible, the layout is fighting itself.

### 2. Trust is a quiet layered line, not a badge parade (charity:water)

Nonprofit legitimacy reads as a small, calm row: "Registered 501(c)(3)", the EIN visible, any verification mark small. Stating the boring legal facts plainly outperforms decoration. Trust copy whispers; only the money speaks at display scale.

### 3. The stat column has a canonical order (Kickstarter)

Media on one side, a stat column on the other, and the column's order is fixed because it is the order that converts: the raised amount dominates, the goal sits beneath it, backers appear as social proof, the action button closes at the foot. Do not reorder it for variety. Progress belongs directly under the raised amount (GoFundMe agrees), and supporter proof belongs near the action, not far from it.

### 4. Identity is a logo on a plate straddling the seam (every.org)

An organization's identity is its mark on a clean plate overlapping the edge between imagery and content, with the curated description below and the EIN as the verification anchor. The logo is a separate object from any backdrop imagery; never ask one image to be both mood and identity. Always design the degradations: no logo becomes an initials plate; no backdrop becomes a painted gradient. The composition must survive both.

### 5. Social proof is people plus recency (GoFundMe, Kickstarter)

Supporters render as faces and names with amounts, and recency does real work: a rotating "recent supporter" line makes money feel alive. In dLogos vocabulary: fans are teal hexagons, money wears its own ink (gold pledge, blue boost), and a private backer is counted but never named, with the disagreement stated as correct.

## The meta-lesson

Research the references before designing the surface. The first pledge-card attempt engineered scrim systems to force legibility onto a full-bleed photo; twenty minutes of looking at charity:water dissolved the problem by moving the type off the image entirely. When a composition needs engineering to work, check whether the products that own this category ever compose it that way at all.

## House rules these lessons compose with

- Gold is pledge, blue is boost, teal hexagons are fans. One color language, learned once.
- Copy register per `docs/german-copy.md`: mechanism over mood, no em dashes, no exclamation marks; fanfare is whitespace, motion and hierarchy, never more text.
- The charge condition is one canonical sentence interpolated from one constant; surfaces never paraphrase it.
- Hidden at zero: no money figure renders as "$0"; absence of data is absence of the element.

Reference implementation: `prototypes/pledge-card-epic.html` (the "Proposed" section).
