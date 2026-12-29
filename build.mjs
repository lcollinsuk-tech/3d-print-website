// Static site builder. Reads site.config.mjs and writes the finished site to ./dist
// Usage: node build.mjs
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import C from "./site.config.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(root, process.env.OUT || "dist");   // OUT=another-folder builds a test copy without touching ./dist
// The output folder is emptied first, so it must not be this folder, a folder that holds it, or one of the source folders.
const fold = (p) => (process.platform === "win32" ? p.toLowerCase() : p);   // Windows folder names ignore case
const within = (folder, parent) => fold(folder) === fold(parent) || fold(folder).startsWith(fold(parent) + path.sep);
if (within(root, dist) || ["src", "tests", "local", "assets", ".git", ".github"].some((d) => within(dist, path.join(root, d)))) throw new Error(`OUT points at ${dist}, which holds the site's own files. Choose another folder.`);
const B = C.brand, P = { ...C.pricing, delivery: C.pricing.delivery.filter((d) => d.id !== "collect" || B.address) };   // collection needs a published address
// SITE_URL=https://host/folder node build.mjs builds for another address (a preview host, say) without editing
// site.config.mjs: canonical links, the sitemap and the 404 page's links then use that address.
// DRAFT=1 marks the copy as a draft. Use it for any copy that still has placeholder details: every page then shows a
// notice that the details are examples, asks search engines to leave it out of their results, and leaves out the
// business data that search engines read.
if (process.env.SITE_URL) B.url = process.env.SITE_URL;
const DRAFT = !!process.env.DRAFT;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const money = (n) => P.currency + Number(n).toFixed(2);
const pct = (n) => Math.round(n * 100) + "%";
const dm = C.materials.find((m) => m.id === C.defaultMaterial) || C.materials[0];
const MIX = C.mixing && C.mixing.enabled ? C.mixing : null;

