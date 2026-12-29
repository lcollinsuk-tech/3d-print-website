/* Instant quote engine. No dependencies. Files are read and priced in the browser;
   nothing is sent anywhere until the visitor submits an order request. */
(function () {
  "use strict";
  var SITE = window.SITE;
  if (!SITE) return;
  var P = SITE.pricing;
  var money = function (n) { return P.currency + (Math.round(n * 100) / 100).toFixed(2); };
  var percent = function (x) { return +(x * 100).toFixed(1) + "%"; };   // 0.25 gives "25%", 0.125 gives "12.5%"

  /* ---------- parsers: each returns a Float32Array of triangle corners in mm ---------- */

  function parseSTL(buf) {
    var dv = new DataView(buf), n = buf.byteLength >= 84 ? dv.getUint32(80, true) : 0;
    function binary() {
      var out = new Float32Array(n * 9), o = 0, p = 84;
      for (var i = 0; i < n; i++) {
        p += 12;
        for (var k = 0; k < 9; k++) { out[o++] = dv.getFloat32(p, true); p += 4; }
        p += 2;
      }
      return out;
    }
    if (n > 0 && 84 + n * 50 === buf.byteLength) return binary();
    var text = new TextDecoder().decode(buf);
    var re = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/gi, m, arr = [];
    while ((m = re.exec(text))) arr.push(+m[1], +m[2], +m[3]);
    // Not text either: a binary file with spare bytes after its last triangle still opens in a slicer.
    if (!arr.length && n > 0 && 84 + n * 50 <= buf.byteLength) return binary();
    if (arr.length < 9 || arr.length % 9) throw new Error("This STL file could not be read. It may be damaged.");
    return new Float32Array(arr);
  }

  function parseOBJ(buf) {
    var lines = new TextDecoder().decode(buf).split("\n"), v = [], out = [];
    for (var i = 0; i < lines.length; i++) {
      var l = lines[i].trim();   // lines may be indented, and a tab may follow the v or the f
      if (/^v\s/.test(l)) {
        var a = l.split(/\s+/); v.push(+a[1], +a[2], +a[3]);
      } else if (/^f\s/.test(l)) {
        var f = l.split(/\s+/).slice(1).map(function (t) {
          var idx = parseInt(t, 10); return idx < 0 ? v.length / 3 + idx : idx - 1;
        });
        for (var j = 1; j + 1 < f.length; j++) {
          [f[0], f[j], f[j + 1]].forEach(function (q) { out.push(v[q * 3], v[q * 3 + 1], v[q * 3 + 2]); });
        }
      }
    }
    if (!out.length) throw new Error("No faces were found in this OBJ file.");
    return new Float32Array(out);
  }

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream === "undefined") throw new Error("This browser cannot open 3MF files. Please export an STL instead.");
    var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function parse3MF(buf) {
    var dv = new DataView(buf), u8 = new Uint8Array(buf), eocd = -1;
    for (var i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("This 3MF file could not be opened.");
    var count = dv.getUint16(eocd + 10, true), p = dv.getUint32(eocd + 16, true), models = [];
    for (var e = 0; e < count; e++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      var nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      var local = dv.getUint32(p + 42, true);
      var name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
      if (/\.model$/i.test(name)) models.push({ method: method, csize: csize, local: local, name: name });
      p += 46 + nlen + xlen + clen;
    }
    if (!models.length) throw new Error("No model was found inside this 3MF file.");
    var out = [], objs = {}, items = [], I = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
    function mat(str, s) { var t = (str || "").trim().split(/\s+/).map(Number); if (t.length !== 12 || t.some(isNaN)) return I; return [t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7], t[8], t[9] * s, t[10] * s, t[11] * s]; }
    function mulM(p, c) { var r = []; for (var i = 0; i < 4; i++) for (var j = 0; j < 3; j++) r.push(c[i * 3] * p[j] + c[i * 3 + 1] * p[3 + j] + c[i * 3 + 2] * p[6 + j] + (i === 3 ? p[9 + j] : 0)); return r; }
    function ref(node, file) { var p = ""; for (var i = 0; i < node.attributes.length; i++) if (node.attributes[i].localName === "path") p = node.attributes[i].value; return (p || file).replace(/^\/?/, "/").toLowerCase() + "#" + node.getAttribute("objectid"); }
    for (var m = 0; m < models.length; m++) {
      var f = models[m], file = "/" + f.name;
      var start = f.local + 30 + dv.getUint16(f.local + 26, true) + dv.getUint16(f.local + 28, true);
      var raw = u8.subarray(start, start + f.csize);
      var bytes = f.method === 0 ? raw : await inflateRaw(raw);
      var doc = new DOMParser().parseFromString(new TextDecoder().decode(bytes), "application/xml");
      var unit = (doc.documentElement.getAttribute("unit") || "millimeter").toLowerCase();
      var s = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 }[unit] || 1;
      var os = doc.getElementsByTagNameNS("*", "object");
      for (var q = 0; q < os.length; q++) {
        var o = { tris: [], comps: [] }, mesh = os[q].getElementsByTagNameNS("*", "mesh")[0], cs = os[q].getElementsByTagNameNS("*", "component");
        if (mesh) {
          var vs = mesh.getElementsByTagNameNS("*", "vertex"), ts = mesh.getElementsByTagNameNS("*", "triangle");
          var V = new Float32Array(vs.length * 3);
          for (var a = 0; a < vs.length; a++) { V[a * 3] = +vs[a].getAttribute("x") * s; V[a * 3 + 1] = +vs[a].getAttribute("y") * s; V[a * 3 + 2] = +vs[a].getAttribute("z") * s; }
          for (var t = 0; t < ts.length; t++) { var tr = ts[t]; ["v1", "v2", "v3"].forEach(function (k) { var id = +tr.getAttribute(k) * 3; o.tris.push(V[id], V[id + 1], V[id + 2]); }); }
        }
        for (var c = 0; c < cs.length; c++) o.comps.push({ ref: ref(cs[c], file), m: mat(cs[c].getAttribute("transform"), s) });
        objs[file.toLowerCase() + "#" + os[q].getAttribute("id")] = o;
      }
      var its = doc.getElementsByTagNameNS("*", "item");
      for (var n = 0; n < its.length; n++) items.push({ ref: ref(its[n], file), m: mat(its[n].getAttribute("transform"), s) });
    }
    function emit(key, M, depth) {
      var o = objs[key]; if (!o || depth > 16) return;
      // A mirrored copy turns every face inside out, so its triangles are written with two corners swapped.
      var flip = M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6]) < 0;
      for (var i = 0; i < o.tris.length; i += 9) for (var k = 0; k < 3; k++) {
        var j = i + (flip && k ? 3 - k : k) * 3, x = o.tris[j], y = o.tris[j + 1], z = o.tris[j + 2];
        out.push(x * M[0] + y * M[3] + z * M[6] + M[9], x * M[1] + y * M[4] + z * M[7] + M[10], x * M[2] + y * M[5] + z * M[8] + M[11]);
      }
      o.comps.forEach(function (c) { emit(c.ref, mulM(M, c.m), depth + 1); });
    }
    if (items.length) items.forEach(function (it) { emit(it.ref, it.m, 0); });
    else Object.keys(objs).forEach(function (k) { emit(k, I, 0); });
    if (!out.length) throw new Error("No printable mesh was found inside this 3MF file.");
    return new Float32Array(out);
  }

  async function parseFile(file) {
    var ext = (file.name.split(".").pop() || "").toLowerCase();
    if (ext === "step" || ext === "stp" || ext === "iges" || ext === "igs") {
      var err = new Error("STEP and IGES files are priced by a person, not the calculator. Send the file with the enquiry form and we will reply with a price.");
      err.manual = true; throw err;
    }
    var buf = await file.arrayBuffer();
    if (ext === "stl") return parseSTL(buf);
    if (ext === "obj") return parseOBJ(buf);
    if (ext === "3mf") return parse3MF(buf);
    throw new Error("Please choose an STL, OBJ or 3MF file.");
  }

  /* ---------- geometry ---------- */

  function analyse(pos) {
    var n = pos.length / 9, vol = 0, area = 0;
    var min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (var i = 0; i < pos.length; i += 9) {
      var ax = pos[i], ay = pos[i + 1], az = pos[i + 2], bx = pos[i + 3], by = pos[i + 4], bz = pos[i + 5], cx = pos[i + 6], cy = pos[i + 7], cz = pos[i + 8];
      vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
      var ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      area += Math.sqrt(nx * nx + ny * ny + nz * nz) / 2;
      for (var k = 0; k < 9; k += 3) for (var d = 0; d < 3; d++) {
        var val = pos[i + k + d]; if (val < min[d]) min[d] = val; if (val > max[d]) max[d] = val;
      }
    }
    var size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    var res = { triangles: n, volume: Math.abs(vol), area: area, min: min, max: max, size: size, openEdges: null };
    if (n <= 300000) res.openEdges = countOpenEdges(pos, size);
    return res;
  }

  // An edge is closed when it is used once in each direction. Anything left over means holes or flipped faces.
  function countOpenEdges(pos, size) {
    var tol = Math.max(size[0], size[1], size[2]) * 1e-5 || 1e-5, ids = new Map(), edges = new Map(), next = 0;
    function vid(o) {
      var key = Math.round(pos[o] / tol) + "," + Math.round(pos[o + 1] / tol) + "," + Math.round(pos[o + 2] / tol);
      var id = ids.get(key); if (id === undefined) { id = next++; ids.set(key, id); } return id;
    }
    for (var i = 0; i < pos.length; i += 9) {
      var a = vid(i), b = vid(i + 3), c = vid(i + 6), tri = [a, b, c];
      if (a === b || b === c || a === c) continue;
      for (var e = 0; e < 3; e++) {
        var s = tri[e], t = tri[(e + 1) % 3], lo = s < t ? s : t, hi = s < t ? t : s, key = lo * 4294967296 + hi;
        edges.set(key, (edges.get(key) || 0) + (s < t ? 1 : -1));
      }
    }
    var open = 0; edges.forEach(function (v) { if (v !== 0) open++; });
    return open;
  }

  /* ---------- colours and finishes ---------- */

  var FAM = SITE.finishes || [], MIX = SITE.mixing || null, mixer = null;
  var COLS = (SITE.colours || []).map(function (c, i) { var h = c[2].split(" "); return { i: i, fam: FAM[c[0]], name: c[1], hex: h[0], hex2: h[1] || "", hex3: h[2] || "", mats: c[3].split(" "), shelf: !!c[4] }; });
  function coloursFor(mat, famId) { return COLS.filter(function (c) { return c.mats.indexOf(mat) >= 0 && (!famId || c.fam.id === famId); }); }
  function canMix(mat) { return !!(MIX && window.Colour && MIX.materials.indexOf(mat) >= 0); }
  function familiesFor(mat) {
    var out = FAM.filter(function (f) { return coloursFor(mat, f.id).length; }).map(function (f) { var k = coloursFor(mat, f.id).length; return { id: f.id, label: f.name + " (" + k + ")" + (f.uplift ? " · +" + percent(f.uplift) : "") }; });
    if (canMix(mat)) out.push({ id: "mix", label: "Mixed · nearest blend" + (MIX.uplift ? " · +" + percent(MIX.uplift) : "") });
    return out;
  }
  function familyOf(id) { return id === "mix" ? { id: "mix", name: "Mixed to order", look: "standard", uplift: MIX ? MIX.uplift || 0 : 0, weight: 1, caveat: "A mixed colour is the nearest blend our printers can make, not an exact match." } : byId(FAM, id); }
  // The stocked colour of an order line, and whether it has to be ordered in for the job.
  function stocked(o) { return o.family === "mix" ? null : COLS.filter(function (c) { return c.name === o.colour && c.fam.id === o.family; })[0] || null; }
  function orderedIn(o) { var c = stocked(o); return !!(c && !c.shelf && SITE.orderInNote); }
  // The nearest blend of the studio's filaments to any colour.
  function blend(hex) {
    if (!MIX || !window.Colour) return null;
    try {
      if (!mixer) mixer = window.Colour.mixer(MIX.inputs, MIX.step);
      var r = mixer.match(hex, +MIX.fine || 0);
      return { target: hex, hex: r.hex, code: mixer.code(r.parts), how: window.Colour.closeness(r.distance) };
    } catch (e) { return null; }
  }
  // A choice carried over from the colour lab in the address: #m=pla&c=Silk%20gold or #m=pla&mix=aabbcc
  function fromAddress() {
    var o = {};
    location.hash.replace(/^#/, "").split("&").forEach(function (kv) { var p = kv.split("="); if (p.length === 2) try { o[p[0]] = decodeURIComponent(p[1]); } catch (e) {} });
    return o;
  }

  /* ---------- pricing ---------- */

  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return list[0]; }

  function qtyDiscount(q) {
    var d = 0; P.quantityBreaks.forEach(function (b) { if (q >= b.from) d = b.discount; }); return d;
  }

  // Price of one line. The unit price is rounded to pence first, so "each × quantity" always equals the total shown.
  // The minimum part price is applied last, after the lead time and the quantity discount, so a part never costs less than it.
  //   list       the price each before the quantity discount
  //   floored    the minimum set the price each, so the quantity discount is not taken in full
  //   atMinimum  the minimum changed the price in some way
  function priceLine(a, o) {
    var mat = byId(SITE.materials, o.material), inf = byId(P.infill, o.infill), fin = byId(P.finishes, o.finish), lead = byId(P.leadTimes, o.lead), fam = familyOf(o.family);
    var fraction = mat.solidOnly ? 1 : inf.solidFraction;
    // The weight is rounded to the 0.1 g that is shown, so weight × rate on the page comes to the price.
    var grams = Math.round((a.volume / 1000) * mat.density * fraction * (fam.weight || 1) * 10) / 10;
    var rate = mat.ratePerGram * (1 + (fam.uplift || 0));
    var base = Math.max(P.minPerPart, grams * rate);
    var list = (base * (1 + fin.percent) + fin.perPart) * lead.multiplier;
    var disc = qtyDiscount(o.qty), floored = list * (1 - disc) < P.minPerPart, each = Math.round(Math.max(P.minPerPart, list * (1 - disc)) * 100) / 100;
    return { grams: grams, rate: rate, unit: each, list: list, discount: disc, floored: floored, total: Math.round((each * o.qty + P.setupPerLine) * 100) / 100, atMinimum: floored || grams * rate < P.minPerPart, material: mat, lead: lead, finish: fin, infill: inf, family: fam };
  }

  function checks(a) {
    var out = [], bv = P.buildVolumeMm.slice().sort(function (x, y) { return y - x; }), sz = a.size.slice().sort(function (x, y) { return y - x; });
    if (sz[0] > bv[0] || sz[1] > bv[1] || sz[2] > bv[2]) out.push({ level: "warn", text: "Larger than one build (" + P.buildVolumeMm.join(" × ") + " mm). We can print it in sections and join them; a person will confirm the price." });
    else out.push({ level: "ok", text: "Fits the build volume." });
    if (sz[0] < 2) out.push({ level: "warn", text: "Under 2 mm across. Check the file is in millimetres, not metres or inches." });
    if (a.openEdges === null) out.push({ level: "info", text: "Large mesh: the watertight check was skipped and will be done by hand." });
    else if (a.openEdges > 0) out.push({ level: "warn", text: a.openEdges + " open or mismatched edges. The file may have holes; we repair small faults free of charge." });
    else out.push({ level: "ok", text: "Watertight mesh." });
    if (a.volume < 1) out.push({ level: "warn", text: "Almost no solid volume. Surfaces need thickness to print." });
    return out;
  }

  /* ---------- sample part: an L-shaped shelf bracket, 120 × 80 × 36 mm ----------
     Big enough to sit above the minimum part price, so the price moves with the material, finish and quantity. */

  function sampleBracket() {
    var poly = [[0, 0], [120, 0], [120, 18], [18, 18], [18, 80], [0, 80]], h = 36, out = [];
    var caps = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]];
    caps.forEach(function (t) {
      [t[0], t[2], t[1]].forEach(function (i) { out.push(poly[i][0], poly[i][1], 0); });
      t.forEach(function (i) { out.push(poly[i][0], poly[i][1], h); });
    });
    for (var i = 0; i < poly.length; i++) {
      var a = poly[i], b = poly[(i + 1) % poly.length];
      out.push(a[0], a[1], 0, b[0], b[1], 0, b[0], b[1], h, a[0], a[1], 0, b[0], b[1], h, a[0], a[1], h);
    }
    return new Float32Array(out);
  }

  /* ---------- widget ---------- */

  var G = window.PrintGL, calm = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null, uid = 0, mounts = [];
  // Motion is off when the visitor's system asks for less of it, or when the page carries html[data-motion="off"]. Read each time, as both can change.
  function still() { return !!(calm && calm.matches) || document.documentElement.getAttribute("data-motion") === "off"; }

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    for (var k in attrs || {}) { if (k === "text") n.textContent = attrs[k]; else if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), attrs[k]); else if (attrs[k] !== false && attrs[k] != null) n.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  function fill(sel, list, value, fmt) {
    sel.textContent = "";
    list.forEach(function (i) { sel.appendChild(el("option", { value: i.id, text: fmt ? fmt(i) : (i.label || i.name), selected: i.id === value ? "" : false })); });
  }
  function select(id, label, list, value, onchange, fmt) {
    var s = el("select", { id: id, onchange: function () { onchange(s.value); } });
    fill(s, list, value, fmt);
    var f = el("div", { class: "field" }, [el("label", { for: id, text: label }), s]);
    f.select = s;
    return f;
  }
  function swatchStyle(c) { return "--c1:" + c.hex + (c.hex2 ? ";--c2:" + c.hex2 : "") + (c.hex3 ? ";--c3:" + c.hex3 : ""); }
  function swatchClass(c) { return "sw l-" + c.fam.look + (c.fam.gloss != null && c.fam.gloss < 0.2 ? " flat" : ""); }
  function setText(node, text) { if (node.textContent !== text) node.textContent = text; }
  function roll(node, text) { if (window.Motion && window.Motion.roll) window.Motion.roll(node, text); else setText(node, text); }

  function mount(root) {
    var cart = [], current = null, delivery = P.delivery[0].id, me = ++uid, ui = null;
    var typed = { name: "", email: "", notes: "" };   // what the visitor has typed in the order form, kept while the form is not on the page
    var opts = { material: SITE.defaultMaterial, family: null, colour: null, mix: null, infill: P.defaultInfill, finish: P.finishes[0].id, lead: P.defaultLeadTime, qty: 1 };

    // A valid colour for the material: keep the current one if it is offered, else the default, else the first.
    function settle() {
      var mat = opts.material, fams = familiesFor(mat);
      if (opts.family === "mix" && canMix(mat) && opts.mix) return;
      if (!fams.some(function (f) { return f.id === opts.family && f.id !== "mix"; })) {
        var keep = COLS.filter(function (c) { return c.name === opts.colour && c.mats.indexOf(mat) >= 0; })[0];
        var def = COLS.filter(function (c) { return c.name === SITE.defaultColour && c.mats.indexOf(mat) >= 0; })[0];
        opts.family = (keep || def || coloursFor(mat)[0]).fam.id;
      }
      var list = coloursFor(mat, opts.family);
      if (!list.some(function (c) { return c.name === opts.colour; })) opts.colour = (list.filter(function (c) { return c.name === SITE.defaultColour; })[0] || list[0]).name;
    }
    function row() { return COLS.filter(function (c) { return c.name === opts.colour && c.fam.id === opts.family; })[0] || coloursFor(opts.material)[0]; }
    function colourLabel(o) { return o.family === "mix" && o.mix ? "mixed " + o.mix.code : o.colour; }

    // The note is shown only when the colour in the address was really applied. A blend moves to the first
    // material that can be mixed, as a stocked colour moves to a material it comes in.
    var picked = fromAddress(), note = null, applied = false;
    if (picked.m && SITE.materials.some(function (m) { return m.id === picked.m; })) opts.material = picked.m;
    var code = /^#?([0-9a-f]{6})$/i.exec(picked.mix || ""), bl = code && MIX && MIX.materials.length ? blend("#" + code[1].toLowerCase()) : null;
    if (bl) { if (!canMix(opts.material)) opts.material = MIX.materials[0]; opts.family = "mix"; opts.mix = bl; applied = true; }
    else if (picked.c) {
      var want = COLS.filter(function (c) { return c.name === picked.c; })[0];
      if (want) { if (want.mats.indexOf(opts.material) < 0) opts.material = want.mats[0]; opts.family = want.fam.id; opts.colour = want.name; applied = true; }
    }
    settle();
    if (applied) note = el("p", { class: "q-picked" }, [el("span", { class: opts.family === "mix" ? "sw l-standard" : swatchClass(row()), style: opts.family === "mix" ? "--c1:" + opts.mix.hex : swatchStyle(row()) }), "Colour chosen: " + colourLabel(opts) + " in " + byId(SITE.materials, opts.material).name + ". Add your file to price it."]);

    var input = el("input", { type: "file", accept: ".stl,.obj,.3mf,.step,.stp", class: "sr-only", tabindex: "-1", id: "qfile" + me, onchange: function () { if (input.files[0]) load(input.files[0]); input.value = ""; } });
    var drop = el("label", { class: "drop", for: input.id, tabindex: "0" }, [
      el("span", { class: "drop-icon", "aria-hidden": "true" }),
      el("strong", { text: "Drop a 3D file here" }),
      el("span", { text: "or choose one · STL, OBJ or 3MF" }),
      el("span", { class: "drop-note", text: "Priced on your device. Nothing is uploaded until you order." }),
    ]);
    drop.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
    // Files can be dropped anywhere on the tool, also once a part is already showing.
    ["dragenter", "dragover"].forEach(function (t) { root.addEventListener(t, function (e) { e.preventDefault(); root.classList.add("over"); drop.classList.add("over"); }); });
    ["dragleave", "drop"].forEach(function (t) { root.addEventListener(t, function (e) { e.preventDefault(); root.classList.remove("over"); drop.classList.remove("over"); }); });
    root.addEventListener("drop", function (e) { var fs = e.dataTransfer && e.dataTransfer.files; if (fs && fs[0]) load(fs[0], fs.length > 1); });
    // A held Enter repeats. Focus moves to another button when a line is added or removed, so repeats are ignored.
    root.addEventListener("keydown", function (e) { if (e.repeat && e.key === "Enter" && e.target.tagName === "BUTTON") e.preventDefault(); });
    function sample() { show("Sample bracket.stl", sampleBracket(), null); }
    var sampleBtn = el("button", { type: "button", class: "link-btn", text: "No file to hand? Price a sample bracket", onclick: sample });
    // One polite status line with two parts. "msg" is the visible message (reading, faults, hints). "said" is the price
    // in words for screen readers, which sighted visitors see in the result instead. Only the part that changes is read out.
    var said = el("span", { class: "sr-only" }), msg = el("span"), sayTimer = 0;
    var status = el("p", { class: "q-status sr-only", role: "status", "aria-live": "polite", "aria-atomic": "false" }, [said, msg]);
    function tell(text, error) { status.className = (error ? "q-status error" : "q-status") + (text ? "" : " sr-only"); msg.textContent = text; }
    // Typing a quantity changes the price at every key, so the new price is spoken after a short pause, and only if it changed.
    function say(now) {
      clearTimeout(sayTimer);
      if (!now) { sayTimer = setTimeout(function () { say(true); }, 700); return; }
      setText(said, current.name + " priced at " + money(priceLine(current.analysis, opts).total) + (opts.qty > 1 ? " for " + opts.qty : "") + ".");
    }
    var canvas = el("canvas", { class: "viewer", tabindex: "0", role: "img", "aria-label": "3D preview of your part. Drag or use the arrow keys to turn it." });
    var scene = G ? new G.Scene(canvas) : { ok: false }, spin = scene.ok, onscreen = true;
    if (scene.ok) {
      scene.view = { yaw: -0.7, pitch: 0.5, dist: 3.5, fov: 0.5, lift: 0.45, fit: true, padY: 1.25, zoom: 1 };
      scene.style.shadow = 0.4; scene.style.grid = [0.74, 0.77, 0.82]; scene.style.floor = [0.36, 0.37, 0.39];
      scene.orbit({ zoom: true, onchange: function () { spin = false; scene.draw(); } });
      scene.onrestore = function () { scene.draw(); };
      if (window.ResizeObserver) new ResizeObserver(function () { scene.draw(); }).observe(canvas);
      if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { onscreen = es[es.length - 1].isIntersecting; }).observe(canvas);
      (function tick() { if (spin && onscreen && !document.hidden && scene.mesh && canvas.clientWidth && !still()) { scene.view.yaw += 0.004; scene.draw(); } requestAnimationFrame(tick); })();
    }
    var result = el("div", { class: "q-result", hidden: "" });
    var cartBox = el("div", { class: "q-cart", hidden: "" });
    root.appendChild(el("div", { class: "q-start" }, [input, note, drop, sampleBtn, status]));
    root.appendChild(result); root.appendChild(cartBox);
    mounts.push({ pick: function () { input.click(); }, sample: function () { sample(); } });

    function announce(type, detail) { try { document.dispatchEvent(new CustomEvent(type, { detail: detail })); } catch (e) {} }
    function paint() {
      var mat = byId(SITE.materials, opts.material), mixed = opts.family === "mix" && opts.mix, c = row(), fam = familyOf(opts.family);
      var d = mixed ? { colour: opts.mix.hex, finish: "standard" } : { colour: c.hex, colour2: c.hex2, colour3: c.hex3, finish: fam.look };
      d.gloss = fam.gloss != null ? fam.gloss : mat.gloss == null ? 0.3 : mat.gloss; d.lines = mat.solidOnly ? 0.15 : 1;
      d.label = mat.name + " · " + (mixed ? "mixed " + opts.mix.code : c.name.toLowerCase());
      if (scene.ok) { var L = G.look(d); scene.style.color = L.color; scene.style.color2 = L.color2; scene.style.color3 = L.color3; scene.style.finish = L.finish; scene.style.gloss = d.gloss; scene.style.lines = d.lines; scene.draw(); }
      announce("quote:style", d);
    }

    async function load(file, more) {
      tell("Reading " + file.name + "…");
      try { var pos = await parseFile(file); show(file.name, pos, file, more); }
      catch (err) {
        // Only the tool's own messages are shown. A fault raised by the browser (a TypeError, a RangeError) means nothing to a visitor.
        tell(err && err.constructor === Error ? err.message : "This file could not be read. It may be damaged.", true);
        if (err && err.manual) msg.appendChild(el("a", { href: "contact.html", text: " Open the enquiry form" }));
      }
    }

    function show(name, pos, file, more) {
      var a = analyse(pos);
      if (!isFinite(a.volume) || !a.triangles) { tell("This file has no readable geometry.", true); return; }
      current = { name: name, analysis: a, file: file }; opts.qty = 1;
      tell(more ? "Only the first file was read. Add the others one at a time." : "");
      result.hidden = false; drop.hidden = true; sampleBtn.hidden = true; if (note) note.hidden = true;
      if (!ui) build();
      ui.title.textContent = name; ui.qty.value = "1";
      ui.checks.textContent = ""; checks(a).forEach(function (c) { ui.checks.appendChild(el("li", { class: c.level, text: c.text })); });
      update(); say(true);
      if (scene.ok) {
        if (scene.mesh) scene.forget(scene.mesh);
        scene.setMesh(G.fromPositions(pos)); scene.view.dist = 3.5; scene.view.zoom = 1; spin = true;
      }
      announce("quote:mesh", { pos: pos, name: name, closed: a.openEdges === 0, triangles: a.triangles });
      paint();
      // The control that was pressed is hidden now, so the keyboard moves to the name of the part just priced.
      ui.title.focus({ preventScroll: true });
      result.scrollIntoView({ behavior: still() ? "auto" : "smooth", block: "nearest" });
    }

    /* The controls are built once and then only updated, so the keyboard focus stays where it is. */
    function build() {
      var mat = byId(SITE.materials, opts.material);
      var matF = select("qmat" + me, "Material", SITE.materials, opts.material, function (v) { opts.material = v; settle(); syncColour(); update(); paint(); }, function (m) { return m.name + " · " + m.process; });
      var famF = select("qfam" + me, "Colour finish", familiesFor(opts.material), opts.family, function (v) { var was = row(); opts.family = v; if (v === "mix" && !opts.mix) opts.mix = blend(was.hex); settle(); syncColour(); update(); paint(); });
      var swName = el("span", { class: "swatch-name" }), swRow = el("div", { class: "swatch-row" }), swNote = el("p", { class: "q-hint q-caveat" });
      var colF = el("fieldset", { class: "field swatch-field" }, [el("legend", {}, ["Colour ", swName]), swRow, swNote]);
      var infF = select("qinf" + me, "Strength", P.infill, opts.infill, function (v) { opts.infill = v; update(); });
      var finF = select("qfin" + me, "Post-processing", P.finishes, opts.finish, function (v) { opts.finish = v; update(); });
      var leadF = select("qlead" + me, "Lead time", P.leadTimes, opts.lead, function (v) { opts.lead = v; update(); }, function (l) { return l.label + " · " + l.days; });
      var qty = el("input", { type: "number", min: "1", max: "9999", value: opts.qty, id: "qqty" + me, inputmode: "numeric" });
      qty.addEventListener("input", function () { opts.qty = Math.max(1, Math.min(9999, parseInt(qty.value, 10) || 1)); update(); });
      qty.addEventListener("change", function () { qty.value = String(opts.qty); });
      // Strength and quantity are short and share a row; the two lists with long entries get the full width.
      finF.classList.add("wide"); leadF.classList.add("wide");
      var controls = el("div", { class: "q-controls" }, [matF, famF, colF, infF, el("div", { class: "field" }, [el("label", { for: "qqty" + me, text: "Quantity" }), qty]), finF, leadF]);
      var fact = {}, facts = el("dl", { class: "q-facts" }, ["Size", "Volume", "Estimated weight", "Triangles"].map(function (k) { fact[k] = el("dd"); return el("div", {}, [el("dt", { text: k }), fact[k]]); }));
      var chk = el("ul", { class: "q-checks" });
      var amount = el("span", { class: "q-amount" }), unit = el("p", { class: "q-unit" }), next = el("p", { class: "q-hint" });
      var add = el("button", { type: "button", class: "btn primary", text: "Add to order", onclick: function () {
        cart.push({ name: current.name, file: current.file, analysis: current.analysis, opts: JSON.parse(JSON.stringify(opts)) });
        renderCart(); cartBox.scrollIntoView({ behavior: still() ? "auto" : "smooth", block: "nearest" });
        add.textContent = "Added. Add another?"; add.classList.add("done"); setTimeout(function () { add.textContent = "Add to order"; add.classList.remove("done"); }, 1800);
      } });
      var price = el("div", { class: "q-price" }, [
        el("p", { class: "q-total" }, [el("span", { class: "sr-only", text: "Price " }), amount]), unit, next,
        el("p", { class: "q-hint", text: SITE.brand.vatRegistered ? "Prices exclude VAT and delivery." : "No VAT added. Delivery shown at checkout." }),
        add,
      ]);
      var title = el("h3", { tabindex: "-1" });
      var head = el("div", { class: "q-head" }, [title, el("button", { type: "button", class: "link-btn", text: "Choose a different file", onclick: function () { input.click(); } })]);
      var view = scene.ok ? canvas : el("p", { class: "viewer-fallback", text: "3D preview is not available in this browser. The price is still accurate." });
      result.appendChild(head);
      result.appendChild(el("div", { class: "q-grid" }, [el("div", { class: "q-view" }, [view, facts, chk]), el("div", { class: "q-side" }, [controls, price])]));
      ui = { title: title, mat: matF.select, fam: famF.select, swName: swName, swRow: swRow, swNote: swNote, inf: infF, qty: qty, fact: fact, checks: chk, amount: amount, unit: unit, next: next, add: add };
      syncColour(mat);
    }

    // Refill the finish list and the swatches for the chosen material and finish.
    function syncColour() {
      var mat = opts.material, mixed = opts.family === "mix";
      fill(ui.fam, familiesFor(mat), opts.family);
      ui.inf.hidden = !!byId(SITE.materials, mat).solidOnly;
      ui.swRow.textContent = "";
      if (mixed) {
        var pick = el("input", { type: "color", value: opts.mix.target, id: "qmix" + me, "aria-label": "The colour you want" }), chip = el("span", { class: "sw l-standard" }), out = el("span", { class: "mix-out" });
        var lab = el("a", { text: "Fine-tune it in the colour lab" });
        // The link carries the colour now chosen, so the colour lab opens on it.
        var show = function () { chip.setAttribute("style", "--c1:" + opts.mix.hex); out.textContent = "Nearest blend " + opts.mix.code + " · " + opts.mix.how; ui.swName.textContent = "mixed to order"; lab.setAttribute("href", "colours.html#mix=" + opts.mix.target.replace(/^#/, "")); };
        pick.addEventListener("input", function () { var b = blend(pick.value); if (b) { opts.mix = b; show(); update(); paint(); } });
        ui.swRow.appendChild(el("div", { class: "mix-pick" }, [pick, chip, out])); show();
        // The note may have been hidden by a plain colour that had nothing to say.
        ui.swNote.textContent = familyOf("mix").caveat + " "; ui.swNote.appendChild(lab); ui.swNote.hidden = false;
        return;
      }
      coloursFor(mat, opts.family).forEach(function (c) {
        var id = "qc" + me + "-" + c.i;
        ui.swRow.appendChild(el("input", { type: "radio", name: "qcol" + me, id: id, value: c.name, class: "sr-only", checked: c.name === opts.colour ? "" : false, onchange: function () { opts.colour = c.name; colourNote(); update(); paint(); } }));
        ui.swRow.appendChild(el("label", { for: id, class: "swatch " + swatchClass(c), title: c.name, style: swatchStyle(c) }, [el("span", { class: "sr-only", text: c.name })]));
      });
      colourNote();
    }
    function colourNote() {
      var c = row(), fam = familyOf(opts.family), bits = [];
      ui.swName.textContent = c.name;
      if (fam.caveat) bits.push(fam.caveat);
      if (!c.shelf && SITE.orderInNote) bits.push(SITE.orderInNote);
      ui.swNote.textContent = bits.join(" "); ui.swNote.hidden = !bits.length;
    }

    function update() {
      var a = current.analysis, line = priceLine(a, opts), mat = line.material, fam = line.family, setup = P.setupPerLine ? " + " + money(P.setupPerLine) + " set-up" : "";
      setText(ui.fact["Size"], a.size.map(function (s) { return s.toFixed(1); }).join(" × ") + " mm");
      setText(ui.fact["Volume"], (a.volume / 1000).toFixed(2) + " cm³");
      setText(ui.fact["Estimated weight"], line.grams.toFixed(1) + " g");
      setText(ui.fact["Triangles"], a.triangles.toLocaleString("en-GB"));
      roll(ui.amount, money(line.total));
      // The plain rate and the uplift are shown apart, so weight × rate × uplift comes to the price. A rounded uplifted rate would not.
      var least = "Minimum part price applies", rate = mat.name + " at " + money(mat.ratePerGram) + " per gram" + (fam.uplift ? " + " + percent(fam.uplift) + " for " + (fam.id === "mix" ? "mixing" : fam.name.toLowerCase()) : "");
      var fin = line.finish, lead = line.lead;
      if (fin.percent || fin.perPart) rate += " · " + fin.label.toLowerCase() + (fin.percent ? " + " + percent(fin.percent) : "") + (fin.perPart ? (fin.percent ? " and " : " + ") + money(fin.perPart) : "");
      if (lead.multiplier !== 1) rate += " · " + lead.label.toLowerCase() + " × " + lead.multiplier;
      setText(ui.unit, (opts.qty > 1 ? money(line.unit) + " each × " + opts.qty + (line.floored ? " · " + least : line.discount ? " · " + Math.round(line.discount * 100) + "% quantity discount applied" : line.atMinimum ? " · " + least : "") : line.atMinimum ? least : rate) + setup);
      // The next discount is offered only where it would be taken in full: a part held at the minimum price gets no cheaper.
      var nb = null; P.quantityBreaks.forEach(function (b) { if (!nb && b.from > opts.qty) nb = b; });
      if (nb && line.list * (1 - nb.discount) < P.minPerPart) nb = null;
      setText(ui.next, nb ? "Order " + nb.from + " or more for " + Math.round(nb.discount * 100) + "% off each part." : ""); ui.next.hidden = !nb;
      say();
    }

    function describe(c, l) { return l.material.name + ", " + (c.opts.family === "mix" && c.opts.mix ? "mixed " + c.opts.mix.code : c.opts.colour.toLowerCase()) + (l.material.solidOnly ? "" : ", " + l.infill.label.toLowerCase()) + ", " + l.finish.label.toLowerCase() + ", " + l.lead.label.toLowerCase() + (orderedIn(c.opts) ? ", colour ordered in" : ""); }

    // Colours that are ordered in add days to any lead time, Express included, so the order says which they are.
    function lateNote() {
      var names = []; cart.forEach(function (c) { if (orderedIn(c.opts) && names.indexOf(c.opts.colour) < 0) names.push(c.opts.colour); });
      return names.length ? (names.length > 1 ? names.slice(0, -1).join(", ") + " and " : "") + names[names.length - 1] + ": " + SITE.orderInNote : "";
    }

    function renderCart() {
      var old = cartBox.querySelector(".q-order"); if (old) typed = { name: old.name.value, email: old.email.value, notes: old.notes.value };
      cartBox.hidden = !cart.length; cartBox.textContent = ""; if (!cart.length) return;
      var sub = 0, rows = cart.map(function (c, i) {
        var l = priceLine(c.analysis, c.opts); sub = Math.round((sub + l.total) * 100) / 100;
        return el("tr", {}, [
          el("th", { scope: "row", text: c.name }),
          el("td", { text: describe(c, l) }),
          el("td", { class: "num", "data-label": "Qty", text: String(c.opts.qty) }),
          el("td", { class: "num", text: money(l.total) }),
          el("td", {}, [el("button", { type: "button", class: "link-btn", "aria-label": "Remove " + c.name, text: "Remove", onclick: function () {
            // The button pressed is gone after the redraw: the keyboard moves to the next line's button, else the line before, else back to the part.
            cart.splice(i, 1); renderCart();
            var left = cartBox.querySelectorAll("tbody button");
            (left[i] || left[i - 1] || ui.add).focus();
          } })]),
        ]);
      });
      var del = byId(P.delivery, delivery), free = P.freeDeliveryOver && sub >= P.freeDeliveryOver && del.id === P.delivery[0].id, delPrice = free ? 0 : del.price, total = Math.round((sub + delPrice) * 100) / 100;
      var needsReview = total > P.autoConfirmUpTo || cart.some(function (c) { return c.analysis.openEdges === null || c.opts.family === "mix" || checks(c.analysis).some(function (k) { return k.level === "warn"; }); });
      var totalLabel = SITE.brand.vatRegistered ? "Total excluding VAT" : "Total";
      var form = el("form", { class: "q-order", novalidate: "" }, [
        el("div", { class: "field" }, [el("label", { for: "oname" + me, text: "Your name" }), el("input", { id: "oname" + me, name: "name", autocomplete: "name", required: "" })]),
        el("div", { class: "field" }, [el("label", { for: "oemail" + me, text: "Email" }), el("input", { id: "oemail" + me, name: "email", type: "email", autocomplete: "email", required: "" })]),
        el("div", { class: "field wide" }, [el("label", { for: "onotes" + me, text: "Notes (tolerances, deadline, anything we should know)" }), el("textarea", { id: "onotes" + me, name: "notes", rows: "3" })]),
        el("p", { class: "q-hint wide", text: needsReview ? "A person checks this order and confirms the price by email before you pay." : "This price is final. We confirm by email and you pay only after that." }),
        el("button", { type: "submit", class: "btn primary", text: "Send order request" }),
        el("p", { class: "q-status wide", role: "status", "aria-live": "polite" }),
      ]);
      form.name.value = typed.name; form.email.value = typed.email; form.notes.value = typed.notes;
      form.addEventListener("submit", function (e) { e.preventDefault(); submit(form, sub, del, delPrice, total); });
      cartBox.appendChild(el("h3", { tabindex: "-1", text: "Your order" }));
      cartBox.appendChild(el("div", { class: "table-wrap" }, [el("table", {}, [
        el("thead", {}, [el("tr", {}, ["Part", "Options", "Qty", "Price", ""].map(function (h, i) { return el("th", { scope: "col", class: i === 2 || i === 3 ? "num" : null, text: h }); }))]),
        el("tbody", {}, rows),
        el("tfoot", {}, [
          el("tr", {}, [el("th", { scope: "row", colspan: "3", text: "Parts" }), el("td", { class: "num", text: money(sub) }), el("td")]),
          el("tr", {}, [el("th", { scope: "row", colspan: "3" }, [select("qdel" + me, "Delivery", P.delivery, delivery, function (v) { delivery = v; renderCart(); var s = document.getElementById("qdel" + me); if (s) s.focus(); }, function (d) { var gratis = !d.price || (P.freeDeliveryOver && sub >= P.freeDeliveryOver && d.id === P.delivery[0].id); return d.label + (gratis ? " · free" : " · " + money(d.price)); })]), el("td", { class: "num", text: delPrice ? money(delPrice) : "Free" }), el("td")]),
          el("tr", { class: "grand" }, [el("th", { scope: "row", colspan: "3", text: totalLabel }), el("td", { class: "num", text: money(total) }), el("td")]),
        ]),
      ])]));
      if (free && del.price) cartBox.appendChild(el("p", { class: "q-hint", text: del.label + " delivery is free on orders of " + money(P.freeDeliveryOver) + " or more." }));
      var late = lateNote(); if (late) cartBox.appendChild(el("p", { class: "q-hint", text: late }));
      if (P.minOrder && sub < P.minOrder) cartBox.appendChild(el("p", { class: "q-status error", text: "The minimum order is " + money(P.minOrder) + ". Add another part, or add this one again with a larger quantity." }));
      else cartBox.appendChild(form);
    }

    function summary(sub, del, delPrice, total, f) {
      var lines = ["Order request from " + f.name.value + " <" + f.email.value + ">", ""];
      cart.forEach(function (c, i) {
        var l = priceLine(c.analysis, c.opts), a = c.analysis, mixed = c.opts.family === "mix" && c.opts.mix;
        lines.push((i + 1) + ". " + c.name + " × " + c.opts.qty + " = " + money(l.total));
        lines.push("   " + l.material.name + " · " + (mixed ? "mixed to order " + c.opts.mix.code + " (asked for " + c.opts.mix.target + ")" : c.opts.colour + " (" + l.family.name + ")") + " · " + (l.material.solidOnly ? "solid" : l.infill.label) + " · " + l.finish.label + " · " + l.lead.label + " (" + l.lead.days + ")" + (orderedIn(c.opts) ? " · colour ordered in" : ""));
        lines.push("   " + a.size.map(function (s) { return s.toFixed(1); }).join(" x ") + " mm · " + (a.volume / 1000).toFixed(2) + " cm3 · " + l.grams.toFixed(1) + " g");
      });
      lines.push("", "Parts: " + money(sub), "Delivery: " + del.label + " " + (delPrice ? money(delPrice) : "free"), (SITE.brand.vatRegistered ? "Total excluding VAT: " : "Total: ") + money(total));
      var late = lateNote(); if (late) lines.push(late);
      lines.push("", "Notes: " + (f.notes.value || "none"));
      return lines.join("\n");
    }

    function submit(form, sub, del, delPrice, total) {
      var st = form.querySelector(".q-status"), btn = form.querySelector("button[type=submit]");
      if (!form.name.value.trim() || !/^\S+@\S+\.\S+$/.test(form.email.value)) { st.className = "q-status wide error"; st.textContent = "Add your name and a valid email address so we can confirm the order."; (form.name.value.trim() ? form.email : form.name).focus(); return; }
      var body = summary(sub, del, delPrice, total, form);
      if (SITE.forms.mode === "post" && SITE.forms.endpoint) {
        var fd = new FormData(); fd.append("name", form.name.value); fd.append("email", form.email.value); fd.append("summary", body);
        cart.forEach(function (c) { if (c.file) fd.append("files", c.file, c.name); });
        st.className = "q-status wide"; st.textContent = "Sending…"; btn.disabled = true;
        fetch(SITE.forms.endpoint, { method: "POST", body: fd, headers: { Accept: "application/json" } })
          .then(function (r) {
            if (!r.ok) throw new Error();
            // The form is gone, so the keyboard moves to the confirmation, which is also read out.
            var sent = el("p", { class: "q-status", role: "status", tabindex: "-1", text: "Order request sent. We will confirm by email." });
            cart.length = 0; typed = { name: "", email: "", notes: "" }; cartBox.textContent = ""; cartBox.appendChild(sent); sent.focus();
          })
          .catch(function () { btn.disabled = false; st.className = "q-status wide error"; st.textContent = "The request could not be sent. Please email " + SITE.brand.email + " with your files."; });
      } else {
        // Email apps refuse very long links, so a long order is shown on the page to copy instead.
        var text = body + "\n\n(Please attach your 3D files to this email.)", head = "mailto:" + SITE.brand.email + "?subject=" + encodeURIComponent("Order request: " + cart.length + " part" + (cart.length > 1 ? "s" : "")) + "&body=";
        var href = head + encodeURIComponent(text), long = href.length > 1900;
        if (long) href = head + encodeURIComponent("(Paste the order details copied from the website here, and attach your 3D files.)");
        var box = form.querySelector(".q-copy");
        if (!box) {
          var area = el("textarea", { readonly: "", rows: "8", "aria-label": "Your order details" });
          var copy = el("button", { type: "button", class: "btn small", text: "Copy order details", onclick: function () { area.select(); var done = function () { copy.textContent = "Copied"; }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(area.value).then(done, function () {}); else { try { document.execCommand("copy"); done(); } catch (e) {} } } });
          box = el("div", { class: "q-copy wide" }, [area, copy]); box.area = area; form.appendChild(box);
        }
        box.area.value = text;
        location.href = href;
        st.className = "q-status wide";
        st.textContent = (long ? "Your email app should open. This order is too long to fill in automatically: copy the details below into the email, attach your 3D files and press send." : "Your email app should open with the order details. Attach your 3D files and press send.") + " If nothing opens, copy the details below and email them to " + SITE.brand.email + ".";
      }
    }
  }

  window.QuoteEngine = { parseSTL: parseSTL, analyse: analyse, priceLine: priceLine, sampleBracket: sampleBracket, blend: blend };
  document.querySelectorAll("[data-quote]").forEach(mount);
  // Buttons elsewhere on the page that start the first quote tool.
  [].forEach.call(document.querySelectorAll("[data-quote-pick]"), function (b) { b.addEventListener("click", function () { if (mounts[0]) mounts[0].pick(); }); });
  [].forEach.call(document.querySelectorAll("[data-quote-sample]"), function (b) { b.addEventListener("click", function () { if (mounts[0]) mounts[0].sample(); }); });
})();
