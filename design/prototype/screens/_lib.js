/* dLogos Prototype — shared screen library.
   Inlined by build.py after window.CORPUS. Pure template-string renderers +
   tiny liveliness engines. No framework, no network. */

/* load-time error trap — head-installed so body-script failures are inspectable
   via window.__errs (uncaught exceptions never reach the console-API log) */
window.addEventListener("error", (e) => {
  (window.__errs = window.__errs || []).push(`${e.message} @ ${(e.filename || "").split("/").pop()}:${e.lineno}:${e.colno}`);
});

(() => {
const C = window.CORPUS;
const byId = (arr) => Object.fromEntries(arr.map((x) => [x.id, x]));
const DB = {
  podcasts: byId(C.podcasts), guests: byId(C.guests), causes: byId(C.causes),
  fans: byId(C.fans), orgs: byId(C.orgs),
  campaign(id) { const c = C.campaigns.find((x) => x.id === id); return c && this.resolve(c); },
  resolve(c) { return { ...c, g: this.guests[c.guest], p: this.podcasts[c.podcast], cz: c.cause ? this.causes[c.cause] : null }; },
  campaigns() { return C.campaigns.map((c) => this.resolve(c)); },
};

const fmtN = (n) => n.toLocaleString("en-US");
const fmtK = (n) => n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "") + "k" : String(n);
const fmtUsd = (n) => "$" + fmtK(n);

/* ---------- icons (inline lucide-style strokes) ---------- */
const ICONS = {
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  compass: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  mic: '<path d="M12 19v3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><rect x="9" y="2" width="6" height="13" rx="3"/>',
  tv: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="m10 8 5 3-5 3z"/>',
  trend: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
  share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/>',
  arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  msg: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  up: '<path d="m12 19V5"/><path d="m5 12 7-7 7 7"/>',
};
const icon = (n, s = 18, sw = 1.9) =>
  `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${ICONS[n] || ""}</svg>`;

/* ---------- identity marks ---------- */
const goldRing = (t, s = 48, fs) =>
  `<span class="gold-ring" style="width:${s}px;height:${s}px;display:block"><span class="ring-in" style="display:block"><span class="ring-fallback" style="font-size:${fs || Math.round(s * 0.32)}px">${t}</span></span></span>`;
const tealHex = (t, s = 36, fs) =>
  `<span class="teal-hex" style="width:${s}px;height:${s}px"><span class="hex-outer" style="display:flex"><span class="hex-inner" style="display:flex"><span class="hex-fallback" style="font-size:${fs || Math.round(s * 0.3)}px;display:flex;align-items:center;justify-content:center">${t}</span></span></span></span>`;
const podMark = (t, s = 44, r = 12) =>
  `<span class="pod-border" style="width:${s}px;height:${s}px;border-radius:${r}px;display:block"><span class="pod-in" style="display:block;border-radius:${r - 3}px"><span class="pod-fallback" style="border-radius:${r - 5}px;font-size:${Math.max(7, Math.round(s * 0.2))}px;display:flex">${t}</span></span></span>`;
const orgSeal = (t, s = 40) => `<span class="org-seal" style="width:${s}px;height:${s}px;font-size:${Math.round(s * 0.3)}px">${t}</span>`;
const podShort = (p) => p.name.split(/\s+/).map((w) => w[0]).join("").replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();

/* ---------- shared modules ---------- */
const sparkSvg = (data, w = 84, h = 26, color = "#14B8A6", fill = "rgba(20,184,166,.12)") => {
  const min = Math.min(...data), max = Math.max(...data), rng = max - min || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * w, h - 2 - ((v - min) / rng) * (h - 4)]);
  const line = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${line} L ${w} ${h} L 0 ${h} Z" fill="${fill}"/><path d="${line}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${pts.at(-1)[0]}" cy="${pts.at(-1)[1]}" r="2.4" fill="${color}"/></svg>`;
};

/* ambient omni-channel: where votes come from */
const SRC_META = { x: ["𝕏", "#14121F"], youtube: ["▶", "#dc2626"], reddit: ["r/", "#D9480F"], direct: ["d", "#7C3AED"] };
const sourceMix = (c, { legend = true } = {}) => {
  if (!c.voteSources) return "";
  const parts = Object.entries(c.voteSources);
  return `<div class="src-mix">
    <span class="sm-bar">${parts.map(([k, v]) => `<span style="width:${v}%;background:${SRC_META[k][1]}"></span>`).join("")}</span>
    ${legend ? `<span class="sm-legend">${parts.map(([k, v]) => `${SRC_META[k][0]} ${v}%`).join(" · ")}</span>` : ""}
  </div>`;
};

