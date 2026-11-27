/**
 * The page's answer for its URL's pair, handed to the picker's reads (`islands/PickerAnswer.tsx`,
 * `PublishPickerAnswer`): under the keys `PickerStage` asks by, so no Server Action asks it again.
 * The reads are the real module (shared by every test here), so each test names its own slugs.
 */
import { render } from "@testing-library/react";
import * as reads from "../islands/pickerReads";
import { PublishPickerAnswer } from "../islands/PickerAnswer";
import type { Mark, PickerPair } from "../islands/PickerStage";

const mark = (key: string, name: string): Mark => ({ key, name, src: "", initials: name.slice(0, 2).toUpperCase() });
const FACTS = { entry: { kind: "nominate" as const }, guest: null, web: null, podcast: null };

const answerOf = (speaker: Mark | null, show: Mark | null): PickerPair => ({
  marks: { speaker, show },
  payoff: null,
  fans: [],
  pledgeOffered: false,
  railFacts: FACTS,
});

const valueAt = (key: string) => reads.valueOf(reads.peek(key));

describe("PublishPickerAnswer", () => {
  it("a whole pair: seeds the pair's read and the served answer, keeping both marks under the URL's slugs", () => {
    const query = "podcast=wp-show&guest=wp-guest";
    // The answer's marks carry their own keys; the URL's slugs are what the picker recalls them by.
    const answer = answerOf(mark("wp-guest-canonical", "WP Guest"), mark("wp-show-canonical", "WP Show"));
    render(<PublishPickerAnswer pairQuery={query} guest="wp-guest" podcast="wp-show" whole answer={answer} />);

    expect(valueAt(reads.pairKey(query))).toBe(answer);
    expect(valueAt(reads.servedKey(query))).toBe(answer);
    expect(reads.recallMark("speaker", "wp-guest")).toBe(answer.marks.speaker);
    expect(reads.recallMark("show", "wp-show")).toBe(answer.marks.show);
    expect(reads.peek(reads.marksKey("wp-guest", "wp-show"))).toBeUndefined();
  });

  it("one side: seeds that side's marks read, never the pair's", () => {
    const query = "guest=os-guest";
    const answer = answerOf(mark("os-guest", "OS Guest"), null);
    render(<PublishPickerAnswer pairQuery={query} guest="os-guest" podcast={null} whole={false} answer={answer} />);

    expect(valueAt(reads.marksKey("os-guest", null))).toBe(answer.marks);
    expect(valueAt(reads.servedKey(query))).toBe(answer);
    expect(reads.peek(reads.pairKey(query))).toBeUndefined();
    expect(reads.recallMark("speaker", "os-guest")).toBe(answer.marks.speaker);
  });

  it("a podcast only: the marks read under marks::<slug>", () => {
    const query = "podcast=po-show";
    const answer = answerOf(null, mark("po-show", "PO Show"));
    render(<PublishPickerAnswer pairQuery={query} guest={null} podcast="po-show" whole={false} answer={answer} />);

    expect(reads.peek("marks::po-show")).toBe(reads.peek(reads.marksKey(null, "po-show")));
    expect(valueAt("marks::po-show")).toBe(answer.marks);
    expect(reads.recallMark("show", "po-show")).toBe(answer.marks.show);
  });

  it("a web pick (guest null): seeds the pair, keeps the show's mark, no speaker mark", () => {
    const query = "podcast=wb-show&wk=wb-person&wn=Web+Person";
    const web = mark("web:wb-person", "Web Person");
    const answer = answerOf(web, mark("wb-show", "WB Show"));
    render(<PublishPickerAnswer pairQuery={query} guest={null} podcast="wb-show" whole answer={answer} />);

    expect(valueAt(reads.pairKey(query))).toBe(answer);
    expect(valueAt(reads.servedKey(query))).toBe(answer);
    expect(reads.recallMark("show", "wb-show")).toBe(answer.marks.show);
    expect(reads.recallMark("speaker", "web:wb-person")).toBeUndefined();
    expect(reads.recallMark("speaker", "wb-person")).toBeUndefined();
  });

  it("a null answer (the holes could not read it): only the served answer, null", () => {
    const query = "podcast=nl-show&guest=nl-guest";
    render(<PublishPickerAnswer pairQuery={query} guest="nl-guest" podcast="nl-show" whole answer={null} />);

    const served = reads.peek(reads.servedKey(query));
    expect(served?.status).toBe("fulfilled");
    expect(reads.valueOf(served)).toBeNull();
    expect(reads.peek(reads.pairKey(query))).toBeUndefined();
    expect(reads.peek(reads.marksKey("nl-guest", "nl-show"))).toBeUndefined();
    expect(reads.recallMark("speaker", "nl-guest")).toBeUndefined();
    expect(reads.recallMark("show", "nl-show")).toBeUndefined();
  });

  it("renders nothing", () => {
    const { container } = render(
      <PublishPickerAnswer pairQuery="podcast=rn-show" guest={null} podcast="rn-show" whole={false} answer={answerOf(null, null)} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
