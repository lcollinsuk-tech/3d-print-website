/* Colour lab: try every colour and finish on a 3D part, or pick any colour and see the nearest
   blend the studio's mixing printers can make. Needs config.js, colour.js and art.js. */
(function () {
  "use strict";
  var SITE = window.SITE, root = document.querySelector("[data-lab]");
  if (!SITE || !root || !SITE.colours) return;
  var FAM = SITE.finishes, MIX = SITE.mixing, C = window.Colour, MATS = {};
  SITE.materials.forEach(function (m) { MATS[m.id] = m; });
  var COLS = SITE.colours.map(function (c, i) { var h = c[2].split(" "); return { i: i, fam: FAM[c[0]], name: c[1], hex: h[0], hex2: h[1] || "", hex3: h[2] || "", mats: c[3].split(" "), shelf: !!c[4] }; });
  var art = document.getElementById("lab-art");
  var q = function (k) { return root.querySelector("[data-lab-" + k + "]"); };
  var out = { sw: q("sw"), fam: q("fam"), name: q("name"), line: q("line"), mats: q("mats"), price: q("price"), stock: q("stock"), caveat: q("caveat"), go: q("go") };
  var cap = q("cap"), capGo = q("capgo");
  function go(href, name) { out.go.href = href; if (capGo) capGo.href = href; if (cap && name) cap.textContent = name; }
  var nightBtn = q("night"), filter = document.getElementById("lab-mat"), buttons = [].slice.call(root.querySelectorAll(".swatch-btn"));
  var state = { colour: null, material: "", mode: "stock", mix: null };

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    for (var k in attrs || {}) { if (k === "text") n.textContent = attrs[k]; else if (attrs[k] !== false && attrs[k] != null) n.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  function list(names) { return names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names[names.length - 1] : names[0] || ""; }
  function uplift(u) { return u ? "+" + Math.round(u * 100) + "% per gram" : "Standard rate"; }
  function swatch(c, cls) { return el("span", { class: "sw l-" + c.fam.look + (c.fam.gloss != null && c.fam.gloss < 0.2 ? " flat" : "") + (cls ? " " + cls : ""), style: "--c1:" + c.hex + (c.hex2 ? ";--c2:" + c.hex2 : "") + (c.hex3 ? ";--c3:" + c.hex3 : "") }); }
  function flat(hex, cls) { return el("span", { class: "sw l-standard" + (cls ? " " + cls : ""), style: "--c1:" + hex }); }
  function put(node, child) { node.textContent = ""; node.appendChild(child); }

  /* ---------- the 3D part ---------- */

  var flatBox = null;
  function draw(d, reprint) {
    if (art && document.documentElement.classList.contains("no-gl")) {
      if (!flatBox) { flatBox = el("span", { "aria-hidden": "true" }); art.parentNode.insertBefore(flatBox, art); }
      flatBox.className = "lab-flat sw l-" + (d.look || "standard") + (d.gloss != null && d.gloss < 0.2 ? " flat" : "");
      flatBox.setAttribute("style", "--c1:" + d.hex + (d.hex2 ? ";--c2:" + d.hex2 : "") + (d.hex3 ? ";--c3:" + d.hex3 : ""));
      return;
    }
    if (!art || !window.PrintArt) return;
    var ds = art.dataset;
    ds.color = d.hex;
    if (d.hex2) ds.color2 = d.hex2; else delete ds.color2;
    if (d.hex3) ds.color3 = d.hex3; else delete ds.color3;
    if (d.look && d.look !== "standard") ds.finish = d.look; else delete ds.finish;
    ds.gloss = d.gloss == null ? 0.4 : d.gloss;
    window.PrintArt.refresh(art, !!reprint);
  }
  /* The button's label names what a press will do, so it carries no pressed state: "Lights on, pressed" would say the opposite. */
  function lights(off) {
    if (!nightBtn) return;
    nightBtn.textContent = off ? "Lights on" : "Lights off";
    root.classList.toggle("lights-off", !!off);
    if (window.PrintArt) window.PrintArt.lights(art, off ? 1 : 0);
  }
  if (nightBtn) {
    nightBtn.removeAttribute("aria-pressed");
    nightBtn.addEventListener("click", function () { lights(!root.classList.contains("lights-off")); });
  }

  [].forEach.call(root.querySelectorAll("[data-lab-shape]"), function (b) {
    b.addEventListener("click", function () {
      [].forEach.call(root.querySelectorAll("[data-lab-shape]"), function (o) { o.setAttribute("aria-pressed", String(o === b)); });
      if (art) { art.dataset.art = b.getAttribute("data-lab-shape"); if (window.PrintArt) window.PrintArt.refresh(art, true); }
    });
  });

  /* ---------- stocked colours ---------- */

  function materialFor(c) {
    if (state.material && c.mats.indexOf(state.material) >= 0) return state.material;
    return c.mats.indexOf(SITE.defaultMaterial) >= 0 ? SITE.defaultMaterial : c.mats[0];
  }
  function pick(c, quiet) {
    state.colour = c; state.mode = "stock";
    buttons.forEach(function (b) { b.setAttribute("aria-pressed", String(+b.getAttribute("data-i") === c.i)); });
    put(out.sw, swatch(c, "big"));
    out.fam.textContent = c.fam.name; out.name.textContent = c.name; out.line.textContent = c.fam.line;
    out.mats.textContent = list(c.mats.map(function (id) { return MATS[id].name; }));
    out.price.textContent = uplift(c.fam.uplift);
    out.stock.textContent = c.shelf ? "On the shelf" : "Ordered in";
    var notes = []; if (c.fam.caveat) notes.push(c.fam.caveat); if (!c.shelf && SITE.orderInNote) notes.push(SITE.orderInNote);
    out.caveat.textContent = notes.join(" "); out.caveat.hidden = !notes.length;
    go("quote.html#m=" + materialFor(c) + "&c=" + encodeURIComponent(c.name), c.name);
    out.go.firstChild.nodeValue = "Price my part in this colour ";
    if (nightBtn) { nightBtn.hidden = c.fam.look !== "glow"; lights(false); }
    if (!quiet) draw({ hex: c.hex, hex2: c.hex2, hex3: c.hex3, look: c.fam.look, gloss: c.fam.gloss });
  }
  root.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest(".swatch-btn") : null;
    if (b && root.contains(b)) pick(COLS[+b.getAttribute("data-i")]);
  });

  function applyFilter() {
    var m = state.material, shown = 0;
    buttons.forEach(function (b) { var ok = !m || (" " + b.getAttribute("data-m") + " ").indexOf(" " + m + " ") >= 0; b.hidden = !ok; if (ok) shown++; });
    [].forEach.call(root.querySelectorAll("[data-fam]"), function (f) {
      var k = f.querySelectorAll(".swatch-btn:not([hidden])").length, cnt = f.querySelector("[data-fam-count]");
      f.hidden = !k; if (cnt) { cnt.textContent = k; cnt.parentNode.lastChild.nodeValue = k === 1 ? " colour" : " colours"; }
    });
    [].forEach.call(root.querySelectorAll("[data-group]"), function (g) { g.hidden = !g.querySelector("[data-fam]:not([hidden])"); });
    var tabCount = root.querySelector("#tab-stock small"); if (tabCount) tabCount.textContent = shown;
    if (state.mode === "stock" && state.colour && m && state.colour.mats.indexOf(m) < 0) {
      var firstBtn = root.querySelector(".swatch-btn:not([hidden])"); if (firstBtn) pick(COLS[+firstBtn.getAttribute("data-i")]);
    } else if (state.mode === "stock" && state.colour) go("quote.html#m=" + materialFor(state.colour) + "&c=" + encodeURIComponent(state.colour.name));
  }
  function setFilter(id) { if (filter && state.material !== id) { filter.value = id; state.material = filter.value; applyFilter(); } }
  if (filter) filter.addEventListener("change", function () { state.material = filter.value; applyFilter(); });

  /* ---------- tabs ---------- */

  var tabs = [].slice.call(root.querySelectorAll('[role="tab"]')), mixUI = null;
  function showTab(id, focus) {
    tabs.forEach(function (t) {
      var on = t.id === id, pane = document.getElementById(t.getAttribute("aria-controls"));
      t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1;
      if (pane) pane.hidden = !on;
      if (on && focus) t.focus();
    });
    if (id === "tab-mix" && mixUI) mixUI.show();
    else if (state.colour) pick(state.colour);
  }
  tabs.forEach(function (t, i) {
    t.addEventListener("click", function () { showTab(t.id); });
    t.addEventListener("keydown", function (e) {
      var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (d) { e.preventDefault(); showTab(tabs[(i + d + tabs.length) % tabs.length].id, true); }
    });
  });

  /* ---------- mix any colour ---------- */

  function buildMixer(host) {
    var mixer;
    try { mixer = C.mixer(MIX.inputs, MIX.step); } catch (e) { return null; }
    var L0 = 0.14, L1 = 0.97, CMAX = 0.32, cur = { L: 0.7, C: 0.12, h: 200 }, target = "#888888";
    /* A screen's black is darker than any plastic and its white is lighter. Before a listed colour is rated against the
       colour asked for, that colour's lightness is brought inside the range of the filaments, as mixer.match() does for the blend. */
    var LS = MIX.inputs.map(function (i) { return C.toOklab(i.hex)[0]; }), LMIN = Math.min.apply(null, LS), LMAX = Math.max.apply(null, LS);
    function fair(hex) { var lab = C.toOklab(hex); lab[0] = Math.max(LMIN, Math.min(LMAX, lab[0])); return C.fromOklab(lab); }
    var POOL = COLS.filter(function (c) { return !c.hex2; });   /* every single-colour row, whatever the material filter on the other tab says */
    var color = el("input", { type: "color", id: "mix-color", value: target });
    var HINT = "Use 6 characters, for example #ff6a13.", hint = el("p", { class: "mix-hint", id: "mix-hex-hint", text: HINT }), bad = false;   /* both wordings fit one line, so nothing below jumps */
    var hexIn = el("input", { type: "text", id: "mix-hex", maxlength: "7", spellcheck: "false", autocomplete: "off", inputmode: "text", value: target, "aria-describedby": "mix-hex-hint", "aria-invalid": "false" });
    function slider(id, label, max) { var r = el("input", { type: "range", id: id, min: "0", max: String(max), step: "1", value: "0" }); return { input: r, row: el("div", { class: "mix-slide" }, [el("label", { for: id, text: label }), r]) }; }
    var sL = slider("mix-l", "Lightness", 100), sC = slider("mix-c", "Strength", 100), sH = slider("mix-h", "Hue", 360);
    var asked = flat(target, "big"), made = flat(target, "big"), askedHex = el("b"), how = el("b", { class: "how" });
    var recipe = el("div", { class: "mix-recipe" }), lines = MIX.inputs.map(function (inp) {
      var bar = el("i"), pc = el("b", { text: "0%" });
      recipe.appendChild(el("div", { class: "mix-line" }, [el("span", { class: "mix-dot", style: "--c1:" + inp.hex }), el("span", { class: "mix-nm", text: inp.name }), el("span", { class: "track" }, [bar]), pc]));
      return { bar: bar, pc: pc };
    });
    var code = el("p", { class: "mix-code" }), verdict = el("p", { class: "mix-verdict" }), nearBox = el("div", { class: "mix-near-row" });
    host.textContent = "";
    host.appendChild(el("div", { class: "mixer" }, [
      el("div", { class: "mix-inputs" }, [
        el("div", { class: "mix-target" }, [el("div", { class: "field" }, [el("label", { for: "mix-color", text: "Your colour" }), color]), el("div", { class: "field" }, [el("label", { for: "mix-hex", text: "Colour code" }), hexIn]), hint]),
        sH.row, sC.row, sL.row,
      ]),
      el("div", { class: "mix-result", role: "status", "aria-live": "polite" }, [
        el("div", { class: "mix-pair" }, [
          el("figure", {}, [asked, el("figcaption", {}, ["You asked for ", askedHex])]),
          el("span", { class: "mix-arrow", "aria-hidden": "true", text: "→" }),
          el("figure", {}, [made, el("figcaption", {}, ["Predicted blend: ", how])]),
        ]),
        recipe, code, verdict,
      ]),
      el("div", { class: "mix-near" }, [el("h4", { text: "Nearest colours in our range" }), nearBox]),
    ]));

    function grad(fn, n) { var s = []; for (var i = 0; i <= n; i++) s.push(C.hex(fn(i / n))); return "linear-gradient(90deg," + s.join(",") + ")"; }
    function tracks() {
      sH.input.style.setProperty("--track", grad(function (t) { return C.fromOklch(cur.L, Math.min(cur.C, 0.14) + 0.04, t * 360).rgb; }, 18));
      sC.input.style.setProperty("--track", grad(function (t) { return C.fromOklch(cur.L, t * CMAX, cur.h).rgb; }, 8));
      sL.input.style.setProperty("--track", grad(function (t) { return C.fromOklch(L0 + t * (L1 - L0), cur.C, cur.h).rgb; }, 10));
    }
    function sliders() {
      sL.input.value = String(Math.round((cur.L - L0) / (L1 - L0) * 100)); sC.input.value = String(Math.round(Math.min(1, cur.C / CMAX) * 100)); sH.input.value = String(Math.round(cur.h));
    }
    var VERDICT = {
      "very close": "Our printers should blend this colour very closely.",
      "close": "A close blend. Side by side you may see a small difference.",
      "similar": "The nearest blend is similar, but you would see the difference.",
      "different": "This colour is outside what " + MIX.inputs.length + " filaments can blend. The nearest blend is shown; a listed colour below may be closer.",
    };
    var result = null, FINE = +MIX.fine || 0;
    function near() {
      var found = C.nearest(fair(target), POOL, 4), top = found[0];
      nearBox.textContent = "";
      /* When a listed colour is plainly nearer than the best blend, say so: a spool is also cheaper than a blend. */
      var shelf = result && top && result.how !== "very close" && top.distance < result.distance - 1.5 ? top : null;
      if (result) verdict.textContent = VERDICT[result.how] + (shelf ? " " + shelf.item.name + (shelf.item.shelf ? " from our shelf" : " from our range") + " is nearer." : "");
      found.forEach(function (r) {
        var b = el("button", { type: "button", class: "near-btn" + (shelf === r ? " best" : "") }, [swatch(r.item), el("span", {}, [el("b", { text: r.item.name }), el("small", { text: r.item.fam.name + " · " + C.closeness(r.distance) + (shelf === r ? " · nearer than the blend" : "") })])]);
        b.addEventListener("click", function () {
          if (state.material && r.item.mats.indexOf(state.material) < 0) setFilter("");   /* or the filter would keep this colour's swatch hidden */
          showTab("tab-stock"); pick(r.item); var sb = root.querySelector('.swatch-btn[data-i="' + r.item.i + '"]'); if (sb) { sb.scrollIntoView({ block: "center" }); sb.focus({ preventScroll: true }); }
        });
        nearBox.appendChild(b);
      });
    }
    function card() {
      if (!result) return;
      state.mode = "mix";
      buttons.forEach(function (b) { b.setAttribute("aria-pressed", "false"); });
      put(out.sw, flat(result.hex, "big"));
      out.fam.textContent = "Mixed to order"; out.name.textContent = mixer.code(result.parts); out.line.textContent = VERDICT[result.how];
      out.mats.textContent = list(MIX.materials.map(function (id) { return MATS[id] ? MATS[id].name : id; }));
      out.price.textContent = uplift(MIX.uplift); out.stock.textContent = "Blended for your job";
      out.caveat.textContent = "A blend is the nearest shade we can mix, not an exact match to a paint chart or brand colour."; out.caveat.hidden = false;
      go("quote.html#m=" + MIX.materials[0] + "&mix=" + target.slice(1), "Blend " + mixer.code(result.parts));
      out.go.firstChild.nodeValue = "Price my part in this blend ";
      if (nightBtn) { nightBtn.hidden = true; lights(false); }
      draw({ hex: result.hex, look: "standard", gloss: 0.4 });
    }
    function solve(paint) {
      var r = mixer.match(target, FINE);
      result = { parts: r.parts, hex: r.hex, how: C.closeness(r.distance), distance: r.distance };
      asked.style.setProperty("--c1", target); made.style.setProperty("--c1", result.hex);
      askedHex.textContent = target; how.textContent = result.how;
      lines.forEach(function (l, i) { l.bar.style.transform = "scaleX(" + (r.parts[i] / 100) + ")"; l.pc.textContent = r.parts[i] + "%"; });
      code.textContent = "Recipe " + mixer.code(r.parts); verdict.textContent = VERDICT[result.how];
      root.setAttribute("data-mix", result.how.replace(" ", "-"));
      near();
      if (paint) card();
    }
    function fromSliders(e) {
      /* only the slider that moved is read, so the other two keep the exact values of the colour that was typed or picked */
      var moved = e && e.target;
      if (moved === sL.input) cur.L = L0 + (+sL.input.value / 100) * (L1 - L0);
      else if (moved === sC.input) cur.C = (+sC.input.value / 100) * CMAX;
      else cur.h = +sH.input.value % 360;
      var g = C.fromOklch(cur.L, cur.C, cur.h);
      target = C.hex(g.rgb); color.value = target; hexIn.value = target; flag(false); tracks(); solve(true);
    }
    /* A code that cannot be read is marked in words and for screen readers, not by the border colour alone. */
    function flag(now) {
      if (now === bad) return;
      bad = now;
      hexIn.classList.toggle("bad", bad); hexIn.setAttribute("aria-invalid", String(bad));
      hint.classList.toggle("bad", bad); hint.textContent = bad ? "Not a colour code yet. Example: #ff6a13." : HINT;
    }
    function fromHex(hex, keepField) {
      var rgb = C.parse(hex); if (!rgb) return false;
      target = C.hex(rgb); var lch = C.toOklch(rgb);
      cur.L = Math.max(L0, Math.min(L1, lch[0])); cur.C = Math.min(CMAX, lch[1]); if (lch[1] > 0.004) cur.h = lch[2];
      color.value = target; if (!keepField) { hexIn.value = target; flag(false); } sliders(); tracks(); solve(true);
      return true;
    }
    [sL, sC, sH].forEach(function (s) { s.input.addEventListener("input", fromSliders); });
    color.addEventListener("input", function () { fromHex(color.value); });
    hexIn.addEventListener("input", function () { flag(!fromHex(hexIn.value, true)); });
    hexIn.addEventListener("change", function () { hexIn.value = target; flag(false); });
    return { show: function () { if (!result) fromHex(state.colour && !state.colour.hex2 ? state.colour.hex : "#2a9d8f"); else card(); }, set: fromHex };
  }

  var mixHost = q("mix");
  if (mixHost && MIX && C) mixUI = buildMixer(mixHost);
  if (!mixUI) { var mt = document.getElementById("tab-mix"); if (mt && !(MIX && C)) mt.hidden = true; }

  /* ---------- start ---------- */

  var start = COLS.filter(function (c) { return c.name === SITE.defaultColour; })[0] || COLS[0];
  pick(start, document.documentElement.classList.contains("no-gl") ? false : true);
  /* Scrolls a part of the lab to the top of the screen; the stylesheet's scroll margins keep it clear of the header and the
     stuck preview. On arrival the page lands there at once: a glide that starts while the page is still loading can stall. */
  function reveal(node, arriving) {
    if (!node) return;
    var de = document.documentElement, was = de.style.scrollBehavior;
    if (arriving) de.style.scrollBehavior = "auto";
    node.scrollIntoView();
    if (arriving) de.style.scrollBehavior = was;
  }
  /* Links into the lab: #mix opens the mixer, #mix=7b3fa0 opens it on that colour (the quote tool sends a blend here to
     fine-tune), #for-petg lists one material's colours, #fam-silk goes to one finish. Each scrolls to what it changed. */
  function route(arriving) {
    var h = location.hash.replace(/^#/, ""), mixTo = h === "mix" ? "" : h.indexOf("mix=") === 0 ? h.slice(4) : null;
    if (mixTo !== null && mixUI) {
      // Only a whole colour code is taken; anything else just opens the mixer on its current colour.
      var code = /^(?:%23|#)?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(mixTo);
      if (code) mixUI.set("#" + code[1]);
      showTab("tab-mix");
      reveal(document.getElementById("mix"), arriving);
      return;
    }
    showTab("tab-stock");
    if (h.indexOf("for-") === 0 && MATS[h.slice(4)] && filter) {
      setFilter(h.slice(4));
      reveal(root.querySelector(".lab-tabs"), arriving);
    } else if (h.indexOf("fam-") === 0) {
      var sec = document.getElementById(h);
      if (!sec || !sec.hasAttribute("data-fam")) return;
      if (sec.hidden) setFilter("");   /* the material filter was hiding this whole finish */
      var b = sec.querySelector(".swatch-btn:not([hidden])");
      if (b) { pick(COLS[+b.getAttribute("data-i")]); reveal(sec, arriving); }
    }
  }
  route(true);
  window.addEventListener("hashchange", function () { route(false); });
})();
