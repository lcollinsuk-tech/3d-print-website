/* Motion: sections that assemble as you scroll to them, diagrams that draw themselves, rolling digits,
   the header progress bar and the housekeeping for page-to-page transitions. No dependencies.
   The styles are in motion.css. Other scripts use:
     Motion.reduce            true while motion is switched off (system setting, or html[data-motion="off"])
     Motion.roll(el, text)    roll the digits of el to a new value; a third argument gives the value to roll from
     Motion.watch(root)       register entry targets inside markup added after the page loaded
     Motion.flush(root)       show at once anything still waiting to arrive inside root */
(function () {
  "use strict";
  var W = window, D = document, root = D.documentElement;
  var mq = W.matchMedia ? W.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function off() { return !!(mq && mq.matches) || root.getAttribute("data-motion") === "off"; }

  var Motion = W.Motion = { reduce: off(), roll: roll, watch: watch, flush: flush };

  /* ---------- scroll entry ----------
     A target is hidden only if it is below the fold when watch() runs, so nothing visible ever blinks out.
     One observer shows each target once, staggered within the group that arrives together, then the
     classes are taken off again so hover and press transitions are left exactly as styles.css wrote them. */

  var TARGETS = [
    ".section-head", ".faq-grid > :first-child", ".ways > *", ".steps > li", ".mats > *", ".gallery > *", ".features", ".figs > *",
    ".tier", ".weigh", ".table-wrap", ".card", ".callout", "details", ".stat", ".cta .wrap > *", ".foot-word", "main h2",
    "[data-rise='children'] > *", "[data-rise]:not([data-rise='children']):not([data-rise='off'])"
  ].join(", ");
  var NEVER = ".lab, .quote-box, [data-quote], .swatches, .fam, .scale, .hero, .page-hero, .site-head, .dock, [data-rise='off']";   // never hidden, nor anything in them
  var HOLDS = ".lab, .quote-box, [data-quote], .swatches, .fam, .scale";                                                            // nor anything that contains one
  var io = null, waiting = [];

  function watch(scope) {
    scope = scope && scope.nodeType ? scope : D;
    if (Motion.reduce || !("IntersectionObserver" in W) || !root.closest) return;
    var found = [].slice.call(scope.querySelectorAll(TARGETS)), keep = [], plans = [], fold = W.innerHeight, i, el;
    if (scope.nodeType === 1 && scope.matches(TARGETS)) found.unshift(scope);
    for (i = 0; i < found.length; i++) {                            // this loop only reads
      el = found[i];
      if (el._rise || el.closest(NEVER) || el.querySelector(HOLDS)) continue;
      if (el.parentElement && el.parentElement.closest(TARGETS)) continue;   // inside another target: it arrives with that
      if (el.getBoundingClientRect().top < fold) continue;                    // on screen already: leave it alone
      keep.push(el); plans.push(plan(el));
    }
    if (!keep.length) return;
    // The observed area runs from far above the page to 8% short of the bottom edge, so a target that is
    // jumped past (End key, a link to further down) still reports in and is not left hidden.
    if (!io) io = new IntersectionObserver(seen, { rootMargin: "100000px 0px -8% 0px" });
    for (i = 0; i < keep.length; i++) {                             // this loop only writes
      dress(keep[i], plans[i]);
      waiting.push(keep[i]);
      io.observe(keep[i]);
    }
  }

  // What will be drawn inside a target, measured before anything is changed.
  function plan(el) {
    var p = { flat: el.tagName === "H2" || !!el.querySelector("h2"), ms: 1800, draw: [] }, i, j, kids, n, t, holes;
    var figs = el.querySelectorAll(".fig svg"), sketches = el.querySelectorAll("svg.sketch"), icons = el.querySelectorAll(".ico svg");
    for (i = 0; i < figs.length; i++) {                             // part outline, its fill, the dimension line, then the figures
      kids = figs[i].children; t = 0;
      for (j = 0; j < kids.length; j++) {
        n = kids[j];
        if (has(n, "s-part")) { stroke(p, n, "line fill", t, 800); t += 150; }
        else if (has(n, "s-dim")) stroke(p, n, "line", 600, 350);
        else p.draw.push({ node: n, kind: "fade", d: 800 });
      }
      p.ms = 2500;
    }
    for (i = 0; i < sketches.length; i++) {                         // pen-stroke order: outline, holes, dimensions, lettering
      kids = sketches[i].children; holes = 0;
      for (j = 0; j < kids.length; j++) {
        n = kids[j];
        if (has(n, "pen")) { if (n.tagName.toLowerCase() === "circle") stroke(p, n, "line", 700 + 150 * holes++, 300); else stroke(p, n, "line", 0, 900); }
        else if (has(n, "dim")) stroke(p, n, "line", 1000, 450);
        else p.draw.push({ node: n, kind: "fade", d: 1200 });
      }
      p.ms = 3000;
    }
    for (i = 0; i < icons.length; i++) {
      kids = icons[i].children;
      for (j = 0; j < kids.length; j++) stroke(p, kids[j], "line", 120 + Math.min(i, 5) * 70 + j * 90, 600);
    }
    if (has(el, "weigh")) p.ms = 2200;
    return p;
  }
  function has(n, c) { return !!n.classList && n.classList.contains(c); }
  function stroke(p, node, kind, d, dur) {
    var len = 0;
    try { len = node.getTotalLength ? node.getTotalLength() : 0; } catch (e) {}
    if (len > 0) p.draw.push({ node: node, kind: kind, d: d, dur: dur, len: len });   // a shape that cannot be measured is left drawn
  }

  function dress(el, p) {
    var i, s;
    for (i = 0; i < p.draw.length; i++) {
      s = p.draw[i];
      s.node.setAttribute("data-draw", s.kind);
      s.node.style.setProperty("--m-d", s.d + "ms");
      if (s.len) { s.node.style.setProperty("--m-len", s.len.toFixed(1) + "px"); s.node.style.setProperty("--m-dur", s.dur + "ms"); }
    }
    el._rise = 1; el._plan = p;
    if (p.flat) el.classList.add("rise-flat");
    el.classList.add("rise");
  }

  function seen(entries) {
    var n = 0, i, e;
    for (i = 0; i < entries.length; i++) {
      e = entries[i];
      if (!e.isIntersecting) continue;
      if (e.boundingClientRect.bottom < 0) settle(e.target);        // already scrolled past: no ceremony
      else reveal(e.target, Math.min(n++, 5));
    }
  }

  function reveal(el, i) {
    if (el._rise !== 1) return;
    if (Motion.reduce) { settle(el); return; }
    el._rise = 2;
    leave(el);
    el.style.setProperty("--m-i", i);
    el.classList.add("in");
    var figure = has(el, "stat") ? el.querySelector("strong") : null;
    if (figure) count(figure, i);
    try { el.dispatchEvent(new CustomEvent("motion:in", { bubbles: true, detail: { index: i } })); } catch (x) {}
    el._riseTimer = setTimeout(function () { settle(el); }, el._plan.ms + i * 120);
  }

  // Back to exactly the markup and styles the page was built with.
  function settle(el) {
    if (!el._rise || el._rise === 3) return;
    var p = el._plan, i, n;
    clearTimeout(el._riseTimer);
    leave(el);
    el._rise = 3; el._plan = null;
    el.classList.remove("rise", "in", "rise-flat");
    el.style.removeProperty("--m-i");
    for (i = 0; p && i < p.draw.length; i++) {
      n = p.draw[i].node;
      n.removeAttribute("data-draw");
      n.style.removeProperty("--m-d"); n.style.removeProperty("--m-len"); n.style.removeProperty("--m-dur");
    }
  }
  function leave(el) {
    var k = waiting.indexOf(el);
    if (k >= 0) { waiting.splice(k, 1); if (io) io.unobserve(el); }
  }

  function flush(scope) {
    var list = waiting.slice(), i;
    for (i = 0; i < list.length; i++) if (!scope || !scope.nodeType || scope === D || scope.contains(list[i])) settle(list[i]);
  }

  // The home stats are real figures from the config, so a single number may count up once as it arrives.
  // A range such as "1–2" is left alone. Assistive technology has the final text from the first frame.
  function count(el, i) {
    var text = el.textContent.replace(/\s+/g, " ").trim();
    if (!/^\D*\d+(?:[.,]\d+)?\D*$/.test(text)) return;
    roll(el, text, text.replace(/\d/g, "0"), { delay: 120 + i * 60, duration: 800, spin: true });
  }

  /* ---------- rolling digits ----------
     Each digit that changes rolls to its new value, right-most first. The moving copy is aria-hidden;
     the true value is written straight away into a visually hidden span beside it, so a screen reader
     hears one clean value and never a stream of digits. With motion off the text is simply replaced. */

  var EASE = "cubic-bezier(0.22, 1, 0.36, 1)", rolling = [];

  function roll(el, text, from, opt) {
    if (!el || el.nodeType !== 1) return;
    text = String(text == null ? "" : text); opt = opt || {};
    var st = el._roll || (el._roll = { text: null });
    var old = from != null ? String(from) : st.text != null ? st.text : looseText(el);
    if (from == null && old === text) { st.text = text; return; }
    st.text = text;
    if (Motion.reduce || !el.animate || !old || !/\d/.test(text)) { strip(el); el.appendChild(D.createTextNode(text)); return; }

    var vis = span("roll"), sr = span("sr-only", text), jobs = [];
    var total = text.replace(/\D/g, "").length, was = old.replace(/\D/g, ""), done = 0;
    var dur = opt.duration || 420, base = opt.delay || 0, turn = opt.spin ? 10 : 0, rows = 10 + turn, i, k, ch;
    vis.setAttribute("aria-hidden", "true"); vis.setAttribute("data-roll", ""); sr.setAttribute("data-roll", "");
    for (i = 0; i < text.length; i++) {
      ch = text.charAt(i);
      if (ch < "0" || ch > "9") { vis.appendChild(D.createTextNode(ch)); continue; }   // currency sign, point and units stand still
      var right = total - 1 - done++, at = was.length - 1 - right, prev = at >= 0 ? +was.charAt(at) : -1;
      var cell = span("roll-d"), col = span("roll-c"), a = prev < 0 ? 0 : prev, b = +ch + turn, digit;
      cell.appendChild(span("roll-s", ch));                         // the digit itself, unseen, gives the cell its exact size
      col.style.height = rows * 100 + "%";
      for (k = 0; k < rows; k++) { digit = span("", String(k % 10)); digit.style.height = 100 / rows + "%"; col.appendChild(digit); }
      col.style.transform = shift(b, rows);
      cell.appendChild(col); vis.appendChild(cell);
      if (a !== b) jobs.push([col, [{ transform: shift(a, rows) }, { transform: shift(b, rows) }], { duration: dur, delay: base + right * 30, easing: EASE, fill: "backwards" }]);
      if (prev < 0) jobs.push([cell, [{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: base + right * 30, fill: "backwards" }]);   // a new leading digit fades in
    }
    strip(el); el.appendChild(sr); el.appendChild(vis);
    for (i = 0; i < jobs.length; i++) run(jobs[i]);
  }
  function shift(n, rows) { return "translateY(" + (-n / rows * 100).toFixed(3) + "%)"; }
  function run(job) {
    var a;
    try { a = job[0].animate(job[1], job[2]); } catch (e) { return; }
    rolling.push(a);
    a.onfinish = a.oncancel = function () { var k = rolling.indexOf(a); if (k >= 0) rolling.splice(k, 1); };
  }
  function span(cls, text) { var s = D.createElement("span"); if (cls) s.className = cls; if (text != null) s.textContent = text; return s; }
  // Text sitting directly in el. Other children, such as a hidden "Price " label, are not ours and are kept.
  function looseText(el) { var s = "", n; for (n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3) s += n.nodeValue; return s.replace(/\s+/g, " ").trim(); }
  function strip(el) {
    var n = el.firstChild, next;
    while (n) { next = n.nextSibling; if (n.nodeType === 3 || (n.nodeType === 1 && n.hasAttribute("data-roll"))) el.removeChild(n); n = next; }
  }

  /* ---------- motion switched on or off while the page is open ---------- */

  function sync() {
    var now = off();
    if (now === Motion.reduce) return;
    Motion.reduce = now;
    if (!now) return;
    flush();
    rolling.slice().forEach(function (a) { try { a.cancel(); } catch (e) {} });   // digits jump to their value
    if (paintBar) paintBar();
  }
  if (mq) { if (mq.addEventListener) mq.addEventListener("change", sync); else if (mq.addListener) mq.addListener(sync); }
  if (W.MutationObserver) new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ["data-motion"] });
  W.addEventListener("beforeprint", function () { flush(); });
  // Keyboard focus must never land on something that has not arrived yet.
  D.addEventListener("focusin", function (e) {
    var t = e.target && e.target.closest ? e.target.closest(".rise") : null;
    if (t && t._rise === 1) settle(t);
  });

  /* ---------- header progress bar ----------
     Where the browser has scroll-driven animations, motion.css runs the bar with no script at all.
     Elsewhere: one passive scroll listener, one frame callback, one transform. The page height is
     measured when it can change, never while scrolling. */

  var bar = D.querySelector(".site-head .progress i"), paintBar = null;
  if (bar && W.requestAnimationFrame && !(W.CSS && CSS.supports && CSS.supports("animation-timeline: scroll()"))) {
    var span0 = 1, queued = false;
    paintBar = function () {
      queued = false;
      bar.style.transform = "scaleX(" + (Motion.reduce ? 0 : Math.max(0, Math.min(1, (W.pageYOffset || 0) / span0))).toFixed(4) + ")";
    };
    var measure = function () { span0 = Math.max(1, root.scrollHeight - W.innerHeight); paintBar(); };
    W.addEventListener("scroll", function () { if (!queued) { queued = true; W.requestAnimationFrame(paintBar); } }, { passive: true });
    W.addEventListener("resize", measure);
    W.addEventListener("load", measure);
    if (W.ResizeObserver && D.body) new ResizeObserver(measure).observe(D.body);
    measure();
  }

  /* ---------- small jobs ---------- */

  // The materials ticker stops while it is off screen.
  var ticker = D.querySelector(".marquee");
  if (ticker && "IntersectionObserver" in W) new IntersectionObserver(function (es) { ticker.classList.toggle("is-paused", !es[es.length - 1].isIntersecting); }).observe(ticker);

  // iOS only shows :active styles when a touch listener exists somewhere on the page.
  D.addEventListener("touchstart", function () {}, { passive: true });

  /* Page-to-page transitions are declared in motion.css. Three things need a script:
     the underline in the navigation is a real element so that it can slide to the next page's item;
     going back or forward is left to the browser's own gesture, with no second animation after it;
     and a hero picture that has scrolled out of view is not flown in from off screen. */
  if (W.CSSViewTransitionRule) {
    var current = D.querySelector(".nav a[aria-current='page']");
    if (current && !current.querySelector(".ink")) {
      var ink = D.createElement("i");
      ink.className = "ink"; ink.setAttribute("aria-hidden", "true");
      current.appendChild(ink);
    }
    // A transition the browser abandons (pages opened as files, a slow next page) rejects its promises; that is not a fault.
    var quiet = function (vt) { try { vt.ready.catch(function () {}); vt.finished.catch(function () {}); } catch (err) {} };
    W.addEventListener("pageswap", function (e) {
      var vt = e.viewTransition, art, r;
      if (!vt) return;
      quiet(vt);
      if (Motion.reduce || (e.activation && e.activation.navigationType === "traverse")) { vt.skipTransition(); return; }
      art = D.querySelector(".page-hero .art-box");
      if (art) { r = art.getBoundingClientRect(); if (r.bottom <= 0 || r.top >= W.innerHeight) art.style.viewTransitionName = "none"; }
    });
    W.addEventListener("pagereveal", function (e) { if (!e.viewTransition) return; quiet(e.viewTransition); if (Motion.reduce) e.viewTransition.skipTransition(); });
    W.addEventListener("pageshow", function (e) {                   // back from the page cache: undo what pageswap set
      var art = e.persisted ? D.querySelector(".page-hero .art-box") : null;
      if (art) art.style.viewTransitionName = "";
    });
  }

  // Start once every deferred script has run (they all run before DOMContentLoaded), so the quote tool
  // and colour lab are in place and the page has its real height when the fold is measured.
  var started = false;
  function start() { if (!started) { started = true; watch(D); } }
  if (D.readyState === "complete") start();
  else { D.addEventListener("DOMContentLoaded", start); W.addEventListener("load", start); }
})();
