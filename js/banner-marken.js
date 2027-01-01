"use strict";
/* Marken-Stil der Banner: jede Marke mit eigenen Farben, Muster, Werkzeug-Motiv und Schrift.
   Alles selbst gezeichnet, keine Original-Logos. Nur für den privaten Eigengebrauch. */

/* ---------- Schriften ---------- */
const bannerCharWidths = {};
Object.keys(BANNER_FONTS).forEach((k) => {
  const map = new Map();
  BANNER_FONTS[k].breiten.forEach(([w, chars]) => Array.from(chars).forEach((c) => map.set(c, w / 100)));
  bannerCharWidths[k] = map;
});

// Mittlere Zeichenbreite eines Textes, damit die Platzberechnung genau passt
function bannerCharFactor(fontKey, text) {
  const map = bannerCharWidths[fontKey];
  let sum = 0;
  for (let i = 0; i < text.length; i++) sum += map.get(text[i]) || 0.85;
  return text.length ? sum / text.length : 0.75;
}

// @font-face für das SVG; keys = benötigte Schriften
function bannerFontCss(keys) {
  return Array.from(new Set(keys)).map((k) =>
    `@font-face{font-family:"B-${k}";font-weight:${BANNER_FONTS[k].weight};src:url(${BANNER_FONTS[k].src}) format("woff2")}`).join("");
}
function bannerFontAttrs(k) {
  return `font-family="B-${k}, Arial Black, Arial, sans-serif" font-weight="${BANNER_FONTS[k].weight}"`;
}
// Grundlinie, damit Großbuchstaben genau mittig auf cy sitzen
function bannerBaseline(k, cy, size) {
  return Math.round(cy + (size * BANNER_FONTS[k].cap) / 200);
}
// Kurze blob-Adresse statt Data-URL: eingebettete Schriften würden sonst bei jedem Etikett als langer Text im Dokument stehen
function svgBlobUrl(svg) {
  return URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
}

/* ---------- Werkzeug-Motive (Mitte 0/0, etwa 200 × 200, nur Linien) ---------- */
const ring = (n, fn) => Array.from({ length: n }, (_, i) => fn((i * 2 * Math.PI) / n, i)).join("");
const pt = (r, a) => `${(r * Math.cos(a)).toFixed(1)} ${(r * Math.sin(a)).toFixed(1)}`;
const MOTIFS = {
  saege: `<path d="M${ring(20, (a, i) => `${i ? "L" : ""}${pt(78, a)}L${pt(98, a + 0.08)}L${pt(80, a + 0.25)}`)}Z"/><circle r="56"/><circle r="15"/>${ring(4, (a) => `<path d="M${pt(56, a + 0.3)}L${pt(40, a + 0.45)}"/>`)}`,
  blitz: `<path d="M26 -98L-58 14H-8L-28 98L58 -22H6Z"/>`,
  scheibe: `<circle r="96"/><circle r="20"/>${ring(8, (a) => `<circle cx="${(60 * Math.cos(a)).toFixed(1)}" cy="${(60 * Math.sin(a)).toFixed(1)}" r="12"/>`)}`,
  bohrer: `<path d="M-92 -62H30Q44 -62 44 -48V-14Q44 0 30 0H2L-10 58H-58L-44 0H-92Q-100 0 -100 -10V-52Q-100 -62 -92 -62ZM-70 58H6V88H-70ZM44 -46H64V-16H44M64 -38H104M64 -24H104M-78 -44V-18M-62 -44V-18M-46 -44V-18M0 0L-4 20H-16"/>`,
  akku: `<path d="M-70 -40H70Q82 -40 82 -28V62Q82 74 70 74H-70Q-82 74 -82 62V-28Q-82 -40 -70 -40ZM-52 -40V-66H52V-40M-30 -66V-52M0 -66V-52M30 -66V-52M10 -20L-24 22H-2L-10 54L26 10H2Z"/>`,
  koffer: `<path d="M-92 -52H92Q100 -52 100 -44V72Q100 80 92 80H-92Q-100 80 -100 72V-44Q-100 -52 -92 -52ZM-100 -6H100M-44 -52V-74Q-44 -82 -36 -82H36Q44 -82 44 -74V-52M-22 -18H22V22H-22ZM0 -8V10M-76 24V60M76 24V60"/>`,
  zange: `<circle cx="0" cy="-22" r="15"/><path d="M-9 -34C-34 -52 -30 -84 -6 -100V-58M9 -34C34 -52 30 -84 6 -100V-58M-12 -12C-44 14 -52 60 -44 98H-22C-26 64 -18 26 4 -7M12 -12C44 14 52 60 44 98H22C26 64 18 26 -4 -7"/>`,
  zwinge: `<path d="M-84 -92H-66V92H-84ZM-66 -84H64V-58H-66M50 -58V-36H74V-58M-66 24H64V50H-66M50 24V2H74V24M62 50V92M44 92H80M62 60H54M62 72H54"/>`,
  bit: `<path d="M0 -98L85 -49V49L0 98L-85 49V-49ZM0 -66L57 -33V33L0 66L-57 33V-33Z"/><circle r="24"/>`,
  duebel: `<path d="M-100 -30H50L96 -14V14L50 30H-100ZM-112 -42H-100V42H-112ZM-60 -30L-44 0L-60 30M-24 -30L-8 0L-24 30M12 -30L28 0L12 30M-100 0H-72M48 0H92"/>`,
  massband: `<path d="M-78 -72H30Q82 -72 82 -20V72H-78Q-92 72 -92 58V-58Q-92 -72 -78 -72ZM82 54H118V72M92 54V62M102 54V62"/><circle cx="-12" cy="0" r="44"/><circle cx="-12" cy="0" r="16"/>`,
  faecher: `<path d="M-100 -80H100V80H-100ZM-30 -80V80M-100 -10H-30M-30 20H100M40 -80V20M10 20V80M60 20V80"/>`,
  schrank: `<path d="M-100 -84H100V-66H-100ZM-90 -66V90H90V-66M-90 -26H90M-90 14H90M-90 52H90M-22 -46H22M-22 -6H22M-22 33H22M-22 71H22"/>`,
  turbine: `<circle r="96"/><circle r="20"/>${ring(9, (a) => `<path d="M${pt(20, a)}Q${pt(62, a + 0.1)} ${pt(94, a + 0.55)}"/>`)}`
};

