/**
 * Render the three PLEDGE templates (nomination-pledge-{cause,figure,pair},
 * `lib/canvas-share/candidates/draw-pledge-card.ts`) to PNG for review, over
 * the inputs that stress them: short and long names, $5 and $999,999, with and
 * without a photo / a logo / a cause, a private backer, the amount hidden, and
 * the dark theme. Draws through the SAME `drawCandidate` the browser runs
 * (services/shareCards/render.ts); nothing uploads.
 *
 * Writes <out>/<case>-<template>.png plus <out>/contact-sheet.png, where <out>
 * defaults to .card-previews/ at the repo root (not committed).
 *
 * Run:
 *   PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH" \
 *     node_modules/.bin/tsx scripts/share-cards/preview-pledge-cards.ts [--out=<dir>] [--logo=<url>]
 */
import fs from "node:fs";
import path from "node:path";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { drawCandidate, loadCandidateImages } from "../../lib/share-templates/render";
import { W, H } from "../../lib/share-templates/shared/draw-shared";
import { candidateAvailability } from "../../lib/share-templates/shared/availability";
import { PLEDGE_CARD_TEMPLATES, pledgeCardKind, type CandidateTheme, type NominationPledgeCardData } from "../../lib/share-templates/shared/types";
import { initNodeRenderer, nodeLoadImage } from "../../services/shareCards/draw/render";

const ROOT = path.resolve(__dirname, "../..");

function argValue(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
}

const OUT = path.resolve(ROOT, argValue("out") ?? ".card-previews");
/** A real every.org logo (Cloudinary), fetched over the network; initials when absent. */
const LOGO = argValue("logo") ?? null;

const saylor = { name: "Michael Saylor", imageUrl: "/faces/michael_saylor.png" };
const jre = { name: "The Joe Rogan Experience", imageUrl: "/faces/joe_rogan.jpg" };
const lex = { name: "Lex Fridman", imageUrl: "/faces/lex_fridman.png" };
const allIn = { name: "All-In", imageUrl: "/podcasts/all_in.jpg" };
const longest = { name: "Maximilian Alexander von Habsburg-Lothringen II", imageUrl: null };
const russian = { name: "Comprehensible Russian Podcast | Learn Russian with Max", imageUrl: null };
const amf = { name: "Against Malaria Foundation", logoUrl: LOGO };
const stJude = { name: "St. Jude Children's Research Hospital", logoUrl: null };
const sarah = { name: "Sarah K.", imageUrl: "/faces/fans_1.png" };

const CASES: Array<{ id: string; theme?: CandidateTheme; data: NominationPledgeCardData }> = [
  { id: "a-sarah-25", data: { guest: saylor, podcast: jre, amountCents: 2500, backer: sarah, beneficiary: amf, cta: { label: "", siteLabel: "dlogos.xyz/d/saylor-on-rogan" } } },
  { id: "b-max-999999", data: { guest: longest, podcast: russian, amountCents: 99999900, backer: { name: "Maximilian A.", imageUrl: null }, beneficiary: stJude } },
  { id: "c-lex-5", data: { guest: lex, podcast: allIn, amountCents: 500, backer: { name: "Priya N.", imageUrl: "/faces/fans_3.png" }, beneficiary: amf } },
  { id: "d-private-120", data: { guest: saylor, podcast: jre, amountCents: 12000, backer: null, beneficiary: amf } },
  { id: "e-no-cause", data: { guest: lex, podcast: allIn, amountCents: 2500, backer: sarah, beneficiary: null } },
  { id: "f-amount-hidden", data: { guest: saylor, podcast: jre, amountCents: null, backer: sarah, beneficiary: amf } },
  { id: "g-dark-sarah-25", theme: "dark", data: { guest: saylor, podcast: jre, amountCents: 2500, backer: sarah, beneficiary: amf } },
  { id: "h-dark-max-999999", theme: "dark", data: { guest: longest, podcast: russian, amountCents: 99999900, backer: { name: "Maximilian A.", imageUrl: null }, beneficiary: stJude } },
];

async function render(data: NominationPledgeCardData, template: (typeof PLEDGE_CARD_TEMPLATES)[number], theme: CandidateTheme): Promise<Buffer | null> {
  const item = { kind: pledgeCardKind(template), data } as const;
  const availability = candidateAvailability(item);
  if (!availability.available) return null;
  const canvas = createCanvas(W, H);
  const images = await loadCandidateImages(item, theme, { loadImage: nodeLoadImage });
  drawCandidate(canvas.getContext("2d") as unknown as CanvasRenderingContext2D, item, theme, images);
  return canvas.toBuffer("image/png");
}

(async () => {
  initNodeRenderer();
  fs.mkdirSync(OUT, { recursive: true });
  const cols = PLEDGE_CARD_TEMPLATES.length;
  const tileW = 600;
  const tileH = 315;
  const labelH = 28;
  const sheet = createCanvas(cols * (tileW + 16) + 16, CASES.length * (tileH + labelH + 16) + 16);
  const sc = sheet.getContext("2d");
  sc.fillStyle = "#1a1626";
  sc.fillRect(0, 0, sheet.width, sheet.height);
  sc.font = "600 15px sans-serif";

  for (let row = 0; row < CASES.length; row += 1) {
    const c = CASES[row];
    const theme = c.theme ?? "light";
    for (let col = 0; col < PLEDGE_CARD_TEMPLATES.length; col += 1) {
      const template = PLEDGE_CARD_TEMPLATES[col];
      const png = await render(c.data, template, theme);
      const x = 16 + col * (tileW + 16);
      const y = 16 + row * (tileH + labelH + 16);
      sc.fillStyle = "#e9e2f0";
      const availability = candidateAvailability({ kind: pledgeCardKind(template), data: c.data });
      sc.fillText(`${c.id} · ${template}${theme === "dark" ? " · dark" : ""}${png ? "" : ` · withheld: ${availability.reason}`}`, x, y + 18);
      if (!png) {
        sc.fillStyle = "#2a2438";
        sc.fillRect(x, y + labelH, tileW, tileH);
        continue;
      }
      const file = path.join(OUT, `${c.id}-${template}.png`);
      fs.writeFileSync(file, png);
      sc.drawImage(await loadImage(png), x, y + labelH, tileW, tileH);
      console.log(`✓ ${path.relative(ROOT, file)}`);
    }
  }
  fs.writeFileSync(path.join(OUT, "contact-sheet.png"), sheet.toBuffer("image/png"));
  console.log(`✓ ${path.relative(ROOT, path.join(OUT, "contact-sheet.png"))}`);
})().catch((e) => {
  console.error(e.stack || e.message);
  process.exit(1);
});
