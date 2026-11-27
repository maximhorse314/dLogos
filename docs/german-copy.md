# German copy

The dLogos product-copy register. "German" as in Braun, Bauhaus, and the
engineering spec, not the language. Weniger, aber besser: less, but better.

The test for every sentence: **could an engineer be held to it?** If a line
promises nothing checkable, it is decoration. Cut it or replace it with a fact.

## The five rules

1. **Mechanism over mood.** Say what the thing does, exactly. The function is
   the pitch. "Charged only if the episode happens" sells harder than any
   slogan about supporting creators, because it is a term of contract.
2. **Facts carry the feeling.** Emotion comes from *which* fact you choose, not
   from adjectives. "1,031 people asked for this conversation" is moving.
   "An incredible outpouring of community support" is noise.
3. **One idea per sentence. One term per concept.** "Pledged" is never
   "raised". "Committed" is never "escrowed". "Released to" is never "we
   donate". Once a word is chosen, it is chosen everywhere. Synonyms read as
   different features. (Same law as the codebase: one canonical source.)
4. **Numbers are numerals, with units, verifiable.** "42,300 fans", "$18,000",
   "10 open guest requests". Never "tons of", "a thriving community", "many".
   A reader who checks the math must find it correct.
5. **Scale down the words, scale up the type.** Fanfare is whitespace, motion,
   and hierarchy. Never more text. If a screen needs to feel bigger, remove
   words and enlarge what remains.

## Dos

- Address the reader as "you", present tense. "Your fans become co-creators of the show."
- State conditions with legal precision: "charged only if", "released when",
  "visible to everyone, including you".
- Let button labels name the action's result: "Enter your studio",
  "Generate transcription", "Request intro".
- Write error states as fact + next move: "Couldn't save. Try again."
- Label what is real and what is not. The demo chip, "matches are
  illustrative", "shared with consent". Honesty is part of the aesthetic.
- End welcome moments with a name, not an exclamation: "Welcome to dLogos,
  Rich."

## Don'ts

- No exclamation marks. If the sentence needs one, the sentence is weak.
- No hype adjectives: seamless, amazing, world-class, revolutionary, powerful,
  incredible, exciting. (Delete them and nothing is lost. That is the proof.)
- No filler adverbs: simply, just, easily, quickly, actually.
- No "we're excited to…", "welcome to the future of…", "your journey starts
  here". The reader's time is the thing we respect most.
- No vague plurals: "thousands of fans" when the number is known; "various
  tools" when the tools have names.
- No emoji in product copy. No rhetorical questions as headers.
- No em dashes. A period, comma, colon, or parenthesis does the job; the
  sentence usually wants to be two.
- No soft lies. "Your data is safe with us" is a mood; "The host of ⟨podcast⟩
  can see your email" is the truth, stated where it matters.

## Before → after

| Before (deleted) | After (shipped) |
|---|---|
| "One of the first 15 shows shaping how audiences fund real dialogue. This isn't a campaign you run once — it's a long game we play alongside you, and the shows in this cohort set the terms for everyone who follows." | "One of fifteen founding shows." |
| "Support your favorite podcast and help make amazing conversations happen!" | "Vote. Pledge. Charged only if the episode happens." |
| "We're thrilled to have you on board — let's get started on your journey!" | "Welcome to dLogos, Rich." |
| "Oops! Something went wrong 😞" | "Couldn't submit your vote. Try again." |
| "Join tons of other fans supporting this campaign" | "1,031 votes. 47 backers. $18,000 committed." |

## Limits

German is not cold. Warmth shows as respect for the reader's time, their
intelligence, and their money. A personal name, an exact number, an honest
condition: these are the warm moves. What the register forbids is not feeling
but *padding*.

Where it bends: legal and consent copy may run longer than five words because
precision outranks brevity; a first-run moment may take one sentence of why
("Your listeners already know who you should talk to"), but only one.

## Where this is already law

- Pledge vocabulary (spec `2026-07-29-pledge-pot-prototype-design.md`): the
  pledged/committed/released-to rules above, plus: the 5% fee is always listed
  separately, and no tax-deductibility claims, ever.
- API envelope `message` fields: user-facing, verbatim-displayable, one action
  one sentence ([api playbook](features/api/playbook.md) → API Response Format).
- The Host Studio prototype (`prototypes/host-studio/`): current reference
  implementation of this register end to end.