/* ---------- Muster ---------- */
function bannerTexture(kind, color, op) {
  const P = (w, h, body, t) => `<pattern id="tx" width="${w}" height="${h}" patternUnits="userSpaceOnUse"${t ? ` patternTransform="${t}"` : ""}><g fill="none" stroke="${color}" stroke-opacity="${op}">${body}</g></pattern>`;
  const hex = (x, y) => `M${x} ${y - 26}L${x + 22.5} ${y - 13}L${x + 22.5} ${y + 13}L${x} ${y + 26}L${x - 22.5} ${y + 13}L${x - 22.5} ${y - 13}Z`;
  switch (kind) {
    case "schraeg": return P(26, 26, `<path d="M0 0V26" stroke-width="12"/>`, "rotate(25)");
    case "waben": return P(45, 78, `<path d="${[[22.5, 26], [0, 65], [45, 65], [0, -13], [45, -13]].map((c) => hex(c[0], c[1])).join("")}" stroke-width="2.5"/>`);
    case "karbon": return P(24, 24, `<path d="M0 6H12M12 18H24" stroke-width="12"/>`);
    case "punkte": return P(28, 28, `<path d="M8 8h.1M22 22h.1" stroke-width="9" stroke-linecap="round"/>`);
    case "lochwand": return P(38, 38, `<path d="M12 19H26" stroke-width="14"/>`);
    case "raster": return P(44, 44, `<path d="M44 0H0V44" stroke-width="2.5"/>`);
    case "riffel": return P(40, 40, `<path d="M6 14L14 6M26 34L34 26M26 6L34 14M6 26L14 34" stroke-width="5" stroke-linecap="round"/>`);
    default: return P(10, 10, "");
  }
}

/* ---------- Marken ----------
   bg: Verlauf · tex: Muster [Art, Farbe, Stärke] · panel: schräge Fläche rechts mit Untertitel
   stripes: schräge Streifen davor · motif: Zeichnung zwischen Name und Untertitel [Art, Farbe, Stärke] */
