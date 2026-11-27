# Tech debt: polls

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S2][bug] /polls show filter is hand-rolled, not the shared DropdownMenu (2026-08-11)

`legacy/pages-router/components/polls/PollsIndex.tsx`'s `ShowFilter` is a small self-contained menu
rather than `components/ui/dropdown-menu.tsx` (Radix). It was written that way after
the Radix version appeared not to open on a dev server — the trigger rendered and
carried its props, the content never mounted, on click AND keyboard.

**That diagnosis was wrong.** It reproduced with HEAD's own code and with the Radix
version removed entirely, on a machine running eleven concurrent dev servers at load
average ~15, and it does not reproduce against `next build` + `next start`. It was a
stale-bundle / hydration-bail artifact of the environment, not a fault in Radix.

The hand-rolled menu is kept because it is small, verified working against a
production build, and carries no dependency — not because Radix is suspect. If it is
ever consolidated back onto the shared primitive, **verify against a production
build, never a dev server**, which is the rule that would have saved the detour.

Related: this is the third time this session that a dev server on this box gave a
false negative (see also the EADDRINUSE port that silently served another session's
app, and g150's build-output test scanning).
