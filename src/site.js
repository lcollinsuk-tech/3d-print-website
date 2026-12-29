/* Navigation and the phone dock, the price-by-weight slider, gallery filters and the enquiry form. No dependencies.
   Movement comes from motion.js and motion.css. If motion.js is missing, everything here still works, standing still. */
(function () {
  "use strict";
  var W = window, D = document, root = D.documentElement;
  var M = W.Motion || { reduce: true };
  function still() { return !!M.reduce; }
  function an(word) { return (/^[aeiou]/i.test(word) ? "an " : "a ") + word; }

  /* ---------- menu ----------
     One menu, two buttons: "Menu" in the header and "Menu" in the dock at the bottom of a phone screen.
     It is a disclosure, not a dialog: the page behind is dimmed but nothing is made inert. */
  var head = D.querySelector(".site-head"), toggle = D.querySelector(".nav-toggle"), nav = D.getElementById("nav");
  var dock = D.querySelector(".dock"), dockMenu = dock ? dock.querySelector("[data-dock-menu]") : null;
  if (toggle && nav) {
    var textOnly = !toggle.children.length, closedText = toggle.textContent, closedLabel = toggle.getAttribute("aria-label"), opener = null;
    var isOpen = function () { return nav.classList.contains("open"); };
    var setMenu = function (open, by) {
      if (open === isOpen()) return;
      if (open && head) head.classList.add("menu-ready");              // motion.css animates the sheet only once this is set
      nav.classList.toggle("open", open);
      if (head) head.classList.toggle("menu-open", open);
      toggle.setAttribute("aria-expanded", String(open));
      if (textOnly) toggle.textContent = open ? "Close" : closedText;
      if (open) toggle.setAttribute("aria-label", "Close menu");
      else if (closedLabel) toggle.setAttribute("aria-label", closedLabel);
      else toggle.removeAttribute("aria-label");
      if (dockMenu) dockMenu.setAttribute("aria-expanded", String(open));
      if (open) {
        opener = by || toggle;
        if (opener !== toggle) { var first = nav.querySelector("a"); if (first) first.focus({ preventScroll: true }); }   // opened from the foot of the screen: move to the menu
      }
    };
    toggle.addEventListener("click", function () { setMenu(!isOpen(), toggle); });
    if (dockMenu) {
      dockMenu.setAttribute("aria-controls", "nav"); dockMenu.setAttribute("aria-expanded", "false");
      dockMenu.addEventListener("click", function () { setMenu(!isOpen(), dockMenu); });
    }
    D.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || !isOpen()) return;
      var back = opener || toggle;
      setMenu(false);
      back.focus(); if (D.activeElement !== back) toggle.focus();
    });
    var inMenu = function (t) { return nav.contains(t) || toggle.contains(t) || (dockMenu && dockMenu.contains(t)); };
    D.addEventListener("click", function (e) {                         // a tap outside the menu closes it
      if (isOpen() && !inMenu(e.target)) setMenu(false);
    });
    if (head) head.addEventListener("click", function (e) {            // the dimmed area is drawn by the header itself; iOS only reports a tap there to the header
      if (e.target === head && isOpen()) setMenu(false);
    });
    D.addEventListener("focusin", function (e) {                       // tabbing out of the menu closes it, so focus is never under the sheet
      if (isOpen() && !inMenu(e.target)) setMenu(false);
    });
    var wide = W.matchMedia ? W.matchMedia("(min-width: 1101px)") : null;
    if (wide) {
      var shut = function (e) { if (e.matches) setMenu(false); if (head) head.classList.remove("menu-ready"); };   // the sheet does not exist above the breakpoint
      if (wide.addEventListener) wide.addEventListener("change", shut); else if (wide.addListener) wide.addListener(shut);
    }
    W.addEventListener("pagehide", function () { setMenu(false); });   // so a page restored by the back button is not left open
  }

  /* ---------- dock: quick links at the bottom edge of phones and tablets ----------
     Shown once the hero has scrolled away. Hidden while a form field has focus and while a quote result is
     on screen. A field that brings up the keyboard hides it for as long as it has focus; a slider, tick box
     or file button only while that control is on screen, because a touch screen leaves focus on the last
     thing tapped. motion.css keeps the dock out of sight and out of the tab order until .on is set. */
  if (dock) {
    [].forEach.call(dock.querySelectorAll("a[href]"), function (a) {
      if (a.pathname !== location.pathname) return;
      a.setAttribute("aria-current", "page");
      a.addEventListener("click", function (e) {                       // already here: go to the tool instead of loading the page again, which would empty an order
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        var to = D.querySelector("[data-quote]") || D.getElementById("main") || D.body;
        e.preventDefault();
        to.scrollIntoView({ behavior: still() ? "auto" : "smooth", block: "start" });
      });
    });
    var hero = D.querySelector(".hero, .page-hero"), past = !hero, results = [], field = null, fieldSeen = false, watcher = null;
    var isField = function (t) {
      if (!t || !t.tagName) return false;
      if (t.tagName === "TEXTAREA" || t.tagName === "SELECT") return true;
      if (t.tagName === "INPUT") return !/^(?:button|submit|reset|image|hidden)$/.test(t.type);
      return !!t.isContentEditable;
    };
    var keyboard = function (t) { return t.tagName !== "SELECT" && !(t.tagName === "INPUT" && /^(?:range|checkbox|radio|file|color)$/.test(t.type)); };
    var showDock = function () { dock.classList.toggle("on", past && !results.length && !(field && (fieldSeen || keyboard(field)))); };
    var setField = function (t) {
      t = isField(t) ? t : null;
      if (t === field) return;
      if (field && watcher) watcher.unobserve(field);
      field = t; fieldSeen = !!t;
      if (t && watcher) watcher.observe(t);
      showDock();
    };
    if ("IntersectionObserver" in W) {
      watcher = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.target === hero) { past = !e.isIntersecting; return; }
          if (e.target === field) { fieldSeen = e.isIntersecting; return; }
          var k = results.indexOf(e.target);
          if (e.isIntersecting && k < 0) results.push(e.target); else if (!e.isIntersecting && k >= 0) results.splice(k, 1);
        });
        showDock();
      });
      if (hero) watcher.observe(hero);
      [].forEach.call(D.querySelectorAll(".q-result, .q-cart"), function (r) { watcher.observe(r); });   // a hidden result or order never counts as on screen
    } else past = true;
    D.addEventListener("focusin", function (e) { setField(e.target); });
    D.addEventListener("focusout", function () { setTimeout(function () { setField(D.activeElement); }, 0); });
    showDock();
  }

  /* ---------- price by weight ----------
     The page arrives as a static chart. From here the bars move by transform, the slider gets example
     marks you can tap, and a tap glides the slider to that weight. */
  [].forEach.call(D.querySelectorAll("[data-weigh]"), function (w) {
    var input = w.querySelector("input[type=range]"), out = w.querySelector("output"), like = w.querySelector(".weigh-like"), rows = [].slice.call(w.querySelectorAll(".weigh-row"));
    if (!input || !out || !rows.length) return;
    var min = +w.getAttribute("data-min") || 0, cur = w.getAttribute("data-cur") || "", ex = [];
    try { ex = JSON.parse(w.getAttribute("data-examples") || "[]"); } catch (e) {}
    var lo = +input.min || 0, hi = +input.max || 100, step = +input.step || 1;
    var scale = hi * Math.max.apply(null, rows.map(function (r) { return +r.getAttribute("data-rate"); }));
    var raf = 0, used = false, marks = [];
    function put(el, text) { if (el && el._t !== text) { el._t = text; el.textContent = text; } }

    // Each bar becomes a full-width strip slid into place; a small tag marks rows held at the minimum price.
    var cells = rows.map(function (r, i) {
      var fill = r.querySelector(".fill"), track = r.querySelector(".track"), tag = D.createElement("small"), a = D.createElement("span"), b = D.createElement("span");
      tag.className = "min-tag"; tag.style.left = "calc(" + (min / scale * 100).toFixed(2) + "% + 7px)";
      a.setAttribute("aria-hidden", "true"); a.textContent = "min"; b.className = "sr-only"; b.textContent = "Minimum part price";
      tag.appendChild(a); tag.appendChild(b);
      if (track) track.appendChild(tag);
      if (fill) fill.style.setProperty("--m-r", i);
      return { row: r, rate: +r.getAttribute("data-rate"), fill: fill, num: r.querySelector(".num") };
    });

    // The big figure has a copy that is seen and a copy that is announced, so a glide is not read out frame by frame.
    var seenText = D.createElement("span"), saidText = D.createElement("span"), first = out.textContent;
    seenText.setAttribute("aria-hidden", "true"); saidText.className = "sr-only";
    seenText.textContent = saidText.textContent = first; seenText._t = saidText._t = first;
    out.textContent = ""; out.appendChild(seenText); out.appendChild(saidText);

    if (ex.length) {
      var box = D.createElement("div"), ticks = D.createElement("span");
      box.className = "weigh-marks"; box.setAttribute("role", "group"); box.setAttribute("aria-label", "Example parts");
      ticks.className = "weigh-ticks"; ticks.setAttribute("aria-hidden", "true");
      ex.forEach(function (e) {
        var g = Math.max(lo, Math.min(hi, Math.round(e.grams / step) * step)), btn = D.createElement("button"), small = D.createElement("small"), tick = D.createElement("i");
        btn.type = "button"; btn.className = "weigh-mark";
        btn.appendChild(D.createTextNode(e.name + " ")); small.textContent = e.grams + " g"; btn.appendChild(small);
        btn.addEventListener("click", function () { glide(g); });
        tick.style.setProperty("--m-x", ((g - lo) / (hi - lo)).toFixed(4));
        box.appendChild(btn); ticks.appendChild(tick);
        marks.push({ g: g, grams: e.grams, name: e.name, btn: btn, tick: tick });
      });
      input.parentNode.insertBefore(ticks, input.nextSibling);
      input.parentNode.insertBefore(box, ticks.nextSibling);
    }

    // g may be fractional while gliding (the control itself has already snapped to its step); "moving" frames are seen but not announced.
    function draw(g, moving) {
      var shown = +input.value, near = null, best = Infinity;
      input.style.setProperty("--m-f", ((shown - lo) / (hi - lo)).toFixed(4));
      put(seenText, shown + " g");
      if (!moving) put(saidText, shown + " g");
      cells.forEach(function (c) {
        var price = Math.max(min, shown * c.rate);
        if (c.fill) c.fill.style.setProperty("--m-p", Math.max(0.012, Math.min(1, Math.max(min, g * c.rate) / scale)).toFixed(4));
        put(c.num, cur + price.toFixed(2));
        c.row.classList.toggle("at-min", shown * c.rate <= min);
      });
      marks.forEach(function (m) { var d = Math.abs(m.grams - shown); if (d < best) { best = d; near = m; } });
      marks.forEach(function (m) { var on = shown >= m.g; m.btn.classList.toggle("on", on); m.tick.classList.toggle("on", on); m.btn.classList.toggle("near", m === near); });
      if (like && near && !moving) {
        var line = "About the weight of " + an(near.name.toLowerCase()) + " (" + near.grams + " g)";
        if (like.textContent !== line) {
          like.textContent = line;
          if (!still() && like.animate) like.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" });
        }
      }
    }

    function halt() { if (raf) { W.cancelAnimationFrame(raf); raf = 0; } w.classList.remove("is-gliding"); }
    function touched() { if (!used) { used = true; w.classList.add("is-used"); } }
    function glide(to) {
      var from = +input.value, t0 = 0;
      halt(); touched();
      if (still() || !W.requestAnimationFrame || from === to) { input.value = to; draw(to); return; }
      w.classList.add("is-gliding");
      raf = W.requestAnimationFrame(function tick(now) {
        if (!t0) t0 = now;
        var k = Math.min(1, (now - t0) / 300), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2, v = from + (to - from) * e;
        if (k >= 1 || still()) { halt(); input.value = to; draw(to); return; }
        input.value = v;                                               // the control snaps this to its own step
        draw(v, true);
        raf = W.requestAnimationFrame(tick);
      });
    }

    input.addEventListener("input", function () { halt(); touched(); draw(+input.value); });
    input.addEventListener("pointerdown", function () { var gliding = raf; halt(); touched(); if (gliding) draw(+input.value); });
    draw(+input.value);
    W.addEventListener("pageshow", function () { if (!raf) draw(+input.value); });
    w.classList.add("is-live", "is-gliding");                           // is-gliding: no transition while the chart changes from widths to transforms
    cells.forEach(function (c) { if (c.fill) c.fill.style.width = ""; });   // the inline width was the static chart
    void w.offsetWidth;                                                 // one style flush, once, at start-up
    w.classList.remove("is-gliding");
  });

  /* ---------- gallery filters ----------
     Cards that stay glide to their new places, the rest fade, where the browser can do that. The result is announced. */
  var filters = [].slice.call(D.querySelectorAll("[data-filter]")), grid = D.getElementById("work-grid");
  if (filters.length && grid) {
    var cards = [].slice.call(grid.querySelectorAll("[data-cat]")), said = D.createElement("p"), turn = 0;
    said.className = "sr-only"; said.setAttribute("role", "status");
    grid.parentNode.insertBefore(said, grid);
    filters.forEach(function (b) {
      b.addEventListener("click", function () {
        var f = b.getAttribute("data-filter");
        var apply = function () {
          var shown = 0;
          filters.forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
          cards.forEach(function (card) { var hide = f !== "*" && card.getAttribute("data-cat") !== f; card.hidden = hide; if (!hide) shown++; });
          said.textContent = "Showing " + shown + " of " + cards.length;
          W.dispatchEvent(new Event("resize"));                        // art.js repaints the canvases that were hidden
        };
        if (M.flush) M.flush(grid);                                    // nothing in the grid is left waiting to arrive
        if (still() || !D.startViewTransition) { apply(); return; }
        var mine = ++turn, vt = null;
        var tidy = function () {
          if (mine !== turn) return;                                   // a newer filter change owns the names now
          cards.forEach(function (card) { card.style.viewTransitionName = ""; });
          root.classList.remove("vt-filter");
        };
        cards.forEach(function (card, i) { card.style.viewTransitionName = "work-" + i; });
        root.classList.add("vt-filter");
        try { vt = D.startViewTransition(apply); } catch (err) { apply(); }
        if (vt && vt.finished) vt.finished.then(tidy, tidy); else tidy();
      });
    });
  }

  /* ---------- enquiry form ---------- */
  function shake(el) {                                                 // motion.css: a short two-beat shake on the field at fault
    if (still() || !el || el.classList.contains("shake")) return;
    var done = function () { el.classList.remove("shake"); el.removeEventListener("animationend", done); };
    el.classList.add("shake");
    el.addEventListener("animationend", done);
    setTimeout(done, 500);
  }
  var form = D.getElementById("enquiry");
  if (form) {
    var want = new URLSearchParams(location.search).get("type");
    var pre = want && D.getElementById("t-" + want); if (pre) pre.checked = true;
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var st = form.querySelector(".q-status"), S = W.SITE || { forms: { mode: "mailto" }, brand: {} };
      var name = form.elements.name, email = form.elements.email, desc = form.elements.description;
      var bad = !desc.value.trim() ? desc : !name.value.trim() ? name : !/^\S+@\S+\.\S+$/.test(email.value) ? email : null;
      if (bad) { st.className = "q-status wide error"; st.textContent = "Please describe the project and add your name and a valid email address."; bad.focus(); shake(bad); return; }
      var type = form.querySelector("input[name=type]:checked").value;
      var body = ["Enquiry: " + type, "From: " + name.value + " <" + email.value + ">", "Budget: " + form.elements.budget.value, "Deadline: " + form.elements.deadline.value, "", desc.value].join("\n");
      if (S.forms.mode === "post" && S.forms.endpoint) {
        var fd = new FormData(form); st.className = "q-status wide"; st.textContent = "Sending…";
        fetch(S.forms.endpoint, { method: "POST", body: fd }).then(function (r) { if (!r.ok) throw new Error(); st.textContent = "Enquiry sent. We will reply by email."; form.reset(); })
          .catch(function () { st.className = "q-status wide error"; st.textContent = "The enquiry could not be sent. Please email " + S.brand.email + " instead."; });
      } else {
        var files = form.elements.files.files.length, attach = files ? "\n\n(Please attach your " + files + " file" + (files > 1 ? "s" : "") + " to this email.)" : "";
        var to = "mailto:" + S.brand.email + "?subject=" + encodeURIComponent("Enquiry: " + type) + "&body=", link = to + encodeURIComponent(body + attach);
        var long = link.length > 1900, copy = form.querySelector(".q-copy");
        if (long) link = to + encodeURIComponent(body.split("\n").slice(0, 4).join("\n") + "\n\n(Paste your description here.)" + attach);   // some email apps drop a longer link
        if (long && !copy) {
          copy = D.createElement("textarea"); copy.className = "q-copy wide"; copy.readOnly = true; copy.rows = 6; copy.setAttribute("aria-label", "Your description, to copy into the email");
          copy.addEventListener("focus", function () { copy.select(); });
          st.parentNode.insertBefore(copy, st.nextSibling);
        }
        if (copy) { copy.hidden = !long; copy.value = desc.value; }
        location.href = link;
        st.className = "q-status wide"; st.textContent = "Your email app should open with the enquiry filled in." + (long ? " Your description is too long to pass across, so copy it from the box below into the email." : "") + (files ? " Attach your files and press send." : " Press send to finish.") + " If nothing opens, email " + S.brand.email + ".";
      }
    });
  }
})();