const brandStyles = {
  dewalt:    { title: "DEWALT",    sub: "GUARANTEED TOUGH",    border: "#febd17", icon: "#111111", bg: ["#ffcb26", "#f3a500"], fg: "#121212", font: "sport",
               tex: ["karbon", "#000", 0.045], panel: ["#26272a", "#0c0c0d"], subColor: "#ffc61a", stripes: "warn", stripe: "#121212", line: "#121212", motif: ["saege", "#121212", 0.2] },
  bosch:     { title: "BOSCH",     sub: "PROFESSIONAL",        border: "#005691", bg: ["#0a77ba", "#00325a"], fg: "#ffffff", font: "breit",
               tex: ["raster", "#fff", 0.07], panel: ["#00284a", "#001a33"], subColor: "#ffffff", stripes: ["#e30613", "#ffffff"], line: "#e30613", motif: ["bohrer", "#ffffff", 0.24] },
  milwaukee: { title: "MILWAUKEE", sub: "HEAVY DUTY",          border: "#db011c", bg: ["#ee1230", "#96000f"], fg: "#ffffff", font: "sport",
               tex: ["schraeg", "#000", 0.07], panel: ["#2a0a0e", "#0d0708"], subColor: "#ffffff", stripes: ["#ffffff", "#1a0a0c"], line: "#14090a", motif: ["blitz", "#ffffff", 0.26] },
  makita:    { title: "MAKITA",    sub: "LXT / XGT SYSTEM",    border: "#008290", bg: ["#00a3b2", "#00525c"], fg: "#ffffff", font: "sport",
               tex: ["punkte", "#fff", 0.08], panel: ["#0d3238", "#061c20"], subColor: "#7fe3ec", stripes: ["#e30613", "#7fe3ec"], line: "#e30613", motif: ["akku", "#ffffff", 0.24] },
  festool:   { title: "FESTOOL",   sub: "SYSTAINER³ SYSTEM",   border: "#78be20", icon: "#4d8f12", bg: ["#31363c", "#121518"], fg: "#ffffff", font: "cw",
               tex: ["raster", "#fff", 0.05], subColor: "#93d93b", line: "#78be20", glow: "#78be20", motif: ["scheibe", "#78be20", 0.6] },
  tanos:     { title: "TANOS",     sub: "SYSTAINER® SYSTEMS",  border: "#009fe3", bg: ["#343a42", "#14181c"], fg: "#ffffff", font: "digital",
               tex: ["riffel", "#fff", 0.05], subColor: "#45c3f7", line: "#009fe3", glow: "#009fe3", motif: ["koffer", "#009fe3", 0.6] },
  bott:      { title: "bott",      sub: "VARIO3 WORKSPACE",    border: "#005596", bg: ["#0b6fb5", "#003a68"], fg: "#ffffff", font: "breit",
               tex: ["lochwand", "#001c36", 0.28], subColor: "#ffffff", chip: "#e30613", line: "#e30613", motif: ["schrank", "#ffffff", 0.3] },
  sortimo:   { title: "SORTIMO",   sub: "L-BOXX / T-BOXX",     border: "#004990", bg: ["#0c62b3", "#002c5c"], fg: "#ffffff", font: "cw",
               tex: ["raster", "#fff", 0.06], panel: ["#ffdb2e", "#f5bd00"], subColor: "#00284f", stripes: ["#ffd200", "#ffffff"], line: "#ffd200", motif: ["faecher", "#ffd200", 0.45] },
  metabo:    { title: "METABO",    sub: "CAS CORDLESS SYSTEM", border: "#127a43", bg: ["#16a257", "#06482a"], fg: "#ffffff", font: "sport",
               tex: ["schraeg", "#000", 0.07], panel: ["#15201a", "#080e0b"], subColor: "#6fe3a1", stripes: ["#6fe3a1", "#0c1510"], line: "#0c1510", motif: ["turbine", "#ffffff", 0.24] },
  wera:      { title: "Wera",      sub: "BE A TOOL REBEL",     border: "#8cc63f", icon: "#4f8a16", bg: ["#26292b", "#0b0c0d"], fg: "#ffffff", font: "sport",
               tex: ["waben", "#8cc63f", 0.17], panel: ["#a4dc52", "#6fae22"], subColor: "#10180a", stripes: ["#8cc63f", "#ffffff"], line: "#8cc63f", motif: ["bit", "#8cc63f", 0.5] },
  knipex:    { title: "KNIPEX",    sub: "DIE ZANGENMARKE",     border: "#e30613", bg: ["#f21a28", "#a3000c"], fg: "#ffffff", font: "breit",
               tex: ["riffel", "#000", 0.08], panel: ["#0d57a8", "#003066"], subColor: "#ffffff", stripes: ["#ffffff", "#0d57a8"], line: "#003a7a", motif: ["zange", "#ffffff", 0.34] },
  fischer:   { title: "fischer",   sub: "BEFESTIGUNGSSYSTEME", border: "#e3000f", bg: ["#ffffff", "#d9dee3"], fg: "#ffffff", font: "breit", box: ["#f5142a", "#c4000d"],
               tex: ["schraeg", "#7c8791", 0.08], subColor: "#2f363c", line: "#e3000f", motif: ["duebel", "#8d98a2", 0.6] },
  bessey:    { title: "BESSEY",    sub: "SPANNTECHNIK",        border: "#c8102e", bg: ["#2e3238", "#0f1114"], fg: "#ffffff", font: "sport",
               tex: ["karbon", "#fff", 0.03], panel: ["#e01a39", "#9c0720"], subColor: "#ffffff", stripes: ["#e01a39", "#ffffff"], line: "#c8102e", motif: ["zwinge", "#e8334f", 0.55] },
  stanley:   { title: "STANLEY",   sub: "FATMAX PRO-STACK",    border: "#111111", icon: "#111111", bg: ["#2b2c2e", "#0e0e0f"], fg: "#111111", font: "breit", box: ["#ffe11f", "#f5c200"], slant: true,
               tex: ["karbon", "#fff", 0.03], subColor: "#fedb00", line: "#fedb00", ticks: "#fedb00", motif: ["massband", "#fedb00", 0.45] },
  neutral:   { title: "WERKSTATT", sub: "INVENTAR & LAGER",    border: "#334155", bg: ["#46566b", "#1b2431"], fg: "#ffffff", font: "cw",
               tex: ["raster", "#fff", 0.06], panel: ["#ffcb2e", "#f0a500"], subColor: "#1b2431", stripes: ["#ffc107", "#ffffff"], line: "#ffc107", motif: ["saege", "#ffffff", 0.22] }
};

