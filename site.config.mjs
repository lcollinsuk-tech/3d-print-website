// Everything specific to your business lives in this file.
// Edit it, then run:  node build.mjs
// Values marked PLACEHOLDER are examples and must be replaced before launch.
//
// Colours and finishes are in colours.config.mjs (one row per colour).
//
// Promises written into the page text (build.mjs and src/quote.js) that you should check are true for you:
//   replies "usually the same working day"; tolerance of ±0.2 mm; small file faults repaired free;
//   every order checked by a person and every part inspected by hand; NDAs signed on request;
//   files are not shared with anyone, are used only to make the parts, and are deleted on request;
//   the quote price is final, a fixed price is confirmed before design work starts, and payment is taken
//   only after you confirm the order;
//   quotes, invoices and delivery notes as PDFs, and material data sheets on request;
//   trade accounts have no fee and no minimum spend; batch orders can change design between batches at no
//   cost and can be delivered in stages; larger parts are printed in sections and joined;
//   for filaments with an EN 71-3 result, the maker's report or statement is sent before printing.
// These settings below also put a statement on the pages: vatRegistered, pricesChecked, testedOnRequest and
// everything under offers. Check each one.

import { finishes, colours } from "./colours.config.mjs";

export default {
  finishes, colours,

  // false: "node deploy.mjs" publishes a draft copy. Every page says the details are examples, and search engines are
  // asked to leave it out. Set it to true to launch, once every example value in this file has been replaced.
  launched: false,

  brand: {
    name: "Your Studio 3D",                 // PLACEHOLDER
    legalName: "Your Studio 3D Ltd",        // PLACEHOLDER
    strap: "3D printing in London, priced in seconds.",
    city: "London",
    url: "https://www.example.co.uk",       // PLACEHOLDER: used for canonical links and the sitemap
    email: "hello@example.co.uk",           // PLACEHOLDER
    phone: "",                              // e.g. "020 0000 0000"; left blank hides it
    address: "",                            // e.g. "Unit 1, Example Road, London E1 1AA"
    hours: "Mon to Fri, 9am to 6pm",        // PLACEHOLDER
    companyNumber: "",                      // shown in the footer when set
    vatRegistered: false,                   // PLACEHOLDER: false shows "no VAT added"
    pricesChecked: "29 December 2026",      // PLACEHOLDER: the date you last checked the prices, shown next to every price table
  },

  // Where enquiries and order requests are sent.
  // "mailto" opens the visitor's email app with the details filled in (works with no backend).
  // To post to a form service or your own API instead, set mode: "post" and an endpoint URL.
  forms: { mode: "mailto", endpoint: "" },

  // Proof strip under the hero. Only add figures you can back up; an empty list hides the strip.
  proof: [
    // { value: "4.9", label: "Google rating, 120 reviews" },
    // { value: "48 h", label: "Typical dispatch" },
  ],

  // Customer reviews. Real ones only; an empty list hides the section.
  reviews: [
    // { quote: "…", name: "Name Surname", role: "Product designer, Company" },
  ],

  // Quote engine. All money in GBP. PLACEHOLDER rates: set your own.
  pricing: {
    currency: "£",
    minPerPart: 4.0,           // floor price for any single part
    minOrder: 0,               // 0 means no minimum order
    setupPerLine: 0,           // one-off handling charge per distinct part, 0 for none. The quote tool adds it, but the
                               // pricing and home pages say there are no other charges: change that text in build.mjs if you set one
    buildVolumeMm: [300, 300, 300],
    freeDeliveryOver: 40,
    delivery: [
      { id: "tracked48", label: "Tracked 48", price: 4.95 },
      { id: "tracked24", label: "Tracked 24", price: 6.95 },
      { id: "collect", label: "Collect from the studio", price: 0 },
    ],
    leadTimes: [
      { id: "express", label: "Express", days: "1 to 2 working days", multiplier: 1.5 },
      { id: "standard", label: "Standard", days: "3 to 5 working days", multiplier: 1.0 },
      { id: "economy", label: "Economy", days: "7 to 10 working days", multiplier: 0.9 },
    ],
    defaultLeadTime: "standard",
    quantityBreaks: [
      { from: 1, discount: 0 },
      { from: 10, discount: 0.07 },
      { from: 25, discount: 0.12 },
      { from: 50, discount: 0.18 },
      { from: 100, discount: 0.25 },
    ],
    // Solid fraction used to estimate weight: the share of the part's volume that is plastic, shell plus infill.
    infill: [
      { id: "light", label: "Light (15%)", solidFraction: 0.28 },
      { id: "standard", label: "Standard (25%)", solidFraction: 0.38 },
      { id: "strong", label: "Strong (50%)", solidFraction: 0.6 },
      { id: "solid", label: "Solid (100%)", solidFraction: 1.0 },
    ],
    defaultInfill: "standard",
    finishes: [
      { id: "asprinted", label: "As printed, supports removed", percent: 0, perPart: 0 },   // PLACEHOLDER: change the label if you leave supports on
      { id: "sanded", label: "Sanded smooth", percent: 0.15, perPart: 1.5 },
      { id: "painted", label: "Primed and painted", percent: 0.4, perPart: 8 },
    ],
    // Above this total a person confirms the quote by email before the order is accepted.
    autoConfirmUpTo: 80,
  },

  // Materials. ratePerGram and density drive the quote. PLACEHOLDER rates.
  //   swatch  the colour (a name from colours.config.mjs) used to draw this material on the site
  //   model   which built-in drawing shows it: vase, gears, enclosure, terrain, knot, spacers, knob,
  //           rings, rocket, bellows, shade
  //   shore   hardness of soft materials, shown on the hardness scale on the materials page
  // The colours offered in each material come from colours.config.mjs.
  materials: [
    { id: "pla", name: "PLA", process: "FDM", ratePerGram: 0.14, density: 1.24,
      swatch: "Orange", model: "vase", gloss: 0.35,
      summary: "Crisp detail and by far the widest choice of colours and special finishes. Best for models, props and prototypes that stay indoors.",
      strength: 3, heat: 1, detail: 4, outdoor: 1, flexible: 0 },
    { id: "petg", name: "PETG", process: "FDM", ratePerGram: 0.16, density: 1.27,
      swatch: "Translucent light blue", model: "shade", gloss: 0.6,
      summary: "Tough, slightly flexible and water resistant. The default for functional parts, and the clearest choice for see-through colours.",
      strength: 4, heat: 2, detail: 3, outdoor: 3, flexible: 1 },
    { id: "asa", name: "ASA", process: "FDM", ratePerGram: 0.2, density: 1.07,
      swatch: "White", model: "enclosure", gloss: 0.15,
      summary: "UV stable and heat resistant. Use it for anything that lives outdoors or in a vehicle.",
      strength: 4, heat: 4, detail: 3, outdoor: 5, flexible: 0 },
    { id: "gflex", name: "G-Flex PETG", process: "FDM", ratePerGram: 0.22, density: 1.25,   // PLACEHOLDER rate and density
      swatch: "Sunflower yellow", model: "knob", gloss: 0.5,
      summary: "A springy PETG that takes knocks. It bends and springs back where ordinary PETG would crack: clips, snap-fits, bumpers and articulated models.",
      strength: 4, heat: 2, detail: 3, outdoor: 3, flexible: 2 },
    { id: "tpu", name: "TPU 95A", process: "FDM", ratePerGram: 0.24, density: 1.21, shore: "95A",
      swatch: "Sky blue", model: "bellows", gloss: 0.1,
      summary: "Firm rubber that is hard to tear. Gaskets, grips, bumpers and protective sleeves.",
      strength: 3, heat: 2, detail: 2, outdoor: 3, flexible: 4 },
    { id: "tpu75", name: "TPU 75A", process: "FDM", ratePerGram: 0.34, density: 1.16, shore: "75A",   // PLACEHOLDER rate and density
      swatch: "Pink", model: "bellows", gloss: 0.05,
      summary: "Very soft and stretchy, with a matte, skin-like surface. Cushions, seals, soft grips and wearable pads.",
      strength: 2, heat: 2, detail: 1, outdoor: 3, flexible: 5 },
    { id: "pacf", name: "Nylon CF", process: "FDM", ratePerGram: 0.42, density: 1.1,
      swatch: "Nylon CF black", model: "gears", gloss: 0.05,
      summary: "Carbon-fibre-filled nylon. Stiff, light and dimensionally stable for jigs, fixtures and end-use parts.",
      strength: 5, heat: 5, detail: 3, outdoor: 4, flexible: 0 },
    { id: "resin", name: "Standard resin", process: "SLA", ratePerGram: 0.38, density: 1.15, solidOnly: true,
      swatch: "Mid grey", model: "knot", gloss: 0.9,
      summary: "Smooth surfaces and fine detail down to 0.4 mm. Miniatures, masters for casting and presentation models.",
      strength: 2, heat: 2, detail: 5, outdoor: 1, flexible: 0 },
  ],
  defaultMaterial: "petg",
  // The colour the quote tool starts on, when the chosen material offers it.
  defaultColour: "Orange",

  // Colours ordered in for a job: the note shown beside them. PLACEHOLDER.
  orderInNote: "Ordered in for your job, which usually adds 2 to 3 working days.",

  // Colour mixing. Your mixing printers blend these filaments in the nozzle to make other colours.
  // Set each hex to the real colour of the spool you load, and remove White if you do not load it.
  // The site works out the nearest blend to any colour a visitor picks, in steps of "step" per cent,
  // and never promises an exact match.
  mixing: {
    enabled: true,
    inputs: [
      { id: "C", name: "Cyan", hex: "#0a93d6" },       // PLACEHOLDER colours: measure your spools
      { id: "M", name: "Magenta", hex: "#d81b78" },
      { id: "Y", name: "Yellow", hex: "#f7d417" },
      { id: "K", name: "Black", hex: "#1b1b1d" },
      { id: "W", name: "White", hex: "#f1efea" },
    ],
    step: 5,
    fine: 1,                   // PLACEHOLDER: the smallest dose your printers can meter, in per cent (1 or 5). Recipes are quoted to this.
    // To calibrate against a printed test blend, add strength to an input, for example strength: 0.6 on Black
    // if your black darkens a blend less than the preview shows. 1 is the default.
    materials: ["pla"],        // PLACEHOLDER: the materials you can mix
    uplift: 0.5,               // PLACEHOLDER: 0.5 means 50% more per gram than the plain rate
  },

  // Filaments whose MAKERS publish an EN 71-3 result (the part of the European toy standard that limits
  // migration of certain elements).
  // testedOnRequest: true shows the section on the materials page, which says you can print in such filaments
  // on request and will send the maker's document before printing. Set it to false to hide the section.
  // tested: one row for each such filament you buy. A row is shown ONLY once its "document" is filled in with the
  // maker's report or published statement (for example "SGS report no. …, dated …"). Until then the row is not
  // shown on any page. Copy the maker's claim exactly.
  // The site never calls a printed part toy-safe or certified: a filament result does not carry over to a finished item.
  testedOnRequest: true,                    // PLACEHOLDER: true shows the section
  tested: [
    // { product: "…", maker: "…", colours: "White, Red, Blue", claim: "…", document: "…" },
  ],

  // Parts printed in the homepage animation. label is the caption; colours are #rrggbb values.
  //   finish   one of the looks listed in colours.config.mjs
  //   colours  for the multi-part models (rings: 6 colours, rocket: 4)
  //   mix      true shows the live cyan, magenta, yellow and black read-out
  hero: [
    { model: "vase", name: "Twist vase", label: "PETG · orange", colour: "#ff4a12", gloss: 0.55 },
    { model: "rings", name: "Stacking rings", label: "PLA · six colours, one print", colour: "#ff6a13", colours: ["#c12e1f", "#ff6a13", "#fec600", "#00ae42", "#2874b2", "#5e43b7"], gloss: 0.35 },
    { model: "knot", name: "Display knot", label: "Silk PLA · three colours in one strand", finish: "tri", colour: "#c49449", colour2: "#786bb0", colour3: "#4999c9", gloss: 0.6 },
    { model: "vase", name: "Blend vase", label: "PLA · colour mixed in the nozzle", finish: "gradient", colour: "#307fe2", colour2: "#54ff9b", gloss: 0.4, mix: true },
    { model: "shade", name: "Lamp shade", label: "PETG · translucent", finish: "translucent", colour: "#ff911a", gloss: 0.6 },
    { model: "gears", name: "Gear pair", label: "Nylon CF", finish: "carbon", colour: "#302f31", gloss: 0.1 },
    { model: "knot", name: "Night marker", label: "PLA · glow in the dark", finish: "glow", colour: "#f2eadb", colour2: "#7cff6b", gloss: 0.2, night: true },
  ],

  // Worked price examples shown on the pricing page are calculated from the rates above.
  examples: [
    { name: "Cable clip", grams: 5 },
    { name: "Phone stand", grams: 45 },
    { name: "Wall bracket", grams: 90 },
    { name: "Electronics enclosure", grams: 160 },
    { name: "Large housing", grams: 400 },
  ],

  // Typical project costs for people without a file. PLACEHOLDER ranges.
  projectCosts: [
    { name: "A replacement part copied from a broken one", range: "£35 to £120", note: "Measured, modelled and printed. Depends on how complex the shape is." },
    { name: "A functional prototype from your sketch", range: "£80 to £350", note: "CAD design with two rounds of changes, then a first print." },
    { name: "A presentation or architectural model", range: "£150 to £900", note: "Printed in sections, assembled and finished." },
    { name: "A set of display props", range: "£250 to £1,500", note: "Design, printing, painting and fixings." },
    { name: "A batch of 50 custom components", range: "£120 to £600", note: "After a sample part is approved." },
  ],

  // Gallery of the kinds of part you make. These are EXAMPLES drawn by the site itself (no photo needed).
  // Replace them with your own jobs: set image to a photo in /assets (e.g. "assets/work/bracket.jpg")
  // and the photo is shown instead of the drawn model. Only add a client name for real, agreed case studies.
  // model: which built-in drawing to show when there is no photo:
  //        "enclosure", "gears", "terrain", "knot", "spacers", "knob", "vase", "rings", "rocket", "bellows", "shade"
  // colour: a colour name from colours.config.mjs (drawn in its finish), or a name from colourHex below.
  // colours: for "rings" (6) and "rocket" (4), a list of colour names, one per piece.
  work: [
    { title: "Snap-fit enclosure and lid", client: "", category: "Prototypes", model: "enclosure", colour: "Grey", image: "",
      summary: "Housings for electronics with screw bosses, lips and cut-outs, printed to check fit before tooling." },
    { title: "Meshing gear pair", client: "", category: "Functional parts", model: "gears", colour: "Orange", image: "",
      summary: "Working mechanical parts in tough materials: gears, brackets, clips, jigs and fixtures." },
    { title: "Stepped terrain model", client: "", category: "Models", model: "terrain", colour: "White", image: "",
      summary: "Site and landscape models with every contour as a printed step, made in sections for larger areas." },
    { title: "Display piece on a stand", client: "", category: "Props and displays", model: "knot", colour: "Silk blue and green", image: "",
      summary: "Sculptural shapes that cannot be made any other way, finished and mounted for display." },
    { title: "Plate of threaded spacers", client: "", category: "Batch production", model: "spacers", colour: "Green", image: "",
      summary: "Identical parts by the plate, from ten to a few thousand, with a sample approved first." },
    { title: "Fluted control knob", client: "", category: "Replacement parts", model: "knob", colour: "Yellow", image: "",
      summary: "Obsolete or broken parts measured, redrawn and printed, and thickened where the original failed." },
    { title: "Six colours in one print", client: "", category: "Multi-colour", model: "rings", colour: "Orange", colours: ["Red", "Orange", "Sunflower yellow", "Bright green", "Sky blue", "Purple"], image: "",
      summary: "Colour changes are printed into the part, not painted on afterwards, so there is no painting and no assembly." },
    { title: "Lamp shade that glows", client: "", category: "Props and displays", model: "shade", colour: "Translucent orange", image: "",
      summary: "Thin translucent walls that light up from inside. Shades, diffusers and illuminated signs." },
    { title: "Soft bellows and seals", client: "", category: "Functional parts", model: "bellows", colour: "Pink", image: "",
      summary: "Rubber-like parts that squash and spring back, in a firm or a very soft grade." },
  ],

  // Colours used to draw parts on the site and in the quote preview. Match them to your filament.
  colourHex: {
    Black: "#23262b", White: "#efeee9", Grey: "#8d939b", Red: "#d62f2f", Blue: "#2456ff",
    Green: "#1f9d57", Yellow: "#f6c315", Orange: "#ff4a12", Clear: "#c9dde6",
  },

  // Business offers. PLACEHOLDER terms: set enabled: false to hide any you do not offer.
  offers: {
    tradeAccount: { enabled: true, creditDays: 30 },
    studentDiscount: { enabled: true, percent: 15 },
    samplePack: { enabled: true, price: 0 },
    refundableSample: { enabled: true },
    colourChip: { enabled: true },          // a small printed chip in the chosen colour, sent before a colour-critical job
  },
};
