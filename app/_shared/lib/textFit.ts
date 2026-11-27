/**
 * TEXT WIDTHS FOR THE SKELETON FITS — how many lines a string takes in a box, on the server, so a
 * fit (`app/_shared/lib/skeletonFit.ts`) can size a region whose height follows its text (a title
 * that wraps, a comment, a hook) without a browser.
 *
 * Each face is a table of advance widths (1/1000 em) for printable ASCII and a few typographic
 * characters, measured in Chromium with the faces the page loads (`scripts/fit-glyphs.mjs`; re-run
 * it when a face changes). `sans` is Tailwind's system stack (`ui-sans-serif`), so its table is the
 * measuring machine's system face (Segoe UI, Windows): on another system the line counts are
 * estimates. Kerning and ligatures are ignored; wrapping is at spaces, as the browser does.
 */

export type FitFace = "sans" | "author" | "dm";

export interface FitFont {
  face: FitFace;
  weight: number;
  /** Font size, px. */
  size: number;
  /** Letter spacing, px. */
  tracking?: number;
}

const CHARS = " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~’“”—–…é·";

/** Widths in base 36, one per `CHARS` entry, per face and weight. */
const TABLES: Record<string, string> = {
  sans400: "7m 7w aw gf ez mq m8 6e 8e 8e bl j0 61 b4 61 au ez ez ez ez ez ez ez ez ez ez 61 61 j0 j0 j0 cg qj hx fx gh jh e2 dk j2 jq 7e 8v g4 d3 oy ks ky fk ky gm er f3 j3 h9 py ge fd fu 8e aj 8e j0 bj 7g e5 gc cu gd ej 8p gd fq 6q 6q dt 6q nx fq ga gc gd 9o bs 9f fq db k3 cr dg ck 8e 6n 8e j0 6d ah ah rs dw kd ej 61",
  sans500: "7n 8g c6 gf ff nc jv 76 98 98 c2 ja 6p b6 6p bi ff b6 ff ff g0 ff fi ew ff fi 6p 6p ja ja ja cc qj in gs gh jx ee dy jd kf 84 a8 gz dl po lb l0 g8 l0 hb f4 fv jj hu qu h7 g1 gb 98 b9 98 ja bj 81 ei gr d2 gr er 9l gr g6 79 7p el 79 om g7 gl gr gr aa bz a1 g7 e3 l0 dx e4 cw 98 7q 98 ja 4s bx bx rs dw ml er 6p",
  sans600: "7n 8g c6 gf ff nc jv 76 98 98 c2 ja 6p b6 6p bi ff b6 ff ff g0 ff fi ew ff fi 6p 6p ja ja ja cc qj in gs gh jx ee dy jd kf 84 a8 gz dl po lb l0 g8 l0 hb f4 fv jj hu qu h7 g1 gb 98 b9 98 ja bj 81 ei gr d2 gr er 9l gr g6 79 7p el 79 om g7 gl gr gr aa bz a1 g7 e3 l0 dx e4 cw 98 7q 98 ja 4s bx bx rs dw ml er 6p",
  sans700: "7o 93 dp gg fz o3 nm 85 a9 a9 cn jn 7j b8 7j cb fz fz fz fz fz fz fz fz fz fz 7j 7j jn jn jn c6 qi jj ht gj kh es eg jr la 8t bp i1 e7 ql ly l2 h2 l2 i5 fl gu k3 ij rx i7 gv gv a9 c4 a9 jn bj 8q ey h8 dc h7 f1 an h7 gq 7w 8a fj 7w pg gt gz h8 h7 b2 c8 at gt f2 m5 fc ey db a9 92 a9 jn 5m dp dp rs dw pc f1 7j",
  author400: "5k 7o 9d eg eg jv h5 5a 7i 7i au eg 53 8c 53 9r dt 8f d0 cx e4 cw dk d0 dq dh 5p 5p eg eg eg bo ns fz et f9 gy cy ct gt h6 5r 83 fh c0 km h6 im eb im ev d1 dz gk fu of gc f2 ez 8c 9r 8c eg cu dw cq dt bz dt cv 80 cf e2 5c 5c d3 5c lx e0 e7 dt dt 8u an 8y dw co k0 ck co bx 8q 5h 8q eg 5a 9a 9a rs dw g9 cv 53",
  author500: "5k 83 a4 eg eg jy ho 5p 7y 7y b6 eg 5n 8c 5n aa dz 8z de dc e8 db dt de dx dq 68 68 eg eg eg bw nx gb ez fb h4 d6 d1 gu hb 68 8h fx c8 kr hb in ek in f5 dc e0 gn ga oy gp fi ew 8j aa 8j eg d2 dw cw dy bw dy cy 8f cq e5 5p 5p de 5p ls e3 ea dy dy 93 ar 99 dz d1 kb cv d1 bz 8t 5m 8t eg 5p a3 a3 rs dw hp cy 5n",
  author550: "5k 8d am eg eg jz i1 5z 89 89 be eg 61 8c 61 am e3 9d do dn ea dm dz do e2 dx 6l 6l eg eg eg c2 nz gj f3 fd h7 db d6 gv he 6j 8p g8 cd ku he io eq io fc di e1 go gl pb gx fs ev 8n am 8n eg d7 dw d0 e1 bu e1 d0 8p cx e7 5y 5y dm 5y lo e5 ec e1 e1 99 at 9g e1 da ki d1 da c0 8u 5o 8u eg 5z am am rs dw ip d0 61",
  author600: "5k 8n b4 eg eg k0 if 6a 8j 8j bn eg 6f 8c 6f az e8 9q dy dx ec dx e5 dy e7 e4 6x 6x eg eg eg c7 o2 gs f7 fe hb dg db gv hh 6u 8z gj cj kx hh ip ew ip fj dq e1 gq gw pp h6 g3 et 8r az 8r eg dc dw d4 e4 br e4 d2 8z d5 ea 67 67 du 67 ll e7 ee e4 e4 9f ax 9n e3 dj kp d8 dj c1 8w 5r 8w eg 6a b5 b5 rs dw jo d2 6f",
  author700: "5k 96 c2 eg eg k3 j3 6t 93 93 c2 eg 74 8c 74 bm eg af eg eg eg eg eg eg eg eg 7l 7l eg eg eg ci o8 h7 fe fh hh dq dl gw hn 7e 9g h4 ct l3 hn iq f7 iq fv e3 e2 gu hh qd hm gm ep 8z bm 8z eg dm dw dc ea bn ea d6 9i di ee 6o 6o e8 6o le ea ei ea ea 9q b1 a0 e6 e0 l2 dl e0 c3 8z 5x 8z eg 6t c5 c5 rs dw li d6 74",
  dm400: "7e 6y 83 mc g4 lu ke 4f ad ad dc fa 52 f1 5i 7m j0 8o g0 gf gv gy hg eu gw hg 5m 6b fa fa fa ek rx ig gr jx j4 fp ev l2 ix 6i dx g8 en nd j7 li g4 li gi g4 fl i7 il qw gr g4 f1 8q 76 8q ha ic 5x f4 he fw hf fs 9g fi fz 6o 6r e0 67 or fy gh he hf aa dy aw fx en l7 ds fg cq bv 6i bv fa 5u a7 a7 o9 il fq fs 5i",
  dm500: "74 7h 8r ms gc mu kt 4r an an dm fj 5m fc 5z 7x j6 94 g0 gj h9 h1 hi ev h4 hi 63 6r fj fj fj ep sa iu h2 k3 ja fv f2 l8 j7 6u ea gu ex nr jj ll gf ll gt gc fw ig ix rc hc gl fd 9a 7k 9a hr iw 64 fh hn g7 ho g3 9q fu gd 6z 71 en 6l p7 gc gm hn ho am e7 b9 gb ez lp eg fv d0 c9 6u c9 fj 68 ay ay on it gs g3 5z",
  dm600: "6s 84 9l nd gl o4 lc 56 b0 b0 e0 fv 6b fp 6k 8b je 9o g1 go hq h6 hk ew hd hk 6n 7b fv fv fv ev sq jb hg kb ji g2 fa lg jl 7a eq hl fa o8 jz lp gs lp h8 gl gb is jb rw i3 h7 fr 9z 82 9z ic jm 6c fx hy gl hy gg a2 g9 gu 7c 7d fg 72 pq gt gt hy hy b2 ej bp gs fe mc f9 ge dd cq 7a cq fv 6q bw bw p5 j4 i3 gg 6k",
};