// The colour catalogue (colours.config.mjs), checked so a typing mistake stops the build instead of reaching the site.
const FAMS = C.finishes.map((f, i) => ({ ...f, i }));
const famById = Object.fromEntries(FAMS.map((f) => [f.id, f]));
const matById = Object.fromEntries(C.materials.map((m) => [m.id, m]));
const COLS = C.colours.map(([family, name, hex, mats, stock], i) => {
  const h = String(hex).trim().split(/\s+/), materials = String(mats).trim().split(/\s+/);
  if (!famById[family]) throw new Error(`colours.config.mjs: "${name}" uses an unknown finish family "${family}"`);
  if (h.some((x) => !/^#[0-9a-f]{6}$/i.test(x))) throw new Error(`colours.config.mjs: "${name}" has a colour value that is not #rrggbb`);
  for (const m of materials) if (!matById[m]) throw new Error(`colours.config.mjs: "${name}" lists an unknown material "${m}"`);
  return { i, family, fam: famById[family], name, hex: h[0], hex2: h[1] || "", hex3: h[2] || "", materials, stock: stock === "shelf" ? "shelf" : "order" };
});
const colByName = Object.fromEntries(COLS.map((c) => [c.name, c]));
const colsFor = (id) => COLS.filter((c) => c.materials.includes(id));
const famsFor = (id) => FAMS.filter((f) => COLS.some((c) => c.family === f.id && c.materials.includes(id)));
for (const m of C.materials) if (!colsFor(m.id).length) throw new Error(`No colour in colours.config.mjs is offered in ${m.name}`);
const hexOf = (name) => (colByName[name] && colByName[name].hex) || (C.colourHex && C.colourHex[name]) || "#ff4a12";
const upliftText = (u) => (u ? "+" + Math.round(u * 100) + "% per gram" : "Standard rate");
const an = (word) => (/^[aeiou]/i.test(word) ? "an " : "a ") + word;
const An = (word) => (/^[aeiou]/i.test(word) ? "An " : "A ") + word;
const TESTED = (C.tested || []).filter((t) => t.document);   // a maker is named only when their document is on file
const RENDER = '<span class="chip">Render</span>';           // every drawn part says it is a drawing
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const word = (k) => WORDS[k] || String(k);
const Word = (k) => word(k).replace(/^./, (c) => c.toUpperCase());
const vatNote = B.vatRegistered ? "Prices exclude VAT." : "No VAT is added to our prices.";
const checked = `<p class="checked">Prices checked ${esc(B.pricesChecked)}. ${vatNote}</p>`;
const maxDiscount = Math.max(...P.quantityBreaks.map((b) => b.discount));

const NAV = [
  ["pricing.html", "Pricing"], ["materials.html", "Materials"], ["colours.html", "Colours"], ["work.html", "Work"],
  ["design-guide.html", "Design guide"], ["business.html", "For business"], ["contact.html", "Contact"],
];

const FAQ = [
  ["How much does 3D printing cost?", `Parts are priced by the weight of material they use. ${dm.name} is ${money(dm.ratePerGram)} per gram and the smallest part costs ${money(P.minPerPart)}. ${P.minOrder ? "The minimum order is " + money(P.minOrder) + "." : "There is no minimum order."} Drop a file into the quote tool for an exact figure.`],
  ["Is the online price the final price?", `Yes, for orders up to ${money(P.autoConfirmUpTo)} with no warnings on the file. Above that, or when the file needs attention, a person checks it and confirms the price by email before you pay.`],
  ["How fast can I have my parts?", `${P.leadTimes.map((l) => `${l.label} is ${l.days}`).join(", ")}. Delivery time is added on top.`],
  ["Which file types can I upload?", "STL, OBJ and 3MF files are priced instantly. STEP and IGES files are priced by a person, usually the same working day."],
  ["Is my file kept private?", "The quote tool reads your file on your own device. It is not sent to us until you choose to order. We do not share files with anyone and will sign a non-disclosure agreement on request."],
  ["What if my file has errors?", "The quote tool checks that the mesh is watertight and fits the printer. Small faults are repaired free of charge. If a file cannot be printed as it is, we tell you why before taking payment."],
  ["I do not have a 3D file. Can you still help?", "Yes. Send a sketch, photos or the broken part and we will model it for you. The enquiry form asks for what we need."],
  ["Do you offer discounts for larger quantities?", `Yes. ${P.quantityBreaks.filter((b) => b.discount).map((b) => `${b.from} or more parts: ${pct(b.discount)} off`).join("; ")}. The quote tool applies these automatically. A discount never takes a part below the minimum part price of ${money(P.minPerPart)}.`],
  ["Can I collect my order?", P.delivery.some((d) => d.id === "collect") ? "Yes. Choose collection at checkout and we will email you when the parts are ready." : "Orders are sent by tracked delivery."],
  ["Can you print in a specific colour?", `We list ${COLS.length} colours across ${FAMS.length} finishes${MIX ? ", and our mixing printers can blend other shades to order from " + MIX.inputs.map((i) => i.name.toLowerCase()).join(", ").replace(/, ([^,]*)$/, " and $1") : ""}. A blended or stocked colour is never a guaranteed match: plastic varies with the batch, the lighting and the thickness of the wall.${C.offers.colourChip && C.offers.colourChip.enabled ? " For a colour that has to match, ask for a printed chip before you order." : ""}`],
  ["What tolerances can you hold?", "Printed parts are typically within ±0.2 mm, or ±0.2% on larger dimensions. Tell us which dimensions matter and we will orient the part to suit."],
];

/* ---------- drawing helpers ---------- */

const ICON = {
  drop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V4m0 0L8 8m4-4 4 4"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>',
  sliders: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h9m4 0h3M4 12h3m4 0h9M4 18h11m4 0h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 4.5 4.5M7.8 10.6l2 2 3.4-3.6"/></svg>',
  box: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 7.5 9-4.5 9 4.5v9L12 21l-9-4.5z"/><path d="m3 7.5 9 4.5 9-4.5M12 12v9"/></svg>',
  layers: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></svg>',
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>',
  cap: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m2 9 10-5 10 5-10 5z"/><path d="M6 11.5V16c2 2 10 2 12 0v-4.5M22 9v6"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>',
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>',
  percent: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/></svg>',
};

// A part drawn live in the browser by assets/scene.js. No image file is involved.
// colour is a name from the catalogue (drawn in its finish) or from colourHex. colours is a list of names for multi-piece models.
const art = ({ model, colour = "Orange", colours, gloss = 0.3, lines = 1, tone = "light", spin = "hover", label, attrs = "" }) => {
  const c = colByName[colour], look = c ? c.fam.look : "standard", g = c && c.fam.gloss != null ? c.fam.gloss : gloss;
  return `<canvas class="art" data-art="${model}" data-color="${hexOf(colour)}"${c && c.hex2 ? ` data-color2="${c.hex2}"` : ""}${c && c.hex3 ? ` data-color3="${c.hex3}"` : ""}${look !== "standard" ? ` data-finish="${look}"` : ""}${colours ? ` data-colors="${colours.map(hexOf).join(",")}"` : ""} data-gloss="${g}" data-lines="${lines}" data-tone="${tone}" data-spin="${spin}"${attrs} role="img" aria-label="${esc(label)}"></canvas>`;
};
// A colour drawn with CSS only, in the style of its finish.
const sw = (c, cls = "") => `<span class="sw l-${c.fam.look}${c.fam.gloss != null && c.fam.gloss < 0.2 ? " flat" : ""}${cls ? " " + cls : ""}" style="--c1:${c.hex}${c.hex2 ? ";--c2:" + c.hex2 : ""}${c.hex3 ? ";--c3:" + c.hex3 : ""}"></span>`;

const SKETCH = `<svg class="sketch" viewBox="0 0 320 230" role="img" aria-label="Hand sketch of a bracket with its dimensions marked">
  <path class="pen" d="M72 62 L252 60 L253 98 L114 101 L112 184 L70 182 Z"/>
  <circle class="pen" cx="92" cy="152" r="9"/><circle class="pen" cx="218" cy="80" r="9"/>
  <path class="dim" d="M72 38H252M72 31v14M252 31v14M40 62V182M33 62h14M33 182h14M226 88 L262 132"/>
  <text x="162" y="30" text-anchor="middle">60</text><text x="14" y="127">40</text><text x="200" y="150">2 holes, M4</text>
</svg>`;

const dimH = (x1, x2, y, t) => `<path class="s-dim" d="M${x1} ${y}H${x2}M${x1} ${y - 4}v8M${x2} ${y - 4}v8"/><text class="s-txt" x="${(x1 + x2) / 2}" y="${y - 7}" text-anchor="middle">${t}</text>`;
const dimV = (x, y1, y2, t) => `<path class="s-dim" d="M${x} ${y1}V${y2}M${x - 4} ${y1}h8M${x - 4} ${y2}h8"/><text class="s-txt" x="${x + 8}" y="${(y1 + y2) / 2 + 4}">${t}</text>`;
const FIG = {
  wall: `<path class="s-part" d="M30 40v56h100V40h-14v42H44V40z"/>${dimH(30, 44, 29, "1.2")}`,
  emboss: `<path class="s-part" d="M20 92V62h45V48h30v14h45v30z"/>${dimH(65, 95, 38, "0.8")}${dimV(104, 48, 62, "0.5")}`,
  engrave: `<path class="s-part" d="M20 92V50h45v14h30V50h45v42z"/>${dimH(65, 95, 40, "0.8")}<path class="s-dash" d="M95 64h14"/>${dimV(105, 50, 64, "0.5")}`,
  hole: `<rect class="s-part" x="30" y="20" width="100" height="72" rx="4"/><circle cx="80" cy="58" r="13" fill="#fff" stroke="#0c0f14" stroke-width="1.8"/><path class="s-dim" d="M67 58h26"/><text class="s-txt" x="80" y="38" text-anchor="middle">ø 2</text>`,
  gap: `<rect class="s-part" x="18" y="34" width="54" height="58"/><rect class="s-part" x="88" y="34" width="54" height="58"/>${dimH(72, 88, 24, "0.4")}`,
  overhang: `<path class="s-part" d="M30 92V22h92L76 68v24z"/><path class="s-dash" d="M122 22v48"/><path class="s-dim" d="M122 50A28 28 0 0 1 102.2 41.8"/><text class="s-txt" x="106" y="66" text-anchor="middle">45°</text>`,
  text: `<rect class="s-part" x="20" y="24" width="120" height="66" rx="4"/><text class="s-big" x="40" y="72">Aa</text>${dimV(110, 43, 72, "6")}`,
  pin: `<path class="s-part" d="M24 92V74h112v18z"/><rect class="s-part" x="74" y="24" width="12" height="50"/>${dimH(74, 86, 14, "ø 2")}`,
};
const DESIGN_RULES = [
  { key: "wall", name: "Wall thickness", fdm: "1.2 mm", resin: "0.6 mm", note: "Thinner walls may print but can warp or break when supports are removed." },
  { key: "emboss", name: "Embossed detail", fdm: "0.8 mm wide, 0.5 mm high", resin: "0.4 mm wide, 0.3 mm high", note: "Raised text and textures." },
  { key: "engrave", name: "Engraved detail", fdm: "0.8 mm wide, 0.5 mm deep", resin: "0.4 mm wide, 0.4 mm deep", note: "Recessed text and lines." },
  { key: "hole", name: "Holes", fdm: "2 mm diameter", resin: "1 mm diameter", note: "Small holes close up slightly. Drill to final size if the fit matters." },
  { key: "gap", name: "Clearance between moving parts", fdm: "0.4 mm", resin: "0.3 mm", note: "Use 0.2 mm for a snug press fit." },
  { key: "overhang", name: "Unsupported overhang", fdm: "45° from vertical", resin: "30° from vertical", note: "Overhangs that lean out further than this need supports, which leave marks." },
  { key: "text", name: "Text height", fdm: "6 mm tall", resin: "3 mm tall", note: "Sans-serif, bold where possible." },
  { key: "pin", name: "Pins and wires", fdm: "2 mm diameter", resin: "1 mm diameter", note: "Increase for anything longer than 20 mm." },
];

/* ---------- shared blocks ---------- */

const dots = (n) => `<span class="dots" role="img" aria-label="${n} out of 5">${[1, 2, 3, 4, 5].map((i) => `<i${i <= n ? ' class="on"' : ""}></i>`).join("")}</span>`;
const faqBlock = (items) => items.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("\n");
const faqLd = (items) => ({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) });
const cta = (h = "Drop a file. See the price.", p = "It takes about ten seconds and nothing is uploaded until you order.") => `
<section class="cta"><div class="wrap">
  <div><h2>${h}</h2><p>${p}</p></div>
  <div class="cta-row"><a class="btn solid" href="quote.html">Get instant quote <span class="arr" aria-hidden="true">→</span></a><a class="btn" href="contact.html">Talk to a person</a></div>
</div></section>`;
const exampleRows = (m) => C.examples.map((e) => { const raw = e.grams * m.ratePerGram; return `<tr><th scope="row">${esc(e.name)}</th><td class="num">${e.grams} g</td><td class="num">${money(Math.max(P.minPerPart, raw))}</td><td>${raw < P.minPerPart ? "Minimum part price" : ""}</td></tr>`; }).join("");
const leadDelta = (l) => (l.multiplier === 1 ? "Standard price" : (l.multiplier > 1 ? "+" : "−") + pct(Math.abs(l.multiplier - 1)));
const qtyRows = P.quantityBreaks.map((b, i) => `<tr><th scope="row">${b.from}${P.quantityBreaks[i + 1] ? " to " + (P.quantityBreaks[i + 1].from - 1) : " or more"}</th><td class="num">${b.discount ? pct(b.discount) + " off" : "List price"}</td></tr>`).join("");
const tiers = `<div class="tiers">${P.leadTimes.map((l) => `<div class="tier${l.multiplier > 1 ? " fast" : ""}"><strong>${esc(l.label)}</strong><span>Dispatched in ${esc(l.days)}</span><em>${leadDelta(l)}</em></div>`).join("")}</div>`;

const features = (cells) => { const c = cells.filter(Boolean); return `<div class="features n${c.length}">${c.join("\n")}</div>`; };

// Slider: drag the weight, see the price in every material. Without JavaScript it is a static chart.
function weigh() {
  const g = 120, top = 400, scale = top * Math.max(...C.materials.map((m) => m.ratePerGram));
  const near = C.examples.slice().sort((a, b) => Math.abs(a.grams - g) - Math.abs(b.grams - g))[0];
  return `<div class="weigh" data-weigh data-min="${P.minPerPart}" data-cur="${esc(P.currency)}" data-examples="${esc(JSON.stringify(C.examples))}">
    <div class="weigh-head"><label for="weigh-g">Drag to set the weight of your part</label><output for="weigh-g">${g} g</output></div>
    <input type="range" id="weigh-g" min="5" max="${top}" step="5" value="${g}">
    <p class="weigh-like">${near ? `About the weight of ${esc(an(near.name.toLowerCase()))} (${near.grams} g)` : ""}</p>
    ${C.materials.map((m) => { const price = Math.max(P.minPerPart, g * m.ratePerGram); return `<div class="weigh-row${m.id === C.defaultMaterial ? " is-default" : ""}" data-rate="${m.ratePerGram}"><span>${esc(m.name)}</span><span class="track"><span class="fill" style="width:${(price / scale * 100).toFixed(1)}%"></span></span><span class="num">${money(price)}</span></div>`; }).join("\n    ")}
  </div>`;
}

const MODEL_NAMES = { vase: "vase", gears: "pair of gears", enclosure: "enclosure", terrain: "terrain model", knot: "display knot", spacers: "plate of spacers", knob: "control knob", rings: "set of stacking rings", rocket: "model rocket", bellows: "bellows", shade: "lamp shade" };
const matArt = (m, tone = "light") => art({ model: m.model || "vase", colour: m.swatch, gloss: m.gloss ?? 0.3, lines: m.solidOnly ? 0.15 : 1, tone, label: `${An(MODEL_NAMES[m.model] || "vase")} drawn in ${m.name}` });
const colourCount = (m) => { const k = colsFor(m.id).length, f = famsFor(m.id).length; return `${k} colour${k === 1 ? "" : "s"}${f > 1 ? ` in ${f} finishes` : ""}`; };
const chips = (m) => { const list = colsFor(m.id), show = list.slice(0, 7); return `<ul class="chips" aria-label="${esc(colourCount(m))}">${show.map((c) => `<li>${sw(c)}</li>`).join("")}${list.length > show.length ? `<li class="more-n">+${list.length - show.length}</li>` : ""}</ul>`; };

function workCard(w) {
  const media = w.image
    ? `<img src="${esc(w.image)}" alt="${esc(w.title)}" loading="lazy" width="800" height="600">`
    : `<div class="art-box">${art({ model: w.model || "vase", colour: w.colour || "Orange", colours: w.colours, tone: "dark", label: `${w.title}, drawn as a 3D model` })}<span class="chip">Render</span></div>`;
  return `<article class="part" data-cat="${esc(w.category)}" data-art-host>${media}<div class="body"><span class="tag">${esc(w.category)}</span><h3>${esc(w.title)}</h3>${w.client ? `<p class="client">${esc(w.client)}</p>` : ""}<p>${esc(w.summary)}</p></div></article>`;
}

const pageHero = ({ eyebrow, title, lede, model, colour = "Orange", colours, gloss = 0.4, label = "" }) => `
<section class="page-hero dark${model ? "" : " plain"}"><div class="wrap">
  <div><p class="eyebrow">${eyebrow}</p><h1>${title}</h1><p class="lede">${lede}</p></div>
  ${model ? `<div class="art-box on-dark" data-art-host>${art({ model, colour, colours, gloss, tone: "dark", spin: "auto", label })}${RENDER}</div>` : ""}
</div></section>`;

function layout({ file, title, description, body, quote = false, lab = false, jsonld = [] }) {
  const canon = B.url.replace(/\/$/, "") + "/" + (file === "index.html" ? "" : file);
  const org = { "@context": "https://schema.org", "@type": "LocalBusiness", name: B.name, url: B.url, email: B.email, areaServed: "GB", address: B.address || B.city, ...(B.phone ? { telephone: B.phone } : {}) };
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
${PREVIEW_HEAD}${DRAFT ? '<meta name="robots" content="noindex">\n' : ""}<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(canon)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:url" content="${esc(canon)}">
<meta name="theme-color" content="#0c0f14">
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
${HAS_MOTION ? VT_OPT_IN : ""}<link rel="stylesheet" href="assets/styles.css">
${(DRAFT ? [] : [org, ...jsonld]).map((j) => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join("\n")}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
${DRAFT ? '<p class="draft-note"><strong>Preview site.</strong> The business name, contact details and prices are examples. No orders are being taken yet.</p>\n' : ""}<header class="site-head">
  <div class="wrap">
    <a class="logo" href="index.html"><span class="logo-mark" aria-hidden="true"></span>${esc(B.name)}</a>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="nav">Menu</button>
    <nav class="nav" id="nav" aria-label="Main">
      ${NAV.map(([h, t]) => `<a href="${h}"${h === file ? ' aria-current="page"' : ""}>${t}${h === file ? '<i class="ink" aria-hidden="true"></i>' : ""}</a>`).join("\n      ")}
      <a class="btn primary small" href="quote.html">Instant quote</a>
    </nav>
  </div>
  <div class="progress" aria-hidden="true"><i></i></div>
</header>
<main id="main">
${body}
</main>
<nav class="dock" aria-label="Quick links"><a href="quote.html">Instant quote</a><a href="colours.html">Colours</a><button type="button" data-dock-menu>Menu</button></nav>
<footer class="site-foot">
  <div class="wrap">
    <div class="foot-grid">
      <div>
        <h2>${esc(B.name)}</h2>
        <ul>
          <li>${esc(B.strap)}</li>
          <li>${esc(B.address || B.city)}</li>
          <li>${esc(B.hours)}</li>
          <li><a href="mailto:${esc(B.email)}">${esc(B.email)}</a></li>
          ${B.phone ? `<li><a href="tel:${esc(B.phone.replace(/\s/g, ""))}">${esc(B.phone)}</a></li>` : ""}
        </ul>
      </div>
      <div>
        <h2>Order</h2>
        <ul><li><a href="quote.html">Instant quote</a></li><li><a href="pricing.html">Pricing</a></li><li><a href="materials.html">Materials</a></li><li><a href="colours.html">Colours and finishes</a></li><li><a href="business.html">For business</a></li></ul>
      </div>
      <div>
        <h2>Help</h2>
        <ul><li><a href="design-guide.html">Design guide</a></li><li><a href="work.html">Work</a></li><li><a href="contact.html">Contact</a></li></ul>
      </div>
      <div>
        <h2>Small print</h2>
        <ul><li><a href="privacy.html">Privacy</a></li><li><a href="terms.html">Terms</a></li></ul>
      </div>
    </div>
    <p class="foot-word" aria-hidden="true" style="--n:${Math.max(8, B.name.length)}">${esc(B.name)}</p>
    <p class="small">© ${new Date().getFullYear()} ${esc(B.legalName)}${B.companyNumber ? ` · Company no. ${esc(B.companyNumber)}` : ""}. This site sets no cookies and loads nothing from third parties. Every 3D picture on it is drawn live in your browser.</p>
  </div>
</footer>
<script src="assets/config.js" defer></script>
${quote || lab ? '<script src="assets/colour.js" defer></script>\n' : ""}<script src="assets/scene.js" defer></script>
${HAS_MOTION ? '<script src="assets/motion.js" defer></script>\n' : ""}${quote ? '<script src="assets/quote.js" defer></script>\n' : ""}<script src="assets/art.js" defer></script>
${lab ? '<script src="assets/lab.js" defer></script>\n' : ""}<script src="assets/site.js" defer></script>
${file === "contact.html" ? RESTORE : ""}</body>
</html>
`;
}

const HAS_MOTION = fs.existsSync(path.join(root, "src", "motion.js"));
// The opt-in for page-to-page transitions sits in each page's head as well as in motion.css. Left to the stylesheet
// alone, the browser often reads the opt-in before the stylesheet has arrived and drops the transition (measured: it
// failed on most navigations without this line and on none with it).
const VT_OPT_IN = "<style>@media (prefers-reduced-motion: no-preference) { @view-transition { navigation: auto; types: page; } }</style>\n";
// PREVIEW=1 node build.mjs makes a copy for a private preview viewer. Two optional files in ./local, which is not kept
// in git, are added to it when they exist: preview-head.html to every page's head, preview-contact.html to the end of
// the contact page. The hosted site uses neither.
const PREVIEW = !!process.env.PREVIEW;
const local = (f) => (PREVIEW && fs.existsSync(path.join(root, "local", f)) ? fs.readFileSync(path.join(root, "local", f), "utf8") : "");
const PREVIEW_HEAD = local("preview-head.html"), RESTORE = local("preview-contact.html");
const pages = [];

/* ---------------- home ---------------- */
const express = P.leadTimes[0], expressParts = /^(\d+)\s*to\s*(\d+)\s*(.*)$/.exec(express.days);
const processes = [...new Set(C.materials.map((m) => m.process))];
// Finishes shown on the homepage: [colour name from the catalogue, drawing]. Names that are not in the catalogue are skipped.
const SHOWCASE = [["Silk gold", "vase"], ["Silk blue and green", "knot"], ["Silk red, yellow and blue", "vase"], ["Metallic cobalt blue", "enclosure"], ["Translucent teal", "shade"], ["Galaxy purple", "knob"], ["Natural cream, glows green", "knot"], ["White marble", "vase"]].filter(([name]) => colByName[name]);
const marquee = C.materials.map((m) => `<span>${esc(m.name)}</span><span class="sep">/</span>`).join("");

pages.push({
  file: "index.html",
  title: `${B.name} | 3D printing in ${B.city} with instant online quotes`,
  description: `Drop a 3D file and see the price in seconds. ${dm.name} from ${money(dm.ratePerGram)} per gram, parts from ${money(P.minPerPart)}, ${express.days} express. Made in ${B.city}.`,
  quote: true, jsonld: [faqLd(FAQ.slice(0, 6))],
  body: `
<section class="hero dark">
  <div class="wrap hero-grid">
    <div class="hero-text">
      <p class="eyebrow">3D printing studio · ${esc(B.city)}</p>
      <h1><span>Your part.</span> <span class="hot">Priced in seconds.</span> <span>Printed in days.</span></h1>
      <p class="lede">Drop a 3D file to see the exact price, the weight and whether it will print. No account and no waiting for a callback.</p>
      <div class="hero-cta"><button type="button" class="btn primary" data-quote-pick>Choose a 3D file</button><button type="button" class="btn" data-quote-sample>Try a sample part</button></div>
    </div>
    <figure class="stage" data-hero>
      <canvas class="stage-canvas" role="img" tabindex="0" aria-label="Animation of a part being 3D printed layer by layer. Drag it, or use the left and right arrow keys, to turn it."></canvas>
      <div class="hud hud-tl"><span class="dot"></span><b data-hud="state">Printing</b><span data-hud="name">${esc(C.hero[0].name)}</span></div>
      <div class="hud hud-tr" data-hud="mat">${esc(C.hero[0].label)}</div>
      <span class="hud hud-chip">Simulation</span>
      <pre class="hud gcode" data-hud="gcode" aria-hidden="true"></pre>
      <div class="hud hud-mix" data-hud="mix" aria-hidden="true" hidden><span>Live mix</span>${["c", "m", "y", "k"].map((k) => `<b class="${k}"><i></i></b>`).join("")}</div>
      <div class="hud hud-b"><div class="bar"><i data-hud="bar"></i></div><span data-hud="layer">Layer 000 / 360</span><span data-hud="pct">0%</span></div>
      <button type="button" class="hud-pause" data-hero-pause>Pause</button>
      <figcaption class="sr-only">A simulated print, not a live camera. Drop your own file into the quote tool and this view prints your part.</figcaption>
    </figure>
    <div class="hero-quote">
      <div class="quote-box narrow" data-quote aria-label="Instant quote"></div>
      <ul class="hero-ticks">
        <li>Parts from ${money(P.minPerPart)}${P.minOrder ? "" : ", no minimum order"}</li>
        <li>Your file stays on your device until you order</li>
        <li>No file? <a href="contact.html">We design it for you</a></li>
      </ul>
    </div>
  </div>
</section>

<section class="stats" aria-label="Key facts">
  <div class="wrap">
    <div class="stat"><strong>${money(P.minPerPart)}</strong><span>Smallest part price${P.minOrder ? "" : ", no minimum order"}</span></div>
    <div class="stat"><strong>${expressParts ? `${expressParts[1]}–${expressParts[2]}` : esc(express.days)}</strong><span>${expressParts ? esc(expressParts[3]) + ", " : ""}${esc(express.label.toLowerCase())} service</span></div>
    <div class="stat"><strong>${COLS.length}</strong><span>Colours in ${FAMS.length} finishes${MIX ? ", or mixed to order" : ""}</span></div>
    <div class="stat"><strong>${Math.max(...P.buildVolumeMm)} mm</strong><span>Largest part in one piece</span></div>
  </div>
</section>
${C.proof.length ? `<section class="rule-top" aria-label="Track record"><div class="wrap">${features(C.proof.map((p) => `<div class="feature"><strong class="display" style="font-size:2.6rem">${esc(p.value)}</strong><p>${esc(p.label)}</p></div>`))}</div></section>` : ""}
<div class="marquee" aria-hidden="true"><div>${marquee}${marquee}${marquee}${marquee}</div></div>

<section>
  <div class="wrap">
    <div class="section-head"><p class="eyebrow">Where to start</p><h2>Three ways in.</h2></div>
    <div class="ways">
      <a class="way" href="quote.html" data-art-host>
        <div class="art-box">${art({ model: "gears", colour: "Orange", label: "A pair of gears, drawn as a 3D model" })}${RENDER}</div>
        <div class="body"><span class="key">A</span><h3>I have a 3D file</h3><p>Get an instant price, choose the material, colour and lead time, and send the order.</p><span class="more">Price my file →</span></div>
      </a>
      <a class="way" href="contact.html?type=design">
        <div class="art-box sketch-box">${SKETCH}</div>
        <div class="body"><span class="key">B</span><h3>I have an idea or a sketch</h3><p>We turn drawings, measurements or photos into a printable model, then print it.</p><span class="more">Describe the project →</span></div>
      </a>
      <a class="way" href="contact.html?type=replicate" data-art-host>
        <div class="art-box">${art({ model: "knob", colour: "Grey", gloss: 0.2, label: "A replacement control knob, drawn as a 3D model" })}${RENDER}</div>
        <div class="body"><span class="key">C</span><h3>I need to copy or replace a part</h3><p>Send the original or photos with dimensions and we will reproduce it.</p><span class="more">Replace a part →</span></div>
      </a>
    </div>
  </div>
</section>

<section class="dark">
  <div class="wrap">
    <div class="section-head"><p class="eyebrow">How it works</p><h2>File to doorstep in four steps.</h2></div>
    <ol class="steps">
      <li><div class="ico">${ICON.drop}</div><h3>Drop your file</h3><p>STL, OBJ or 3MF. It is measured on your device and checked for holes and size.</p></li>
      <li><div class="ico">${ICON.sliders}</div><h3>Choose the options</h3><p>Material, colour and finish, strength, quantity and lead time. The price updates as you change them.</p></li>
      <li><div class="ico">${ICON.check}</div><h3>We check and confirm</h3><p>A person looks at every order before it is printed. You pay only after we confirm.</p></li>
      <li><div class="ico">${ICON.box}</div><h3>Printed, inspected, sent</h3><p>Parts are inspected by hand and sent by tracked delivery${P.delivery.some((d) => d.id === "collect") ? ", or collected from the studio" : ""}.</p></li>
    </ol>
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head split"><div><p class="eyebrow">Prices in plain figures</p><h2>You pay for the plastic. That is it.</h2><p class="lede">Machine time, labour and inspection are inside the rate per gram. Drag the slider to see what a part costs in each material.</p></div><a class="btn" href="pricing.html">Full price list</a></div>
    <div class="price-grid">
      ${weigh()}
      <div>${tiers}${checked}</div>
    </div>
  </div>
</section>

<section class="rule-top">
  <div class="wrap">
    <div class="section-head split"><div><p class="eyebrow">Materials</p><h2>${Word(C.materials.length)} materials, each for a real job.</h2></div><a class="btn" href="materials.html">Compare them</a></div>
    <div class="mats">
      ${C.materials.map((m) => `<a class="mat" href="materials.html#${m.id}" data-art-host><div class="art-box">${matArt(m)}${RENDER}</div><div class="body"><div class="top"><h3>${esc(m.name)}</h3><span class="tag">${esc(m.process)}</span></div><p>${esc(m.summary)}</p><div class="foot"><p class="rate">${money(m.ratePerGram)} <small>per gram</small></p>${chips(m)}</div></div></a>`).join("\n      ")}
    </div>
  </div>
</section>

<section class="dark colour-band">
  <div class="wrap">
    <div class="section-head split"><div><p class="eyebrow">Colour and finish</p><h2>${COLS.length} colours. ${FAMS.length} finishes.${MIX ? " Or mix your own." : ""}</h2><p class="lede">Silk, metallic, translucent, glitter, glow in the dark, wood and stone. Try every one on a 3D part before you order.</p></div><a class="btn" href="colours.html">Open the colour lab</a></div>
    <div class="finish-row" data-rise="children">
      ${SHOWCASE.map(([name, model]) => { const c = colByName[name], k = COLS.filter((x) => x.family === c.family).length; return `<a class="finish" href="colours.html#fam-${c.family}" data-art-host><div class="art-box">${art({ model, colour: name, tone: "dark", label: `${An(MODEL_NAMES[model])} drawn in ${c.name.toLowerCase()}` })}${RENDER}</div><span class="finish-name">${esc(c.fam.name)}</span><span class="finish-count">${k} colour${k === 1 ? "" : "s"}</span></a>`; }).join("\n      ")}
    </div>
    ${MIX ? `<a class="mix-strip" href="colours.html#mix">
      <span class="mix-feeds" aria-hidden="true">${MIX.inputs.map((i) => `<i style="--c1:${i.hex}"></i>`).join("")}</span>
      <span class="mix-text"><strong>Colour mixed in the nozzle.</strong> Our printers blend ${MIX.inputs.map((i) => i.name.toLowerCase()).join(", ").replace(/, ([^,]*)$/, " and $1")} filament, so you are not limited to the colours on the shelf. Pick any colour and see the nearest blend they can make.</span>
      <span class="mix-bar" aria-hidden="true"></span>
      <span class="more">Mix a colour →</span>
    </a>` : ""}
  </div>
</section>

<section>
  <div class="wrap">
    <div class="section-head split"><div><p class="eyebrow">What we print</p><h2>From one-off fixes to full plates.</h2><p class="lede">${Word(Math.min(6, C.work.length))} kinds of job we take on. Drag a part to turn it.</p></div><a class="btn" href="work.html">See all work</a></div>
    <div class="gallery on-paper">${C.work.slice(0, 6).map(workCard).join("")}</div>
  </div>
</section>

${C.reviews.length ? `<section><div class="wrap"><div class="section-head"><p class="eyebrow">Reviews</p><h2>What customers say.</h2></div><div class="grid cols-3">${C.reviews.map((r) => `<figure class="card" style="margin:0"><blockquote style="margin:0"><p>“${esc(r.quote)}”</p></blockquote><figcaption class="muted"><strong>${esc(r.name)}</strong><br>${esc(r.role)}</figcaption></figure>`).join("")}</div></div></section>` : ""}

<section class="rule-top">
  <div class="wrap">
    <div class="section-head split"><div><p class="eyebrow">For business</p><h2>Built for repeat orders too.</h2></div><a class="btn" href="business.html">Business services</a></div>
    ${features([
      `<div class="feature"><div class="ico">${ICON.percent}</div><h3>Quantity discounts</h3><p>Up to ${pct(maxDiscount)} off, applied automatically in the quote.</p></div>`,
      C.offers.refundableSample.enabled && `<div class="feature"><div class="ico">${ICON.box}</div><h3>Sample before a batch</h3><p>Order one part first. Its cost comes off the batch when you go ahead.</p></div>`,
      C.offers.tradeAccount.enabled && `<div class="feature"><div class="ico">${ICON.doc}</div><h3>Trade accounts</h3><p>Purchase orders and ${C.offers.tradeAccount.creditDays}-day invoices for approved businesses.</p></div>`,
      C.offers.studentDiscount.enabled && `<div class="feature"><div class="ico">${ICON.cap}</div><h3>Student discount</h3><p>${C.offers.studentDiscount.percent}% off with a valid student email address.</p></div>`,
    ])}
  </div>
</section>

<section class="rule-top">
  <div class="wrap faq-grid">
    <div><p class="eyebrow">Questions</p><h2>Asked most often.</h2><p class="muted">Something else? <a href="contact.html">Ask a person</a>.</p></div>
    <div>${faqBlock(FAQ.slice(0, 6))}</div>
  </div>
</section>
${cta()}`,
});

/* ---------------- quote ---------------- */
pages.push({
  file: "quote.html",
  title: `Instant 3D printing quote | ${B.name}`,
  description: `Upload an STL, OBJ or 3MF file and get an exact 3D printing price in seconds. Priced on your device, nothing uploaded until you order.`,
  quote: true,
  body: `${pageHero({ eyebrow: "Instant quote", title: 'Drop a file. <span class="hot">See the price.</span>', lede: "Your file is measured in your browser. It is not sent to us until you send an order request." })}
<section class="pull-up"><div class="wrap">
  <div class="quote-box" data-quote aria-label="Instant quote"></div>
  <noscript><p class="callout">The quote tool needs JavaScript. You can also email your file to <a href="mailto:${esc(B.email)}">${esc(B.email)}</a> for a price.</p></noscript>
</div></section>
<section class="rule-top"><div class="wrap">
  <ol class="steps">
    <li><div class="ico">${ICON.check}</div><h3>What the tool checks</h3><p>Size against the build volume of ${P.buildVolumeMm.join(" × ")} mm, whether the mesh is watertight, and whether the units look right.</p></li>
    <li><div class="ico">${ICON.layers}</div><h3>How the price is worked out</h3><p>Solid volume × material density × fill gives the weight. Weight × the rate per gram gives the price, with a ${money(P.minPerPart)} minimum per part.</p></li>
    <li><div class="ico">${ICON.doc}</div><h3>STEP or IGES file?</h3><p>These are priced by a person. <a href="contact.html">Send it with the enquiry form</a> and we reply with a price, usually the same working day.</p></li>
  </ol>
</div></section>`,
});

/* ---------------- pricing ---------------- */
pages.push({
  file: "pricing.html",
  title: `3D printing prices | ${B.name}`,
  description: `Published 3D printing prices: rate per gram for every material, minimum part price ${money(P.minPerPart)}, lead-time options, quantity discounts and delivery.`,
  jsonld: [faqLd(FAQ)],
  body: `${pageHero({ eyebrow: "Pricing", title: 'Every price, <span class="hot">published.</span>', lede: "No quote forms to fill in and no waiting. These are the numbers the quote tool uses.", model: "gears", colour: "Orange", label: "A pair of gears, drawn as a 3D model" })}
<section><div class="wrap">
  <div class="section-head"><h2>Price by weight</h2><p class="lede">Machine time, labour and inspection are included. The smallest part costs ${money(P.minPerPart)}${P.minOrder ? ` and the minimum order is ${money(P.minOrder)}` : " and there is no minimum order"}.</p></div>
  <div class="price-grid">
    ${weigh()}
    <div class="table-wrap"><table><caption>Rate per gram</caption><thead><tr><th scope="col">Material</th><th scope="col">Process</th><th scope="col" class="num">Per gram</th></tr></thead><tbody>
    ${C.materials.map((m) => `<tr><th scope="row"><a href="materials.html#${m.id}">${esc(m.name)}</a></th><td>${esc(m.process)}</td><td class="num">${money(m.ratePerGram)}</td></tr>`).join("")}
    </tbody></table></div>
  </div>
  ${checked}
</div></section>
<section class="rule-top"><div class="wrap grid cols-2">
  <div><h2>Lead time</h2><p class="muted">Working days from confirmed order to dispatch.</p>${tiers}</div>
  <div><h2>Quantity discounts</h2><p class="muted">Per identical part, applied automatically. No part drops below the ${money(P.minPerPart)} minimum.</p><div class="table-wrap"><table><thead><tr><th scope="col">Quantity</th><th scope="col" class="num">Discount</th></tr></thead><tbody>${qtyRows}</tbody></table></div></div>
</div></section>
<section class="rule-top"><div class="wrap grid cols-2" style="align-items:start">
  <div class="table-wrap"><table><caption>Worked examples in ${esc(dm.name)}</caption><thead><tr><th scope="col">Part</th><th scope="col" class="num">Weight</th><th scope="col" class="num">Price</th><th scope="col"></th></tr></thead><tbody>${exampleRows(dm)}</tbody></table></div>
  <div class="grid">
    <div class="table-wrap"><table><caption>Post-processing</caption><thead><tr><th scope="col">Finish</th><th scope="col" class="num">Added cost</th></tr></thead><tbody>${P.finishes.map((f) => `<tr><th scope="row">${esc(f.label)}</th><td class="num">${f.percent || f.perPart ? `${f.percent ? "+" + pct(f.percent) : ""}${f.percent && f.perPart ? " and " : ""}${f.perPart ? money(f.perPart) + " per part" : ""}` : "Included"}</td></tr>`).join("")}</tbody></table></div>
    <div class="table-wrap"><table><caption>Delivery</caption><thead><tr><th scope="col">Service</th><th scope="col" class="num">Price</th></tr></thead><tbody>${P.delivery.map((d) => `<tr><th scope="row">${esc(d.label)}</th><td class="num">${d.price ? money(d.price) : "Free"}</td></tr>`).join("")}</tbody></table></div>
    ${P.freeDeliveryOver ? `<p class="checked" style="margin:0">${esc(P.delivery[0].label)} is free on orders of ${money(P.freeDeliveryOver)} or more.</p>` : ""}
  </div>
</div></section>
<section class="rule-top" id="colour-prices"><div class="wrap">
  <div class="section-head split"><div><h2>Special colours and finishes</h2><p class="lede">Plain colours cost the material's rate per gram. Special filament costs more to buy, so these finishes add a percentage to that rate.</p></div><a class="btn" href="colours.html">See every colour</a></div>
  <div class="table-wrap"><table><thead><tr><th scope="col">Finish</th><th scope="col">What it is</th><th scope="col" class="num">Colours</th><th scope="col" class="num">Added per gram</th></tr></thead><tbody>
  ${FAMS.map((f) => `<tr><th scope="row"><a href="colours.html#fam-${f.id}">${esc(f.name)}</a></th><td>${esc(f.line)}${f.weight ? ` <strong>Parts weigh about ${f.weight > 1 ? f.weight + " times as much as in plain plastic" : Math.round((1 - f.weight) * 100) + "% less than in plain plastic"}, and the price follows the weight.</strong>` : ""}</td><td class="num">${COLS.filter((c) => c.family === f.id).length}</td><td class="num">${f.uplift ? "+" + pct(f.uplift) : "Included"}</td></tr>`).join("")}
  ${MIX ? `<tr><th scope="row"><a href="colours.html#mix">Mixed to order</a></th><td>The nearest shade our printers can blend from ${MIX.inputs.map((i) => i.name.toLowerCase()).join(", ").replace(/, ([^,]*)$/, " and $1")}. Offered in ${MIX.materials.map((id) => matById[id].name).join(", ")}.</td><td class="num">Nearest blend</td><td class="num">${MIX.uplift ? "+" + pct(MIX.uplift) : "Included"}</td></tr>` : ""}
  </tbody></table></div>
  ${checked}
</div></section>
<section class="dark"><div class="wrap">
  <div class="section-head"><p class="eyebrow">No file yet?</p><h2>Typical project costs.</h2><p class="lede">Guide figures for work that includes design. We confirm a fixed price before starting.</p></div>
  <div class="table-wrap"><table><thead><tr><th scope="col">Project</th><th scope="col" class="num">Typical cost</th><th scope="col">What that covers</th></tr></thead><tbody>${C.projectCosts.map((p) => `<tr><th scope="row">${esc(p.name)}</th><td class="num">${esc(p.range)}</td><td>${esc(p.note)}</td></tr>`).join("")}</tbody></table></div>
</div></section>
<section><div class="wrap faq-grid"><div><p class="eyebrow">Questions</p><h2>About pricing.</h2></div><div>${faqBlock(FAQ)}</div></div></section>
${cta("Get the exact price for your part.")}`,
});

/* ---------------- materials ---------------- */
const SOFT = C.materials.filter((m) => m.shore && /A$/i.test(m.shore)).sort((a, b) => parseFloat(a.shore) - parseFloat(b.shore));
pages.push({
  file: "materials.html",
  title: `3D printing materials compared | ${B.name}`,
  description: `Compare ${C.materials.map((m) => m.name).join(", ")}: strength, heat resistance, detail, outdoor use, flexibility, colours and price per gram.`,
  body: `${pageHero({ eyebrow: "Materials", title: 'Pick the right material <span class="hot">in a minute.</span>', lede: "Rigid, tough, outdoor, springy or soft and stretchy. Compare them side by side, then read the detail on the one that fits.", model: "vase", colour: "Orange", gloss: 0.55, label: "A twist vase, drawn as a 3D model" })}
<section><div class="wrap">
  <div class="table-wrap"><table><thead><tr><th scope="col">Material</th><th scope="col">Strength</th><th scope="col">Heat</th><th scope="col">Detail</th><th scope="col">Outdoor</th><th scope="col">Flexible</th><th scope="col" class="num">Per gram</th></tr></thead><tbody>
  ${C.materials.map((m) => `<tr><th scope="row"><a href="#${m.id}">${esc(m.name)}</a></th><td>${dots(m.strength)}</td><td>${dots(m.heat)}</td><td>${dots(m.detail)}</td><td>${dots(m.outdoor)}</td><td>${dots(m.flexible)}</td><td class="num">${money(m.ratePerGram)}</td></tr>`).join("")}
  </tbody></table></div>
  ${checked}
</div></section>
<section class="rule-top"><div class="wrap">
  <div class="section-head"><h2>In detail</h2><p class="muted">Each picture is drawn in that material's own finish. Drag to turn it.</p></div>
  <div class="mats">
  ${C.materials.map((m) => { const list = colsFor(m.id), show = list.slice(0, 9); return `<article class="mat" id="${m.id}" data-art-host><div class="art-box">${matArt(m)}${RENDER}</div><div class="body"><div class="top"><h3>${esc(m.name)}</h3><span class="tag">${esc(m.process)}${m.shore ? " · Shore " + esc(m.shore) : ""}</span></div><p>${esc(m.summary)}</p><p class="rate">${money(m.ratePerGram)} <small>per gram · ${m.density} g/cm³</small></p><ul class="colour-list">${show.map((c) => `<li>${sw(c)}${esc(c.name)}</li>`).join("")}</ul><a class="more" href="colours.html#for-${m.id}">${list.length > show.length ? `All ${colourCount(m)}` : "See them in 3D"} →</a></div></article>`; }).join("\n  ")}
  </div>
</div></section>
${SOFT.length ? `<section class="dark" id="flexible"><div class="wrap">
  <div class="section-head"><p class="eyebrow">Soft and flexible</p><h2>From firm rubber to very soft.</h2><p class="lede">Hardness is measured on the Shore A scale: the lower the number, the softer the part. Wall thickness and infill change the feel as well, so the same material can be made firmer or softer.</p></div>
  <div class="flex-grid">
    <div class="squeeze">
      <div class="art-box on-dark" data-art-host>${art({ model: "bellows", colour: SOFT[0].swatch, gloss: 0.05, tone: "dark", label: "A soft bellows that squashes when pressed, drawn as a 3D model", attrs: " data-squeeze" })}<span class="chip">Illustration, not a test result</span></div>
      <div class="squeeze-row" role="group" aria-label="Press the part to compare the grades">
        ${SOFT.map((m) => `<button type="button" class="btn small" data-press="${Math.max(0.08, Math.min(0.5, (104 - parseFloat(m.shore)) / 68)).toFixed(2)}" data-color="${hexOf(m.swatch)}">Press ${esc(m.name)}</button>`).join("")}
      </div>
      <p class="hint">Hold a button to press the part. The softer grade gives more under the same push.</p>
    </div>
    <div class="flex-info">
      <div class="scale" role="img" aria-label="Shore A hardness scale from 60, very soft, to 100, hard rubber. ${SOFT.map((m) => `${m.name} is at ${parseFloat(m.shore)}`).join(". ")}.">
        <div class="scale-bar">${SOFT.map((m) => `<span class="scale-mark" style="--at:${((parseFloat(m.shore) - 60) / 40 * 100).toFixed(1)}%"><b>${esc(m.name)}</b></span>`).join("")}</div>
        <div class="scale-ticks">${[60, 70, 80, 90, 100].map((v) => `<span>${v}A</span>`).join("")}</div>
        <div class="scale-refs"><span>70A · about a tyre tread</span><span>80A · about a shoe heel</span><span>95A · about a trolley wheel</span></div>
      </div>
      <p class="hint">The everyday comparisons are a rough guide, not a measurement.</p>
      <ul class="ticks">
        ${SOFT.map((m) => `<li><strong>${esc(m.name)}.</strong> ${esc(m.summary)}</li>`).join("")}
        ${matById.gflex ? `<li><strong>${esc(matById.gflex.name)}</strong> is not on this scale. It is a springy rigid plastic, not a rubber: it flexes and snaps back, and how far it bends is set by wall thickness.</li>` : ""}
        <li><strong>Designing soft parts.</strong> Keep walls 1.2 mm or thicker and prefer shapes that need no supports, because supports are hard to remove cleanly from soft plastic. Soft grades print slowly, so allow a little longer.</li>
      </ul>
    </div>
  </div>
</div></section>` : ""}
${C.testedOnRequest ? `<section id="tested"><div class="wrap">
  <div class="section-head"><p class="eyebrow">Children's products</p><h2>Filaments whose makers publish an EN 71-3 result.</h2><p class="lede">On request we print in filaments whose manufacturers state a result against EN 71-3, the part of the European toy standard that limits migration of certain elements such as lead and cadmium.</p></div>
  <div class="grid cols-2" style="align-items:start">
    ${TESTED.length ? `<div class="table-wrap"><table><thead><tr><th scope="col">Filament</th><th scope="col">What the maker states</th><th scope="col">Colours</th></tr></thead><tbody>
    ${TESTED.map((t) => `<tr><th scope="row">${esc(t.product)}<br><span class="muted" style="font-weight:400">${esc(t.maker)}</span></th><td>${esc(t.claim)}<br><span class="muted">${esc(t.document)}</span></td><td>${esc(t.colours)}</td></tr>`).join("")}
    </tbody></table></div>` : `<div class="card"><h3>How it works</h3><ul class="ticks">
      <li>Tell us what the part is for and the colour you want.</li>
      <li>Before we print, we send you the filament maker's own EN 71-3 report or statement for that filament and colour, so you can read it yourself.</li>
      <li>If the maker has no result for the colour you want, we say so and offer the nearest colour that has one.</li>
    </ul><a class="more" href="contact.html">Ask about a filament →</a></div>`}
    <div class="card"><h3>What that does and does not mean</h3><ul class="ticks">
      <li>The result applies to the filament, in the specific colours the manufacturer tested. We tell you which material and colour we used and share the manufacturer's report or statement where one is published.</li>
      <li>EN 71-3 is one part of toy safety. It does not cover small parts, sharp edges, strength or flammability.</li>
      <li>It does not make a printed item a tested, certified, CE marked or UKCA marked toy.</li>
    </ul></div>
  </div>
  <div class="callout" style="margin-top:1.25rem"><p><strong>Planning to sell printed items as toys?</strong> Anything intended for play by children under 14 counts. You are normally the legal manufacturer, so the safety assessment, any testing of the finished toy, the technical file, the declaration of conformity, UKCA or CE marking and labelling are your responsibility. A filament's EN 71-3 report supports that file but does not replace it. Speak to your local Trading Standards before you sell.</p></div>
</div></section>` : ""}
<section class="rule-top"><div class="wrap"><div class="callout"><p><strong>Not sure which to choose?</strong> Tell us what the part does and where it lives. We will recommend a material and explain why. <a href="contact.html">Ask us</a>.</p></div></div></section>
${cta()}`,
});

/* ---------------- colours ---------------- */
const SHAPES = [["vase", "Vase"], ["knot", "Knot"], ["gears", "Gears"], ["knob", "Knob"], ["shade", "Shade"], ["enclosure", "Box"]];
const first = colByName[C.defaultColour] || COLS[0];
const groups = [...new Set(FAMS.map((f) => f.group))];
const list = (names) => names.join(", ").replace(/, ([^,]*)$/, " and $1");
const famBlock = (f) => {
  const rows = COLS.filter((c) => c.family === f.id), mats = C.materials.filter((m) => rows.some((c) => c.materials.includes(m.id)));
  return `<section class="fam" id="fam-${f.id}" data-fam="${f.id}">
        <div class="fam-head"><h4>${esc(f.name)} <small><span data-fam-count>${rows.length}</span> colour${rows.length === 1 ? "" : "s"}</small></h4><span class="tag${f.uplift ? " up" : ""}">${upliftText(f.uplift)}</span></div>
        <p class="fam-line">${esc(f.line)}</p>
        <div class="swatches">${rows.map((c) => `<button type="button" class="swatch-btn" data-i="${c.i}" data-m="${c.materials.join(" ")}" aria-pressed="${c === first}">${sw(c)}<span class="sw-name">${esc(c.name)}</span></button>`).join("")}</div>
        <details class="fam-more"><summary>Good to know</summary>${f.caveat ? `<p>${esc(f.caveat)}</p>` : ""}<p><strong>Best for:</strong> ${esc(f.best)}</p><p><strong>Printed in:</strong> ${esc(list(mats.map((m) => m.name)))}.</p></details>
      </section>`;
};
pages.push({
  file: "colours.html",
  title: `3D printing colours and finishes | ${B.name}`,
  description: `${COLS.length} colours in ${FAMS.length} finishes: silk, metallic, translucent, glitter, glow in the dark, wood and stone.${MIX ? " Or pick any colour and see the nearest blend our mixing printers can make." : ""} Try each one on a 3D part.`,
  lab: true,
  body: `${pageHero({ eyebrow: "Colours and finishes", title: `${COLS.length} colours. <span class="hot">${MIX ? "Or mix your own." : `${FAMS.length} finishes.`}</span>`, lede: `Every colour and special finish we print, drawn on a 3D part you can turn.${MIX ? " If the shade you want is not here, our mixing printers can blend the nearest shade to it." : ""}`, model: "rings", colour: "Orange", colours: ["Red", "Orange", "Sunflower yellow", "Bright green", "Sky blue", "Purple"], label: "A set of stacking rings in six colours, drawn as a 3D model" })}
<section class="dark lab-sec"><div class="wrap">
  <div class="lab" data-lab>
    <div class="lab-stage">
      <div class="art-box on-dark" data-art-host>
        ${art({ model: "vase", colour: first.name, gloss: 0.4, tone: "dark", spin: "auto", label: "A 3D drawing of a part in the colour you choose. Drag to turn it.", attrs: ' id="lab-art" data-intro="off"' })}
        <span class="chip">Render</span>
        <button type="button" class="lab-night" data-lab-night hidden>Lights off</button>
        <div class="lab-cap"><span data-lab-cap>${esc(first.name)}</span><a class="btn primary small" data-lab-capgo href="quote.html">Price it <span class="arr" aria-hidden="true">→</span></a></div>
      </div>
      <div class="lab-shapes" role="group" aria-label="Shape to draw">${SHAPES.map(([id, t], i) => `<button type="button" data-lab-shape="${id}" aria-pressed="${i === 0}">${t}</button>`).join("")}</div>
      <div class="lab-pick">
        <div class="lab-pick-top"><span data-lab-sw>${sw(first, "big")}</span><div><p class="lab-fam" data-lab-fam>${esc(first.fam.name)}</p><h2 class="lab-name" data-lab-name>${esc(first.name)}</h2></div></div>
        <p class="lab-line" data-lab-line>${esc(first.fam.line)}</p>
        <dl class="lab-facts">
          <div><dt>Printed in</dt><dd data-lab-mats>${esc(list(first.materials.map((id) => matById[id].name)))}</dd></div>
          <div><dt>Price</dt><dd data-lab-price>${upliftText(first.fam.uplift)}</dd></div>
          <div><dt>Availability</dt><dd data-lab-stock>${first.stock === "shelf" ? "On the shelf" : "Ordered in"}</dd></div>
        </dl>
        <p class="lab-caveat" data-lab-caveat${first.fam.caveat ? "" : " hidden"}>${esc(first.fam.caveat)}</p>
        <a class="btn primary" data-lab-go href="quote.html">Price my part in this colour <span class="arr" aria-hidden="true">→</span></a>
      </div>
    </div>
    <div class="lab-panel">
      <div class="lab-tabs" role="tablist" aria-label="Ways to choose a colour">
        <button type="button" role="tab" id="tab-stock" aria-controls="pane-stock" aria-selected="true">Colours and finishes <small>${COLS.length}</small></button>
        ${MIX ? `<button type="button" role="tab" id="tab-mix" aria-controls="pane-mix" aria-selected="false">Mix any colour</button>` : ""}
      </div>
      <div class="lab-pane" id="pane-stock" role="tabpanel" aria-labelledby="tab-stock">
        <div class="lab-filter"><label for="lab-mat">Show colours for</label><select id="lab-mat"><option value="">Every material</option>${C.materials.map((m) => `<option value="${m.id}">${esc(m.name)} (${colsFor(m.id).length})</option>`).join("")}</select></div>
        ${groups.map((g) => `<div class="fam-group" data-group><h3 class="lab-group">${esc(g)}</h3>
        ${FAMS.filter((f) => f.group === g).map(famBlock).join("\n      ")}</div>`).join("\n        ")}
      </div>
      ${MIX ? `<div class="lab-pane" id="pane-mix" role="tabpanel" aria-labelledby="tab-mix">
        <div id="mix" class="mix-intro"><h3 class="lab-group">Mix any colour</h3><p>Our mixing printers blend ${list(MIX.inputs.map((i) => i.name.toLowerCase()))} filament in the nozzle. Choose any colour and we show the nearest blend they can make, with its recipe. The preview is worked out from the colours of our filaments, so treat it as a guide.</p></div>
        <div data-lab-mix><p class="callout">The colour mixer needs JavaScript. Tell us the colour you want in the <a href="contact.html">enquiry form</a> and we will send the nearest blend.</p></div>
      </div>` : ""}
    </div>
  </div>
</div></section>
<section><div class="wrap">
  <div class="section-head"><p class="eyebrow">Before you choose</p><h2>What a screen cannot show.</h2></div>
  ${features([
    `<div class="feature"><div class="ico">${ICON.layers}</div><h3>Colours are a guide</h3><p>Plastic varies with the batch, the lighting, the layer height and the thickness of the wall. Translucent colours look clear in thin walls and frosted in thick ones.</p></div>`,
    MIX && `<div class="feature"><div class="ico">${ICON.sliders}</div><h3>A blend is the nearest shade, not an exact one</h3><p>A mixed colour is the nearest shade ${word(MIX.inputs.length)} filaments can make in steps of ${MIX.fine || MIX.step}%. We show how close it is, and never promise a match to a paint chart or brand colour.</p></div>`,
    C.offers.colourChip && C.offers.colourChip.enabled && `<div class="feature"><div class="ico">${ICON.box}</div><h3>See it in plastic first</h3><p>For a colour that has to match, ask for a small printed chip before the job is printed.</p><a class="more" href="contact.html?type=samples">Ask for a printed chip →</a></div>`,
    `<div class="feature"><div class="ico">${ICON.check}</div><h3>Special finishes have limits</h3><p>Silk and wood-filled are decorative, not structural. Glitter and glow print through a wider nozzle. Each finish lists its limits under “Good to know”.</p></div>`,
  ])}
  ${checked}
</div></section>
${cta("Found your colour?", "Drop your file and choose the colour and finish in the quote tool.")}`,
});

/* ---------------- design guide ---------------- */
pages.push({
  file: "design-guide.html",
  title: `3D printing design guide and file checklist | ${B.name}`,
  description: `Minimum wall thickness, hole sizes, clearances and text sizes for FDM and resin printing, plus a file checklist to run before you upload.`,
  body: `${pageHero({ eyebrow: "Design guide", title: 'Design it so it prints <span class="hot">first time.</span>', lede: "The numbers we work to, and the checks to run before you upload.", model: "enclosure", colour: "Grey", gloss: 0.2, label: "An enclosure and its lid, drawn as a 3D model" })}
<section><div class="wrap">
  <div class="section-head"><h2>Minimum sizes</h2><p class="lede">Each drawing shows the FDM minimum. The largest part in one piece is ${P.buildVolumeMm.join(" × ")} mm. Larger parts are printed in sections and joined.</p></div>
  <div class="figs">
  ${DESIGN_RULES.map((r) => `<figure class="fig"><svg viewBox="0 0 160 110" role="img" aria-label="Diagram: ${esc(r.name.toLowerCase())}">${FIG[r.key]}</svg><figcaption><h3>${esc(r.name)}</h3><dl><dt>FDM</dt><dd>${esc(r.fdm)}</dd><dt>Resin</dt><dd>${esc(r.resin)}</dd></dl><p>${esc(r.note)}</p></figcaption></figure>`).join("\n  ")}
  </div>
</div></section>
<section class="dark"><div class="wrap">
  <div class="section-head"><p class="eyebrow">Before you upload</p><h2>Seven-point file checklist.</h2></div>
  <ol class="steps">
    <li><h3>Units are millimetres</h3><p>A part that shows as 0.05 mm or 2,000 mm wide was exported in the wrong units.</p></li>
    <li><h3>The mesh is watertight</h3><p>No holes, no gaps between surfaces. The quote tool counts open edges for you.</p></li>
    <li><h3>One body per file</h3><p>Upload separate parts as separate files so each is oriented and priced properly.</p></li>
    <li><h3>Walls have thickness</h3><p>Surfaces with zero thickness cannot be printed. Check against the drawings above.</p></li>
    <li><h3>It fits the printer</h3><p>Or tell us where you would like the split lines if it does not.</p></li>
    <li><h3>Resolution is sensible</h3><p>Export curves fine enough to look smooth, but keep files under 100 MB.</p></li>
    <li><h3>Critical dimensions are noted</h3><p>Tell us which faces or holes matter and we orient the part to protect them.</p></li>
  </ol>
</div></section>
<section><div class="wrap grid cols-2">
  <div class="card"><h3>If your file does not meet the guide</h3><p class="muted">We tell you before taking payment. Small faults are repaired free of charge. Larger changes are quoted as design work.</p></div>
  <div class="card"><h3>Tolerances</h3><p class="muted">Typically ±0.2 mm, or ±0.2% on larger dimensions. Holes print slightly undersize. Allow for drilling or reaming where fit matters.</p></div>
</div></section>
${cta("Check your file now.", "The quote tool runs the size and watertight checks instantly.")}`,
});

/* ---------------- work ---------------- */
const cats = [...new Set(C.work.map((w) => w.category))];
pages.push({
  file: "work.html",
  title: `What we print | ${B.name}`,
  description: `The kinds of part ${B.name} makes: prototypes, functional parts, models, props, batch production and replacement parts.`,
  body: `${pageHero({ eyebrow: "Work", title: 'Made <span class="hot">here.</span>', lede: "The kinds of job that leave the studio. Filter by what you have in mind, and drag a part to turn it.", model: "knot", colour: "Blue", gloss: 0.45, label: "A display piece on a stand, drawn as a 3D model" })}
<section class="dark" style="padding-top:0"><div class="wrap">
  <div class="filters" role="group" aria-label="Filter by kind of job"><button type="button" aria-pressed="true" data-filter="*">Everything</button>${cats.map((c) => `<button type="button" aria-pressed="false" data-filter="${esc(c)}">${esc(c)}</button>`).join("")}</div>
  <div class="gallery" id="work-grid">${C.work.map(workCard).join("")}</div>
</div></section>
${cta("What are you making?", "Start with a file, a sketch or a broken part.")}`,
});

/* ---------------- business ---------------- */
pages.push({
  file: "business.html",
  title: `Batch production and trade accounts | ${B.name}`,
  description: `Batch 3D printing with quantity discounts up to ${pct(maxDiscount)}, sample parts before a run, purchase orders and trade accounts.`,
  body: `${pageHero({ eyebrow: "For business", title: 'One prototype <span class="hot">or a full run.</span>', lede: "The same instant pricing, with the paperwork and terms a business needs.", model: "spacers", colour: "White", gloss: 0.2, label: "A plate of identical spacers, drawn as a 3D model" })}
<section><div class="wrap grid cols-2" style="align-items:start">
  <div>
    <h2>Batch production</h2>
    <p class="lede" style="margin-bottom:2.2rem">Runs of identical parts straight from your file, with no tooling${P.setupPerLine ? "" : " and no set-up charge"}. Change the design between batches at no cost.</p>
    <ol class="steps column">
      <li><h3>Price the run</h3><p>Enter the quantity in the quote tool. Discounts apply automatically, down to the minimum part price.</p></li>
      <li><h3>Approve a sample</h3><p>${C.offers.refundableSample.enabled ? "Order one part first. Its cost is taken off the batch when you go ahead." : "Order one part first to check fit and finish."}</p></li>
      <li><h3>We print and inspect</h3><p>Every part is checked by hand before it is packed.</p></li>
      <li><h3>Delivered together or in stages</h3><p>Take the whole run at once or have it delivered in stages as you need it.</p></li>
    </ol>
  </div>
  <div><div class="table-wrap"><table><caption>Quantity discounts</caption><thead><tr><th scope="col">Quantity</th><th scope="col" class="num">Discount</th></tr></thead><tbody>${qtyRows}</tbody></table></div>${checked}</div>
</div></section>
<section class="rule-top"><div class="wrap">
  <div class="section-head"><h2>Accounts and offers</h2></div>
  ${features([
    C.offers.tradeAccount.enabled && `<div class="feature" id="trade"><div class="ico">${ICON.doc}</div><h3>Trade account</h3><p>Order against a purchase order and pay by invoice on ${C.offers.tradeAccount.creditDays}-day terms. No fee and no minimum spend.</p><a class="more" href="contact.html?type=trade">Apply for an account →</a></div>`,
    C.offers.samplePack.enabled && `<div class="feature" id="samples"><div class="ico">${ICON.layers}</div><h3>Sample pack</h3><p>A piece of each material and a selection of finishes${C.offers.samplePack.price ? ` for ${money(C.offers.samplePack.price)}` : ", free for businesses"}. See and handle the quality before you order.</p><a class="more" href="contact.html?type=samples">Request a sample pack →</a></div>`,
    C.offers.studentDiscount.enabled && `<div class="feature" id="students"><div class="ico">${ICON.cap}</div><h3>Student discount</h3><p>${C.offers.studentDiscount.percent}% off for students. Mention your course and order from your university email address.</p><a class="more" href="contact.html?type=student">Claim the discount →</a></div>`,
    `<div class="feature"><div class="ico">${ICON.lock}</div><h3>Confidentiality</h3><p>Files are used only to make your parts and are deleted on request. We sign non-disclosure agreements.</p></div>`,
    `<div class="feature"><div class="ico">${ICON.doc}</div><h3>Paperwork</h3><p>Quotes, invoices and delivery notes as PDFs. Material data sheets on request.</p></div>`,
    `<div class="feature"><div class="ico">${ICON.chat}</div><h3>A person to talk to</h3><p>Email ${esc(B.email)}${B.phone ? ` or call ${esc(B.phone)}` : ""}. ${esc(B.hours)}.</p></div>`,
  ])}
</div></section>
${cta("Price a batch in seconds.", "Set the quantity in the quote tool to see the discount.")}`,
});

/* ---------------- contact ---------------- */
const TYPES = [
  ["print", "Print parts", "I have a 3D file, or nearly have one"],
  ["design", "Design a part", "I have an idea, drawing or measurements"],
  ["replicate", "Copy or replace a part", "I have the original or photos of it"],
  C.offers.tradeAccount.enabled && ["trade", "Trade account", "I want to order on account"],
  (C.offers.samplePack.enabled || (C.offers.colourChip && C.offers.colourChip.enabled)) && ["samples", "Samples or a colour chip", "I want to see the materials or a colour first"],
  C.offers.studentDiscount.enabled && ["student", "Student discount", "I am ordering for a course project"],
  ["other", "Something else", "Or I am not sure yet"],
].filter(Boolean);
pages.push({
  file: "contact.html",
  title: `Contact and project enquiry | ${B.name}`,
  description: `Tell ${B.name} about your project. Send a file, a sketch or photos and get a reply with a price.`,
  body: `${pageHero({ eyebrow: "Contact", title: 'Tell us about <span class="hot">your project.</span>', lede: "Four short questions. We reply by email, usually the same working day.", model: "terrain", colour: "White", gloss: 0.2, label: "A terrain model, drawn in 3D" })}
<section><div class="wrap grid cols-2" style="align-items:start">
  <form class="form card" id="enquiry" novalidate>
    <fieldset class="wide"><legend>1. What do you need?</legend><div class="choices">
      ${TYPES.map(([id, t, s], i) => `<div class="choice"><input type="radio" name="type" id="t-${id}" value="${t}"${i === 0 ? " checked" : ""}><label for="t-${id}"><strong>${t}</strong><span>${s}</span></label></div>`).join("")}
    </div></fieldset>
    <div class="field wide"><label for="e-desc">2. Describe it</label><textarea id="e-desc" name="description" rows="5" placeholder="What is it, what does it do, roughly how big is it, and how many do you need?" required></textarea></div>
    <div class="field"><label for="e-budget">3. Budget</label><select id="e-budget" name="budget"><option>Not sure yet</option><option>Under £50</option><option>£50 to £200</option><option>£200 to £1,000</option><option>Over £1,000</option></select></div>
    <div class="field"><label for="e-deadline">4. Deadline</label><select id="e-deadline" name="deadline"><option>No fixed deadline</option><option>As soon as possible</option><option>Within a week</option><option>Within a month</option></select></div>
    <div class="field"><label for="e-name">Your name</label><input id="e-name" name="name" autocomplete="name" required></div>
    <div class="field"><label for="e-email">Email</label><input id="e-email" name="email" type="email" autocomplete="email" required></div>
    <div class="field wide"><label for="e-files">Files (optional): 3D files, drawings or photos</label><input id="e-files" name="files" type="file" multiple></div>
    <div class="wide"><button class="btn primary" type="submit">Send enquiry <span class="arr" aria-hidden="true">→</span></button></div>
    <p class="q-status wide" role="status" aria-live="polite"></p>
  </form>
  <div class="grid">
    <div class="card"><h2 style="font-size:1.8rem">Reach us directly</h2><p><a href="mailto:${esc(B.email)}">${esc(B.email)}</a>${B.phone ? `<br><a href="tel:${esc(B.phone.replace(/\s/g, ""))}">${esc(B.phone)}</a>` : ""}</p><p class="muted">${esc(B.hours)}</p>${B.address ? `<p class="muted">${esc(B.address)}</p>` : ""}</div>
    <div class="card"><h2 style="font-size:1.8rem">What helps us quote quickly</h2><ul class="ticks"><li>A 3D file, sketch or photos with a ruler in shot</li><li>Overall size and the dimensions that matter</li><li>What the part does and where it will be used</li><li>How many you need and when</li></ul></div>
    <div class="card"><h2 style="font-size:1.8rem">Already have a file?</h2><p class="muted">The quote tool gives an exact price in seconds.</p><a class="more" href="quote.html">Get instant quote →</a></div>
  </div>
</div></section>`,
});

/* ---------------- legal placeholders and 404 ---------------- */
const legal = (file, title, intro) => pages.push({
  file, title: `${title} | ${B.name}`, description: `${title} for ${B.name}.`,
  body: `${pageHero({ eyebrow: "Small print", title, lede: intro })}<section><div class="wrap"><div class="callout"><p><strong>Draft.</strong> Replace this page with your own ${title.toLowerCase()} text before launch. It should be written or reviewed by someone qualified to do so.</p></div></div></section>`,
});
legal("privacy.html", "Privacy", "This site sets no cookies and loads nothing from third parties. Files are read on your device until you choose to send them.");
legal("terms.html", "Terms", "The terms that apply to orders.");
pages.push({ file: "404.html", title: `Page not found | ${B.name}`, description: "Page not found.", body: `${pageHero({ eyebrow: "404", title: 'That page is <span class="hot">not here.</span>', lede: "The link may be old, or the page has moved.", model: "knob", colour: "Yellow", label: "A control knob, drawn as a 3D model" })}<section><div class="wrap"><div class="cta-row" style="margin-top:0"><a class="btn primary" href="index.html">Go to the homepage</a><a class="btn" href="quote.html">Get instant quote</a></div></div></section>` });

/* ---------------- write ---------------- */
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, "assets"), { recursive: true });
// The 404 page can be served for any address, so its links are written from the site root.
const rootPath = new URL(B.url).pathname.replace(/\/?$/, "/");
fs.writeFileSync(path.join(dist, ".htaccess"), `ErrorDocument 404 ${rootPath}404.html\n`);
const src = (f) => path.join(root, "src", f);
fs.writeFileSync(path.join(dist, "assets", "styles.css"), ["styles.css", "motion.css"].filter((f) => fs.existsSync(src(f))).map((f) => fs.readFileSync(src(f), "utf8")).join("\n"));
for (const f of ["scene.js", "art.js", "quote.js", "site.js", "colour.js", "lab.js", "motion.js"]) if (fs.existsSync(src(f))) fs.copyFileSync(src(f), path.join(dist, "assets", f));
if (fs.existsSync(path.join(root, "assets"))) fs.cpSync(path.join(root, "assets"), path.join(dist, "assets"), { recursive: true });
const client = {
  brand: { name: B.name, email: B.email, vatRegistered: B.vatRegistered }, forms: C.forms, pricing: P, colourHex: C.colourHex || {},
  materials: C.materials.map(({ id, name, process, ratePerGram, density, solidOnly, gloss }) => ({ id, name, process, ratePerGram, density, solidOnly: !!solidOnly, gloss })),
  // finish families and colours, kept short: a colour is [family number, name, "hex hex2 hex3", "material ids", 1 if on the shelf]
  finishes: FAMS.map(({ id, name, look, gloss, uplift, weight, line, caveat }) => ({ id, name, look, gloss, uplift: uplift || 0, weight: weight || 1, line, caveat: caveat || "" })),
  colours: COLS.map((c) => [c.fam.i, c.name, [c.hex, c.hex2, c.hex3].filter(Boolean).join(" "), c.materials.join(" "), c.stock === "shelf" ? 1 : 0]),
  mixing: MIX, orderInNote: C.orderInNote || "", hero: C.hero || [],
  defaultMaterial: C.defaultMaterial, defaultColour: C.defaultColour || "",
};
fs.writeFileSync(path.join(dist, "assets", "config.js"), "window.SITE=" + JSON.stringify(client) + ";");
fs.writeFileSync(path.join(dist, "assets", "favicon.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="#0c0f14"/><path d="M8 8h16v2H8zm0 3.5h16v2H8zm0 3.5h7v2H8zm0 3.5h7v2H8zm0 3.5h7v2H8z" fill="#ff4a12"/></svg>`);
// The pages. Each stylesheet and script address carries a stamp of what those files hold, so that after an update a
// browser never pairs a new page with an old script or stylesheet it has kept.
const stamp = crypto.createHash("sha256");
for (const f of fs.readdirSync(path.join(dist, "assets")).filter((f) => /\.(css|js)$/.test(f)).sort()) stamp.update(f).update(fs.readFileSync(path.join(dist, "assets", f)));
const STAMP = PREVIEW ? "" : stamp.digest("hex").slice(0, 8);
for (const p of pages) {
  let html = layout(p);
  if (p.file === "404.html") html = html.replace(/(href|src)="(?![a-z]+:|#|\/)/g, `$1="${rootPath}`);
  if (STAMP) html = html.replace(/((?:href|src)="[^"]*assets\/[\w.-]+\.(?:css|js))"/g, (m, address) => `${address}?v=${STAMP}"`);
  fs.writeFileSync(path.join(dist, p.file), html);
}
const base = B.url.replace(/\/$/, "");
// A draft copy lists no pages. Its robots.txt still lets crawlers in, so they can read the noindex tag.
if (!DRAFT) fs.writeFileSync(path.join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.filter((p) => p.file !== "404.html").map((p) => `  <url><loc>${base}/${p.file === "index.html" ? "" : p.file}</loc></url>`).join("\n")}\n</urlset>\n`);
fs.writeFileSync(path.join(dist, "robots.txt"), `User-agent: *\nAllow: /\n${DRAFT ? "" : `Sitemap: ${base}/sitemap.xml\n`}`);
console.log(`Built ${pages.length} pages to ${dist}`);
