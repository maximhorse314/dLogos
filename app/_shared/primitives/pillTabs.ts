/**
 * THE SECTION FILTER PILLS — the one tab / filter / sort control look of a section body, first
 * drawn by "What People Are Saying" (`sections/voices`, `filters: "every"`) and shared by Topics &
 * Questions (`sections/shape`) and the nomination page's Supporters. Round pills on no track: the
 * active one is a violet tint, the rest are plain text.
 *
 * `SwapTabs` takes `PILL_TABS_LIST_CLASS` + `PILL_TAB_CLASS`; the trigger has no padding of its
 * own, so the label carries the size — `PILL_LABEL_CLASS` for words, or a round icon box (the
 * voices platform marks). `PILL_CONTROL_CLASS` is a pill that isn't a tab (the sort menu trigger).
 */

export const PILL_TABS_LIST_CLASS =
  "flex h-auto min-w-0 justify-start gap-2 overflow-x-auto rounded-none border-0 bg-transparent p-0 pb-1 text-inherit scrollbar-hide sm:flex-1 sm:flex-wrap sm:overflow-visible sm:pb-0";

export const PILL_TAB_CLASS =
  "shrink-0 rounded-full p-0 text-sm font-medium transition-colors data-[state=active]:bg-dld-violet/15 data-[state=active]:text-dld-violet data-[state=inactive]:text-gray-500 data-[state=inactive]:hover:text-gray-900 dark:data-[state=inactive]:hover:text-white";

export const PILL_LABEL_CLASS = "block whitespace-nowrap px-3 py-1.5";

/** A count after a pill's label ("Topics 4"). */
export const PILL_COUNT_CLASS = "ml-1.5 tabular-nums opacity-60";

export const PILL_CONTROL_CLASS =
  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-white/5 dark:hover:text-white";

/** The row a pill strip sits in, with its trailing control (sort, search) on the right. */
export const PILL_BAR_CLASS = "mb-6 flex items-center justify-between gap-3";
