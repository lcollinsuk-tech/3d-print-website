/* Artwork: the print scene in the homepage hero and the drawn parts used across the site.
   Everything is rendered live by scene.js. There are no image files. */
(function () {
  "use strict";
  var G = window.PrintGL;
  if (!G) return;
  var mq = function (q) { return !!(window.matchMedia && matchMedia(q).matches); };
  var root = document.documentElement, SITE = window.SITE || {};
  // Motion is off when the system asks for less of it, or when the page says so with data-motion="off" on <html>.
  var reduce = mq("(prefers-reduced-motion: reduce)") || root.getAttribute("data-motion") === "off", touch = mq("(hover: none)");

  function mixRgb(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  var look = G.look;

  /* ---------- drawn parts: <canvas data-art="gears" data-color="#ff4a12" data-finish="silk"> ---------- */

  var REST = 12000;   // ms a self-turning part stays where a visitor put it before it turns again
  var shared = null;
  function sharedScene() {
    if (shared === null) { var s = new G.Scene(document.createElement("canvas"), { manual: true }); shared = s.ok ? s : false; }
    return shared;
  }

  function setup(el) {
    var d = el.dataset, m = G.model(d.art), v = m.view || {}, dark = d.tone === "dark", old = el._art, L = look({ colour: d.color, colour2: d.color2, colour3: d.color3, colours: d.colors, finish: d.finish });
    el._art = {
      mesh: m, auto: d.spin === "auto", hold: old ? old.hold : false, heldAt: old && old.hold ? performance.now() : 0, intro: old ? old.intro : 0, drag: false, squash: 0, press: old ? old.press : 0, lights: old ? old.lights : null,
      view: { yaw: old ? old.view.yaw : d.yaw != null ? +d.yaw : v.yaw, pitch: d.pitch != null ? +d.pitch : v.pitch, dist: v.dist, fov: 0.5, lift: 0.44, fit: true, padX: 1.16, padY: 1.2, zoom: d.zoom != null ? +d.zoom : 1 },
      style: {
        color: L.color, color2: L.color2, color3: L.color3, colors: L.colors, finish: L.finish,
        glow: [1, 0.42, 0.1], gloss: d.gloss != null ? +d.gloss : 0.3, lines: d.lines != null ? +d.lines : 1, layers: +d.layers || 46,
        grid: dark ? [0.2, 0.235, 0.29] : [0.74, 0.77, 0.82], plate: null, shadow: dark ? 0.62 : 0.34, floor: dark ? [0.03, 0.036, 0.05] : [0.36, 0.37, 0.39],
        cut: old ? old.style.cut : null, cap: true, nozzle: null, night: old ? old.style.night : 0, heat: 0.5, squash: old ? old.style.squash : 0,
      },
    };
    return el._art;
  }

  function paint(el) {
    var sc = sharedScene();
    if (!sc) return false;
    var A = el._art || setup(el);
    var dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(el.clientWidth * dpr), h = Math.round(el.clientHeight * dpr);
    if (!w || !h) return false;
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    var c = sc.canvas;
    // The shared canvas only ever grows, and each part is drawn in its bottom left corner.
    // Resizing it for every part of a different size costs several times more than the drawing itself.
    if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); }
    sc.size = [w, h];
    sc.setMesh(A.mesh); sc.view = A.view; sc.style = A.style;
    if (!sc.draw()) return false;
    var ctx = el.getContext("2d");
    ctx.clearRect(0, 0, w, h); ctx.drawImage(c, 0, c.height - h, w, h, 0, 0, w, h);
    el._painted = true;
    return true;
  }

  var arts = [].slice.call(document.querySelectorAll("canvas[data-art]")), spinning = null, centre = null, live = [];
  function wake(el) { if (live.indexOf(el) < 0) live.push(el); }

  // Other scripts change a drawn part by editing its data attributes, then calling refresh.
  window.PrintArt = {
    refresh: function (el, reprint) { if (!sharedScene()) return; var A = setup(el); if (reprint && !reduce) { A.intro = performance.now(); A.style.cut = 0; } wake(el); paint(el); },
    press: function (el, amount) { if (!el._art) setup(el); el._art.press = amount; wake(el); if (reduce) { el._art.style.squash = amount; paint(el); } },
    lights: function (el, off) { if (!el._art) setup(el); el._art.lights = off == null ? null : off ? 1 : 0; wake(el); if (reduce) { el._art.style.night = el._art.lights || 0; paint(el); } },
    look: look,
  };

  if (arts.length) {
    if (!sharedScene()) root.classList.add("no-gl");
    else {
      var last = 0;
      var tick = function (now) {
        requestAnimationFrame(tick);
        var dt = Math.min(0.05, (now - last) / 1000); last = now;
        if (document.hidden) return;
        for (var i = live.length - 1; i >= 0; i--) {
          var el = live[i], A = el._art, need = false, busy = false, s = A.style;
          if (!el._visible) { if (!A.intro) live.splice(i, 1); continue; }
          if (A.intro) {                                            // print the part in, plate upwards
            var p = (now - A.intro) / 850;
            if (p >= 1) { s.cut = null; A.intro = 0; } else { s.cut = 1 - Math.pow(1 - p, 3); busy = true; }
            need = true;
          }
          // A self-turning part that was dragged rests where it was put, then turns again after REST ms without a new drag, colour or shape.
          if (A.hold && A.auto && !A.drag) { if (now - A.heldAt > REST) A.hold = false; else busy = true; }
          var on = el === spinning || el === centre, rate = A.drag || A.hold ? 0 : el === spinning ? 0.7 : A.auto ? 0.2 : el === centre ? 0.32 : 0;
          if (rate) { A.view.yaw += rate * dt; need = busy = true; }
          var night = A.lights != null ? A.lights : s.finish === "glow" && on ? 1 : 0;   // glow filament: the lights go down while you look at it
          if (s.night !== night) { s.night += Math.max(-dt * 2.2, Math.min(dt * 2.2, night - s.night)); need = busy = true; }
          if (s.finish === "thermo" && (on || A.auto)) { s.heat = 0.5 + 0.8 * Math.sin(now / 1500); need = busy = true; }
          if (Math.abs(s.squash - A.press) > 0.001 || Math.abs(A.squashV || 0) > 0.001) {   // a spring, so soft parts bounce back
            A.squashV = ((A.squashV || 0) + (A.press - s.squash) * 180 * dt) * Math.pow(0.0006, dt);
            s.squash = Math.max(0, Math.min(0.6, s.squash + A.squashV * dt)); need = busy = true;
          }
          if (A.dirty) { A.dirty = false; need = true; }
          if (need) paint(el);
          if (!busy && !A.drag) live.splice(i, 1);
        }
      };
      var show = function (el) {
        el._visible = true;
        var A = el._art || setup(el);
        if (!el._painted && !reduce && el.dataset.intro !== "off") { A.intro = performance.now(); A.style.cut = 0; }
        if (!el._painted) paint(el);
        wake(el);
      };
      if ("IntersectionObserver" in window) {
        var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) show(e.target); else e.target._visible = false; }); }, { rootMargin: "60px 0px" });
        arts.forEach(function (el) { io.observe(el); });
      } else arts.forEach(show);

      arts.forEach(function (el) {
        var host = el.closest("[data-art-host]") || el, start = null, moved = false, nodrag = false;
        if (!reduce) {
          host.addEventListener("pointerenter", function (e) { if (e.pointerType === "touch") return; if (!el._art) setup(el); if (!el._art.auto) el._art.hold = false; spinning = el; host.classList.add("looking"); wake(el); });
          host.addEventListener("pointerleave", function () { if (spinning === el) spinning = null; host.classList.remove("looking"); wake(el); });
        }
        // Drag sideways to turn a part; a vertical drag still scrolls the page. A part that has been dragged stays where it was put:
        // one that turns by itself rests for a while (REST), the others turn again the next time they are looked at.
        var end = function (e) {
          if (!start) return;
          if (moved && e.type !== "pointercancel") { el._art.hold = true; el._art.heldAt = performance.now(); }   // put there on purpose; a cancel means the browser took the swipe to scroll the page
          el._art.drag = false; start = null;
          setTimeout(function () { moved = false; }, 0);    // the click that ends a mouse drag arrives before this and is dropped below; a touch drag has no click
        };
        el.addEventListener("pointerdown", function (e) { if (e.button !== 0) return; if (!el._art) setup(el); start = [e.clientX, el._art.view.yaw]; moved = false; });
        el.addEventListener("pointermove", function (e) {
          if (!start) return;
          if (!(e.buttons & 1)) { end(e); return; }         // the button was let go where this canvas could not see it
          var dx = e.clientX - start[0];
          if (!moved && Math.abs(dx) < 6) return;
          if (!moved) { moved = true; el._art.drag = true; try { el.setPointerCapture(e.pointerId); } catch (x) {} }
          el._art.view.yaw = start[1] - dx * 0.012; el._art.dirty = true; wake(el);
          if (reduce) paint(el);
        });
        el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
        el.addEventListener("pointerleave", function (e) { if (!moved) end(e); });   // a press that leaves the picture before it turns anything is over
        host.addEventListener("pointerdown", function () { nodrag = false; }, true);   // a release outside the card must not swallow a later real click
        host.addEventListener("click", function (e) { if (moved || nodrag) { e.preventDefault(); e.stopPropagation(); moved = false; nodrag = false; } }, true);
        // On a card that is a link, turn the part instead of dragging the link. The press has become a drag, so its click is dropped too.
        host.addEventListener("dragstart", function (e) { if (start) { e.preventDefault(); nodrag = true; } });
      });

      // On a phone nothing hovers, so the part nearest the middle of the screen turns by itself.
      if (touch && !reduce) {
        var pick = function () {
          var mid = innerHeight / 2, best = null, bd = innerHeight * 0.34;
          arts.forEach(function (el) { if (!el._visible) return; var r = el.getBoundingClientRect(), d = Math.abs((r.top + r.bottom) / 2 - mid); if (d < bd) { bd = d; best = el; } });
          if (best !== centre) {
            if (centre) { (centre.closest("[data-art-host]") || centre).classList.remove("looking"); wake(centre); }
            centre = best;
            if (centre) { (centre.closest("[data-art-host]") || centre).classList.add("looking"); if (!centre._art.auto) centre._art.hold = false; wake(centre); }
          }
        }, queued = false;
        window.addEventListener("scroll", function () { if (!queued) { queued = true; setTimeout(function () { queued = false; pick(); }, 120); } }, { passive: true });
        setTimeout(pick, 400);
      }

      if (!reduce) requestAnimationFrame(function (now) { last = now; tick(now); });
      var timer = 0, repaint = function () { clearTimeout(timer); timer = setTimeout(function () { arts.forEach(function (el) { if (el._painted && el._visible) paint(el); else el._painted = el._painted && false; }); }, 150); };
      window.addEventListener("resize", repaint);
      // Moving the window to a screen with a different pixel density does not always fire a resize.
      if (window.matchMedia) (function watch() {
        var m = matchMedia("(resolution: " + (window.devicePixelRatio || 1) + "dppx)");
        if (m.addEventListener) m.addEventListener("change", function () { repaint(); watch(); }, { once: true });
      })();
      shared.onrestore = function () { arts.forEach(function (el) { if (el._visible) paint(el); }); };
    }
  }

  /* ---------- squeeze demo: hold a button to press the soft part ---------- */
  [].forEach.call(document.querySelectorAll("canvas[data-squeeze]"), function (cv) {
    var box = cv.closest(".squeeze");
    if (!box || !sharedScene()) return;
    [].forEach.call(box.querySelectorAll("[data-press]"), function (b) {
      var down = function () { if (cv.dataset.color !== b.dataset.color) { cv.dataset.color = b.dataset.color; window.PrintArt.refresh(cv, false); } window.PrintArt.press(cv, +b.dataset.press); b.classList.add("held"); };
      var up = function () { window.PrintArt.press(cv, 0); b.classList.remove("held"); };
      b.addEventListener("pointerdown", down); b.addEventListener("pointerup", up); b.addEventListener("pointerleave", up); b.addEventListener("pointercancel", up);
      b.addEventListener("keydown", function (e) { if ((e.key === " " || e.key === "Enter") && !e.repeat) down(); });
      b.addEventListener("keyup", up); b.addEventListener("blur", up);
    });
  });

  /* ---------- homepage hero: a part printing layer by layer ---------- */

  var stage = document.querySelector("[data-hero]");
  if (!stage) return;
  var canvas = stage.querySelector("canvas"), sc = new G.Scene(canvas);
  if (!sc.ok) { stage.classList.add("no-gl"); return; }
  root.classList.add("has-stage");

  var hud = {};
  [].forEach.call(stage.querySelectorAll("[data-hud]"), function (e) { hud[e.getAttribute("data-hud")] = e; });
  function set(k, t) { if (hud[k] && hud[k].textContent !== t) hud[k].textContent = t; }
  function pad(n, w) { n = String(n); while (n.length < w) n = "0" + n; return n; }

  var demo = (SITE.hero && SITE.hero.length ? SITE.hero : [{ model: "vase", name: "Twist vase", label: "PETG", colour: "#ff4a12", gloss: 0.55 }]).map(function (d) {
    return { model: d.model, name: d.name, label: d.label, look: look(d), gloss: d.gloss == null ? 0.4 : d.gloss, mix: !!d.mix, night: !!d.night, print: d.seconds || 8, hold: d.night ? 5 : 3.6 };
  });
  var items = demo, cur = 0, t0 = 0, mesh = null, visible = true, paused = false, lastHud = 0, lastLayer = -1, code = [], prev = 0, spin = 0.22, leaving = false;
  var bars = hud.mix ? [].slice.call(hud.mix.querySelectorAll("i")) : [];

  function begin(i, now) {
    cur = i % items.length;
    var it = items[cur];
    mesh = it.mesh || G.model(it.model);
    var v = mesh.view || { pitch: 0.5, dist: 3.4 };
    sc.setMesh(mesh);
    sc.view = { yaw: sc.view.yaw, pitch: Math.min(0.62, v.pitch + 0.06), dist: v.dist * 1.08, fov: 0.5, lift: 0.46, fit: true, padX: 1.12, padY: 1.36, zoom: it.zoom || 1 };
    sc.style = {
      color: it.look.color, color2: it.look.color2, color3: it.look.color3, colors: it.look.colors, finish: it.look.finish,
      glow: [1, 0.45, 0.12], gloss: it.gloss, lines: it.lines == null ? 1 : it.lines, layers: 84,
      grid: [0.19, 0.225, 0.29], plate: [0.07, 0.085, 0.112], reflect: 0.3, shadow: 0.6, soft: 7, cut: 0, cap: it.cap !== false, nozzle: null, rig: true, headLift: 0, night: 0, heat: 0.5,
    };
    t0 = now; lastLayer = -1; code = []; leaving = false;
    set("name", it.name); set("mat", it.label); set("gcode", "");
    stage.classList.remove("night"); stage.classList.toggle("mixing", it.mix);
    if (hud.mix) hud.mix.hidden = !it.mix;
    canvas.classList.remove("out", "swap"); void canvas.offsetWidth; canvas.classList.add("swap");
    // build the next model while this one prints, so the change-over does not stutter
    var nx = items[(cur + 1) % items.length];
    if (nx.model) setTimeout(function () { G.model(nx.model); }, 1200);
  }

  function gline(x, y, e) { return "G1 X" + (150 + x).toFixed(2) + " Y" + (150 + y).toFixed(2) + " E" + e.toFixed(4); }

  // The colour being laid down right now, as a cyan, magenta, yellow and black mix.
  function showMix(p) {
    var L = items[cur].look, c = p < 0.5 ? mixRgb(L.color, L.color2 || L.color, p * 2) : mixRgb(L.color2 || L.color, L.color3 || L.color2 || L.color, p * 2 - 1);
    var k = 1 - Math.max(c[0], c[1], c[2]), d = 1 - k || 1, v = [(1 - c[0] - k) / d, (1 - c[1] - k) / d, (1 - c[2] - k) / d, k];
    bars.forEach(function (b, i) { b.style.transform = "scaleY(" + Math.max(0.04, v[i]).toFixed(3) + ")"; });
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!visible || document.hidden) { if (paused) t0 += now - prev; prev = now; return; }
    if (paused) { t0 += now - prev; prev = now; if (sc.dragging) sc.draw(); return; }
    var it = items[cur], t = Math.max(0, (now - t0) / 1000), p = Math.min(1, t / it.print), dt = Math.min(0.05, (now - prev) / 1000), after = t - it.print;
    prev = now;
    if (after > it.hold) { begin(cur + 1, now); return; }
    if (after > it.hold - 0.38 && !leaving && items.length > 1) { leaving = true; canvas.classList.add("out"); }
    spin += ((p < 1 ? 0.22 : 0.5) - spin) * Math.min(1, dt * 4);
    if (!sc.dragging) sc.view.yaw += dt * spin;
    sc.style.cut = p < 1 ? p : null;
    var nz = null;
    if (it.nozzle !== false) {
      if (p < 1) { nz = G.nozzleAt(mesh, p, t); sc.style.nozzle = nz; sc.style.headLift = 0; }
      else if (after < 0.9 && sc.style.nozzle) sc.style.headLift = 60 * after * after + 0.01;     // the head lifts clear when the part is done
      else sc.style.nozzle = null;
    } else sc.style.nozzle = null;
    if (it.night) { var n = Math.max(0, Math.min(1, (after - 0.7) / 0.9)); sc.style.night = n * n * (3 - 2 * n); stage.classList.toggle("night", after > 0.7); }
    sc.draw();
    if (now - lastHud > 90) {
      lastHud = now;
      var H = mesh.size[2], total = Math.max(1, Math.round(H / 0.2)), layer = Math.min(total, Math.floor(p * total));
      set("state", p < 1 ? "Printing" : it.night && after > 0.7 ? "Lights off" : "Complete");
      stage.classList.toggle("done", p >= 1);
      set("layer", "Layer " + pad(layer, 3) + " / " + pad(total, 3));
      set("pct", Math.round(p * 100) + "%");
      if (hud.bar) hud.bar.style.transform = "scaleX(" + p.toFixed(4) + ")";
      if (it.mix && bars.length) showMix(p);
      if (hud.gcode && nz) {
        if (layer !== lastLayer) { code.push("G1 Z" + (layer * 0.2 + 0.2).toFixed(2) + " F600"); lastLayer = layer; }
        code.push(gline(nz[0], nz[1], 0.02 + ((now * 0.37) % 40) / 1000));
        while (code.length > 7) code.shift();
        hud.gcode.textContent = code.join("\n");
      } else if (hud.gcode && p >= 1 && code.length && code[code.length - 1] !== "M104 S0") {
        code.push("G28 X Y", "M104 S0"); while (code.length > 7) code.shift();
        hud.gcode.textContent = code.join("\n");
      }
    }
  }

  sc.view.yaw = -0.55;
  sc.orbit({ pitch: false, onchange: function () { if (reduce || paused) sc.draw(); } });
  sc.onrestore = function () { sc.draw(); };
  if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }, { rootMargin: "100px 0px" }).observe(stage);
  begin(0, performance.now());

  var pauseBtn = stage.querySelector("[data-hero-pause]");
  if (pauseBtn) {
    if (reduce) pauseBtn.hidden = true;
    pauseBtn.removeAttribute("aria-pressed");            // the label already says what the button will do: one signal, not two
    pauseBtn.addEventListener("click", function () {
      paused = !paused; pauseBtn.textContent = paused ? "Play" : "Pause"; stage.classList.toggle("paused", paused);
      if (paused) { canvas.classList.remove("out"); leaving = false; }   // paused in the fade between two parts: bring the picture back
    });
  }

  function still() {
    sc.style.cut = null; sc.style.nozzle = null; sc.draw();
    set("state", "Complete"); set("pct", "100%"); if (hud.bar) hud.bar.style.transform = "scaleX(1)"; stage.classList.add("done");
    var tot = Math.round(mesh.size[2] / 0.2); set("layer", "Layer " + tot + " / " + tot);
    if (items[cur].mix && bars.length) showMix(1);
  }
  if (window.ResizeObserver) new ResizeObserver(function () { if (reduce || paused) sc.draw(); }).observe(canvas);   // nothing else redraws a still picture
  if (reduce) still();
  else requestAnimationFrame(function (now) { prev = now; t0 = now - items[0].print * 180; frame(now); });   // start with a part already on the plate

  /* When someone prices their own file, print their part in the hero. */
  var mine = null;
  document.addEventListener("quote:mesh", function (e) {
    var d = e.detail;
    if (!d || !d.pos) return;
    if (d.triangles > 600000) {                      // too heavy to print here: show the quote tool's own preview instead
      root.classList.remove("has-stage");
      if (mine) { sc.forget(mine.mesh); mine = null; items = demo; begin(0, performance.now()); if (reduce || paused) still(); }
      return;
    }
    root.classList.add("has-stage");
    if (mine && mine.mesh) sc.forget(mine.mesh);
    var m = G.fromPositions(d.pos);
    m.view = { pitch: 0.5, dist: 3.3 };
    var heavy = d.triangles > 250000;
    mine = { mesh: m, name: String(d.name || "Your part").replace(/\.[a-z0-9]+$/i, "").slice(0, 26), label: "Your part", look: mine ? mine.look : look({ colour: "#ff4a12" }), gloss: mine ? mine.gloss : 0.3, lines: mine ? mine.lines : 1, print: 7, hold: 9, cap: d.closed && !heavy, nozzle: !heavy, mix: false, night: false };
    items = [mine];
    begin(0, performance.now());
    if (reduce || paused) still();
  });
  document.addEventListener("quote:style", function (e) {
    var d = e.detail;
    if (!mine || !d || items[0] !== mine) return;
    if (d.colour) { mine.look = look(d); sc.style.color = mine.look.color; sc.style.color2 = mine.look.color2; sc.style.color3 = mine.look.color3; sc.style.finish = mine.look.finish; }
    if (d.gloss != null) { mine.gloss = d.gloss; sc.style.gloss = d.gloss; }
    if (d.lines != null) { mine.lines = d.lines; sc.style.lines = d.lines; }
    if (d.label) { mine.label = d.label; set("mat", d.label); }
    if (reduce || paused) sc.draw();
  });
})();