function createBrandBannerSvg(b, W, fontKey) {
  W = Math.round(W || 1200);
  const f = hasKey(BANNER_FONTS, fontKey) ? fontKey : b.font;
  const SUB = "cw";
  const cy = 104;
  const SLANT = 46; // so weit laufen schräge Kanten nach unten links
  const boxPad = b.box ? 40 : 0;
  const titleX = (b.box ? 34 : 52) + boxPad + (b.slant ? 10 : 0);
  const panelPad = b.panel ? 120 : (b.chip ? 34 : 0);
  const subX = W - 44 - (b.chip ? 26 : 0);
  const titleSpec = { text: b.title, size: Math.round((b.box ? 78 : 92) / (BANNER_FONTS[f].cap / 100)), spacing: 1, cf: bannerCharFactor(f, b.title) };
  const L = layoutBannerTexts(W, subX - titleX - boxPad - (b.slant ? 50 : 0), titleSpec,
    { text: b.sub, size: 42, spacing: 3, cf: bannerCharFactor(SUB, b.sub), gap: 60 + panelPad });
  // Ohne Untertitel bleibt von der Fläche rechts nur ein schmaler Abschluss
  const edge = b.panel ? (L.showSub ? subX - L.sub.width - 52 : W - (W > 1000 ? 120 : 44)) : W;
  const main = b.panel && !L.showSub
    ? fitBannerText(b.title, titleSpec.size, 1, titleSpec.cf, Math.max(160, edge - SLANT - 90 - titleX), 0.45)
    : L.main;
  const titleEnd = titleX + main.width + boxPad;
  const slab = (x, w, fill, op) => `<polygon points="${x},0 ${x + w},0 ${x + w - SLANT},220 ${x - SLANT},220" fill="${fill}"${op ? ` opacity="${op}"` : ""}/>`;

  let panel = "";
  if (b.panel) {
    if (b.stripes === "warn") panel += slab(edge - 78, 78, "url(#wn)") + slab(edge - 88, 8, b.stripe);
    else panel += slab(edge - 30, 30, b.stripes[0]) + slab(edge - 48, 9, b.stripes[1]) + slab(edge - 68, 9, b.stripes[0], 0.55) + slab(edge - 88, 9, b.stripes[0], 0.25);
    panel += `<polygon points="${edge},0 ${W},0 ${W},220 ${edge - SLANT},220" fill="url(#pn)"/>`;
  }
  let box = "";
  if (b.box) {
    const x = titleX - boxPad, r = titleEnd, s = b.slant ? 34 : 0;
    box = b.slant
      ? `<polygon points="0,0 ${r + 14 + s},0 ${r + 14 - s},220 0,220" fill="url(#bx)"/><polygon points="${r + 28 + s},0 ${r + 38 + s},0 ${r + 38 - s},220 ${r + 28 - s},220" fill="${b.line}"/>`
      : `<rect x="${x}" y="32" width="${Math.round(r - x)}" height="144" rx="10" fill="url(#bx)"/>`;
  }

  // Motiv in die freie Fläche zwischen Name und Untertitel, angeschnitten wie bei modernen Verpackungen
  let motif = "";
  if (b.motif) {
    const right = b.panel ? edge - 100 - SLANT / 2 : (L.showSub ? subX - L.sub.width - (b.chip ? 56 : 44) : W - 20);
    const left = titleEnd + (b.slant ? 90 : 30);
    const room = right - left;
    if (room >= 190) {
      const k = Math.min(1.5, room / 230);
      motif = `<g transform="translate(${Math.round(right - 115 * k)},110) rotate(-12) scale(${k.toFixed(2)})" fill="none" stroke="${b.motif[1]}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round" opacity="${b.motif[2]}">${MOTIFS[b.motif[0]]}</g>`;
    }
  }
  const ticks = b.ticks ? Array.from({ length: Math.floor(W / 14) }, (_, i) => `<rect x="${i * 14}" y="${i % 5 ? 198 : 188}" width="3" height="${i % 5 ? 12 : 22}"/>`).join("") : "";
  const lightTitle = b.fg === "#ffffff";
  let sub = "";
  if (L.showSub) {
    const sx = Math.round(subX);
    if (b.chip) sub += `<rect x="${Math.round(subX - L.sub.width - 26)}" y="${cy - 36}" width="${Math.round(L.sub.width + 52)}" height="72" rx="36" fill="${b.chip}"/>`;
    sub += `<text x="${sx}" y="${bannerBaseline(SUB, cy, L.sub.size)}" fill="${b.subColor}" ${bannerFontAttrs(SUB)} font-size="${L.sub.size}" letter-spacing="3" text-anchor="end"${L.sub.attrs}>${escapeHtml(b.sub)}</text>`;
  }

  return svgBlobUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} 220" width="${W}" height="220">
  <defs>
    <style>${bannerFontCss([f, SUB])}</style>
    <linearGradient id="bg" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${Math.round(W * 0.75)}" y2="220"><stop offset="0" stop-color="${b.bg[0]}"/><stop offset="1" stop-color="${b.bg[1]}"/></linearGradient>
    ${b.panel ? `<linearGradient id="pn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b.panel[0]}"/><stop offset="1" stop-color="${b.panel[1]}"/></linearGradient>` : ""}
    ${b.box ? `<linearGradient id="bx" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b.box[0]}"/><stop offset="1" stop-color="${b.box[1]}"/></linearGradient>` : ""}
    ${b.stripes === "warn" ? `<pattern id="wn" width="44" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(-50)"><rect width="44" height="44" fill="${b.bg[0]}"/><rect width="22" height="44" fill="${b.stripe}"/></pattern>` : ""}
    ${b.glow ? `<linearGradient id="gw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b.glow}" stop-opacity="0"/><stop offset="1" stop-color="${b.glow}" stop-opacity="0.45"/></linearGradient>` : ""}
    <linearGradient id="hi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="tt" x1="0" y1="0" x2="0" y2="1"><stop offset="0.2" stop-color="#ffffff"/><stop offset="1" stop-color="#d5dde4"/></linearGradient>
    ${bannerTexture(b.tex[0], b.tex[1], b.tex[2])}
  </defs>
  <rect width="${W}" height="220" fill="url(#bg)"/>
  <rect width="${W}" height="220" fill="url(#tx)"/>
  ${motif}
  <rect width="${W}" height="70" fill="url(#hi)"/>
  ${b.glow ? `<rect y="160" width="${W}" height="50" fill="url(#gw)"/>` : ""}
  ${panel}${box}
  ${ticks ? `<g fill="${b.ticks}" opacity="0.8">${ticks}</g>` : ""}
  <rect y="208" width="${W}" height="12" fill="${b.line}"/>
  <text x="${titleX}" y="${bannerBaseline(f, cy, main.size)}" fill="${lightTitle ? "url(#tt)" : b.fg}" ${bannerFontAttrs(f)} font-size="${main.size}" letter-spacing="1"${main.attrs}>${escapeHtml(b.title)}</text>
  ${sub}
</svg>`);
}