const capitalRow = (c) => `
  <div class="capital-row">
    <span class="cap teal"><strong class="js-votes-${c.id}">${fmtN(c.votes)}</strong>&nbsp;voters</span>
    <span class="cap gold"><strong>${fmtUsd(c.pledgedUsd + c.boostUsd)}</strong>&nbsp;pledged</span>
    ${c.cz ? `<span class="cap clay"><strong>${c.cz.icon}</strong>&nbsp;${c.cz.name}</span>` : c.boostUsd ? `<span class="cap clay"><strong>${fmtUsd(c.boostUsd)}</strong>&nbsp;boosted</span>` : ""}
  </div>`;

const pledgeMeter = (c, { pulse = true } = {}) => `
  <div class="pledge-meter">
    <div class="pm-row"><span class="pm-label">Signatures</span>
      <span class="pm-value tnum"><span class="js-votes-${c.id}">${fmtN(c.votes)}</span> <span class="goal">/ ${fmtN(c.goal)}</span></span></div>
    <div class="bar ${pulse ? "pulse-bar" : ""}"><div class="fill js-fill-${c.id}" style="width:${Math.min(100, Math.round((c.votes / c.goal) * 100))}%"></div></div>
    <div class="pm-row"><span class="pm-label">Pledged if it airs</span>
      <span class="pm-value tnum" style="color:#946c12">${fmtUsd(c.pledgedUsd + c.boostUsd)} ${c.boostUsd ? `<span class="goal">${fmtUsd(c.boostUsd)} org-boosted</span>` : ""}</span></div>
    <div class="bar"><div class="fill gold" style="width:${Math.min(100, Math.round(((c.pledgedUsd + c.boostUsd) / 25000) * 100))}%"></div></div>
  </div>`;

const heatChip = (c) => {
  const hot = c.status === "surging" || c.status === "closing-in";
  const rate = Math.max(2, Math.round(c.momentum.at(-1) / 5));
  return `<span class="heat" ${hot ? "" : 'style="color:var(--dld-text-mute)"'}>${icon(hot ? "flame" : "trend", 13, 2)} +${rate}/hr</span>`;
};

const roomCard = (c) => `
  <div class="card card-hover room-card" data-room="${c.id}" data-cats="${(c.p.categories || []).join("|")}" style="padding:18px">
    <div class="row gap10" style="align-items:flex-start">
      ${goldRing(c.g.initials, 46)}
      <div style="flex:1;min-width:0">
        <div style="font-family:var(--dld-font-display);font-weight:600;font-size:16px">${c.g.name}</div>
        <div class="row gap6" style="margin-top:2px;font-size:12.5px;color:var(--dld-text-mute)">on <span style="font-family:var(--dld-font-display);font-weight:600;color:var(--dld-text-soft)">${c.p.name}</span></div>
      </div>
      ${heatChip(c)}
    </div>
    <div style="margin:14px 0 10px">${pledgeMeter(c, { pulse: c.status === "surging" })}</div>
    <div class="row" style="justify-content:space-between;margin-bottom:12px">
      ${capitalRow(c)}
      ${sparkSvg(c.momentum, 72, 24)}
    </div>
    <div class="row gap8">
      <button class="btn btn-sm btn-primary js-vote" data-room="${c.id}" style="flex:1"><span class="gleam"></span><span class="lbl">Add your signature</span></button>
      <button class="btn btn-sm btn-gold js-boost" data-room="${c.id}"><span class="gleam"></span><span class="lbl">Boost</span></button>
    </div>
  </div>`;

/* ---------- chrome ---------- */
const RAIL = [
  ["explore", "Explore", "compass"], ["speakers", "Speakers", "mic"], ["shows", "Shows", "tv"],
  ["trending", "Trending", "trend"], ["activity", "Your activity", "activity"],
];
const railNav = (active) => `
  <nav class="rail-nav">
    <div style="font-family:var(--dld-font-display);font-weight:700;font-size:17px;color:var(--dld-primary);margin-bottom:10px">d</div>
    ${RAIL.map(([id, label, ic]) => `<button class="rail-btn ${id === active ? "active" : ""}" data-label="${label}">${icon(ic, 19)}</button>`).join("")}
    <div class="rail-divider"></div>
    <button class="rail-btn rail-cta" data-label="Start a campaign">${icon("plus", 19, 2.2)}</button>
    <div class="mla"></div>
  </nav>`;

const topNav = ({ liveCount = C.campaigns.length } = {}) => `
  <header class="topnav">
    <span style="font-family:var(--dld-font-display);font-weight:700;font-size:16px">dLogos</span>
    <div class="search">${icon("search", 15, 2)} Search rooms, speakers, shows… <span class="kbd"><span>⌘</span><span>K</span></span></div>
    <span class="badge badge-live mla"><span class="live-dot" style="width:6px;height:6px"></span> ${liveCount} live rooms</span>
    <button class="rail-btn" style="width:36px;height:36px">${icon("bell", 17)}</button>
    ${tealHex("PR", 32)}
  </header>`;