const decoded = new Map<string, Map<string, number>>();
function table(face: FitFace, weight: number): Map<string, number> {
  const weights = Object.keys(TABLES)
    .filter((k) => k.startsWith(face))
    .map((k) => Number(k.slice(face.length)));
  const nearest = weights.reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a));
  const key = `${face}${nearest}`;
  let widths = decoded.get(key);
  if (!widths) {
    const values = TABLES[key].split(" ").map((v) => parseInt(v, 36));
    widths = new Map(Array.from(CHARS).map((ch, i) => [ch, values[i]]));
    decoded.set(key, widths);
  }
  return widths;
}

/** The width of `text` in `font`, px. A character the table lacks counts as an "n". */
export function textWidth(text: string, font: FitFont): number {
  const widths = table(font.face, font.weight);
  const fallback = widths.get("n")!;
  let units = 0;
  let count = 0;
  for (const ch of text) {
    units += widths.get(ch) ?? fallback;
    count += 1;
  }
  return (units * font.size) / 1000 + count * (font.tracking ?? 0);
}

/** Lines `text` takes in a box `width` px wide, wrapped at spaces; a newline starts a line. At least 1.
 *  A word that overruns the box by any amount wraps, as in the browser (a 0.2 px overrun is a line). */
export function lineCount(text: string, width: number, font: FitFont): number {
  const space = textWidth(" ", font);
  let lines = 0;
  for (const paragraph of text.split("\n")) {
    lines += 1;
    let used = 0;
    for (const word of paragraph.split(/[ \t]+/).filter(Boolean)) {
      const w = textWidth(word, font);
      if (used > 0 && used + space + w > width) {
        lines += 1;
        used = w;
      } else used = used > 0 ? used + space + w : w;
    }
  }
  return Math.max(1, lines);
}