const chiron = () => `
  <div class="chiron">
    <div class="chiron-label"><span class="live-dot"></span> On the wire</div>
    <div class="ticker"><div class="ticker-track">
      ${[...C.omniSignals, ...C.omniSignals].map((s) => {
        const src = s.platform === "x" ? "𝕏" : s.platform === "reddit" ? "r/" : "▶";
        const eng = s.engagement.likes ? fmtN(s.engagement.likes) + " likes" : s.engagement.upvotes ? fmtN(s.engagement.upvotes) + " upvotes" : fmtK(s.engagement.views) + " views";
        return `<span class="chiron-item"><span class="src">${src}</span> ${s.text.length > 76 ? s.text.slice(0, 73) + "…" : s.text} <strong>${eng}</strong></span>`;
      }).join("")}
    </div></div>
    <button class="chiron-close" onclick="this.closest('.chiron').remove()">✕</button>
  </div>`;

/* ---------- liveliness engines ---------- */
function startLiveToasts(feed, { every = 6500, ttl = 4200 } = {}) {
  let host = document.querySelector(".live-toasts");
  if (!host) { host = document.createElement("div"); host.className = "live-toasts"; document.body.appendChild(host); }
  let i = 0;
  setInterval(() => {
    const f = feed[i++ % feed.length];
    const n = document.createElement("div");
    n.className = "live-toast";
    n.innerHTML = `${tealHex(f.initials, 28)}<span class="lt-text">${f.text}</span>`;
    host.appendChild(n);
    setTimeout(() => { n.classList.add("leaving"); setTimeout(() => n.remove(), 380); }, ttl);
  }, every);
}

function countUpAll() {
  document.querySelectorAll("[data-countup]").forEach((el) => {
    const to = +el.dataset.countup, dur = 1100, t0 = performance.now();
    const step = (t) => { const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(to * e).toLocaleString("en-US"); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}

/* vote interaction: increments count, marks signed, toasts */
function wireVotes(toastMsg) {
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".js-vote"); if (!btn || btn.dataset.signed) return;
    const id = btn.dataset.room, c = DB.campaign(id);
    btn.dataset.signed = "1";
    btn.querySelector(".lbl").innerHTML = `${icon("check", 14, 2.4)} Signed · you're #${fmtN(c.votes + 1)}`;
    btn.classList.remove("btn-primary"); btn.classList.add("btn-teal");
    document.querySelectorAll(`.js-votes-${id}`).forEach((el) => { el.textContent = fmtN(c.votes + 1); el.closest(".momentum-stat")?.classList.add("updating"); });
    document.querySelectorAll(`.js-fill-${id}`).forEach((el) => { el.style.width = Math.min(100, Math.round(((c.votes + 1) / c.goal) * 100)) + "%"; });
    showToast(toastMsg || "Signature added — this room just got louder");
  });
}

function showToast(msg) {
  let t = document.querySelector(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.appendChild(t); }
  t.innerHTML = `${icon("check", 17, 2)} ${msg}`;
  t.classList.add("show");
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 2600);
}

/* ---------- Desktop / Mobile toggle (self-initializing on every screen) ---------- */
function initDeviceToggle() {
  if (document.querySelector(".device-toggle")) return;
  const pill = document.createElement("div");
  pill.className = "device-toggle";
  pill.innerHTML = `<button class="on" data-mode="desktop">Desktop</button><button data-mode="mobile">Mobile</button>`;
  document.body.appendChild(pill);
  const tabs = [["compass", "Explore"], ["mic", "Speakers"], ["tv", "Shows"], ["plus", ""], ["trend", "Trending"], ["activity", "You"]];
  const bar = document.createElement("nav");
  bar.className = "mob-tabbar";
  bar.innerHTML = tabs.map(([ic, lbl], i) =>
    lbl === "" ? `<button class="tb-cta">${icon(ic, 20, 2.2)}</button>`
    : `<button class="${i === 0 ? "active" : ""}">${icon(ic, 19)}<span>${lbl}</span></button>`).join("");
  document.body.appendChild(bar);
  pill.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-mode]"); if (!b) return;
    pill.querySelectorAll("button").forEach(x => x.classList.remove("on"));
    b.classList.add("on");
    document.documentElement.classList.toggle("mobile", b.dataset.mode === "mobile");
  });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initDeviceToggle);
else initDeviceToggle();

window.LIB = { C, DB, fmtN, fmtK, fmtUsd, icon, goldRing, tealHex, podMark, orgSeal, podShort, sparkSvg, sourceMix, capitalRow, pledgeMeter, heatChip, roomCard, railNav, topNav, chiron, startLiveToasts, countUpAll, wireVotes, showToast, initDeviceToggle };
})();
