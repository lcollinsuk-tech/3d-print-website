/* Colour maths for the colour lab. No dependencies and no DOM use.
   sRGB, OKLab and OKLCH conversion, colour difference, nearest-stock lookup and a blend
   model for the mixing printers (cyan, magenta, yellow, black and white filament).
   Loads in the browser as window.Colour and in Node, for the tests, through module.exports. */
(function () {
  "use strict";

  var RAD = Math.PI / 180;
  var TINY = 1e-9;
  var cbrt = Math.cbrt || function (x) { return x < 0 ? -Math.pow(-x, 1 / 3) : Math.pow(x, 1 / 3); };

  function clamp01(v) { return v > 0 ? (v < 1 ? v : 1) : 0; } /* anything that is not a number becomes 0 */

  /* ---------- sRGB: hex strings and the transfer curve ---------- */

  function parse(str) {
    if (typeof str !== "string") return null;
    var m = /^\s*(?:#([0-9a-f]{3})|#?([0-9a-f]{6}))\s*$/i.exec(str);
    if (!m) return null;
    var h = m[2] || m[1].charAt(0) + m[1].charAt(0) + m[1].charAt(1) + m[1].charAt(1) + m[1].charAt(2) + m[1].charAt(2);
    var n = parseInt(h, 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  }

  /* A colour given either way round: a hex string or [r,g,b]. */
  function rgbOf(c) {
    if (typeof c === "string") return parse(c);
    return c && typeof c === "object" && c.length >= 3 ? c : null;
  }

  function hex(rgb) {
    var c = rgbOf(rgb);
    if (!c) return null;
    var n = Math.round(clamp01(c[0]) * 255) << 16 | Math.round(clamp01(c[1]) * 255) << 8 | Math.round(clamp01(c[2]) * 255);
    return "#" + (n + 16777216).toString(16).slice(1);
  }

  /* Both curves are mirrored through zero so that colours outside the gamut survive a round trip. */
  function toLinear(v) {
    var a = v < 0 ? -v : v;
    var l = a <= 0.04045 ? a / 12.92 : Math.pow((a + 0.055) / 1.055, 2.4);
    return v < 0 ? -l : l;
  }

  function toGamma(v) {
    var a = v < 0 ? -v : v;
    var g = a <= 0.0031308 ? a * 12.92 : 1.055 * Math.pow(a, 1 / 2.4) - 0.055;
    return v < 0 ? -g : g;
  }

  /* ---------- OKLab (Bjorn Ottosson) ---------- */

  /* M1 takes linear sRGB to cone responses; M2 takes their cube roots to L, a, b. */
  var M1 = [
    0.4122214708, 0.5363325363, 0.0514459929,
    0.2119034982, 0.6806995451, 0.1073969566,
    0.0883024619, 0.2817188376, 0.6299787005
  ];
  var M2 = [
    0.2104542553, 0.7936177850, -0.0040720468,
    1.9779984951, -2.4285922050, 0.4505937099,
    0.0259040371, 0.7827717662, -0.8086757660
  ];

  /* The published figures are rounded to ten places, which leaves white a few parts in a hundred
     million away from L 1, a 0, b 0. Balancing the rows makes every grey exactly neutral; no
     result moves by more than about 0.00000004. */
  (function () {
    var r, s;
    for (r = 0; r < 9; r += 3) { s = M1[r] + M1[r + 1] + M1[r + 2]; M1[r] /= s; M1[r + 1] /= s; M1[r + 2] /= s; }
    s = M2[0] + M2[1] + M2[2]; M2[0] /= s; M2[1] /= s; M2[2] /= s;
    for (r = 3; r < 9; r += 3) { s = (M2[r] + M2[r + 1] + M2[r + 2]) / 3; M2[r] -= s; M2[r + 1] -= s; M2[r + 2] -= s; }
  })();

  /* The way back uses true inverses of the two matrices, so round trips are exact to rounding. */
  function invert(m) {
    var A = m[4] * m[8] - m[5] * m[7], B = m[5] * m[6] - m[3] * m[8], C = m[3] * m[7] - m[4] * m[6];
    var det = m[0] * A + m[1] * B + m[2] * C;
    return [
      A / det, (m[2] * m[7] - m[1] * m[8]) / det, (m[1] * m[5] - m[2] * m[4]) / det,
      B / det, (m[0] * m[8] - m[2] * m[6]) / det, (m[2] * m[3] - m[0] * m[5]) / det,
      C / det, (m[1] * m[6] - m[0] * m[7]) / det, (m[0] * m[4] - m[1] * m[3]) / det
    ];
  }
  var M1I = invert(M1), M2I = invert(M2);

  /* Linear sRGB to OKLab, written into out at offset o (a plain array or a typed array). */
  function linearToLab(r, g, b, out, o) {
    var l = cbrt(M1[0] * r + M1[1] * g + M1[2] * b);
    var m = cbrt(M1[3] * r + M1[4] * g + M1[5] * b);
    var s = cbrt(M1[6] * r + M1[7] * g + M1[8] * b);
    out[o] = M2[0] * l + M2[1] * m + M2[2] * s;
    out[o + 1] = M2[3] * l + M2[4] * m + M2[5] * s;
    out[o + 2] = M2[6] * l + M2[7] * m + M2[8] * s;
    return out;
  }

  /* OKLab to linear sRGB, written into out[0..2]. */
  function labToLinear(L, a, b, out) {
    var l = M2I[0] * L + M2I[1] * a + M2I[2] * b;
    var m = M2I[3] * L + M2I[4] * a + M2I[5] * b;
    var s = M2I[6] * L + M2I[7] * a + M2I[8] * b;
    l = l * l * l; m = m * m * m; s = s * s * s;
    out[0] = M1I[0] * l + M1I[1] * m + M1I[2] * s;
    out[1] = M1I[3] * l + M1I[4] * m + M1I[5] * s;
    out[2] = M1I[6] * l + M1I[7] * m + M1I[8] * s;
    return out;
  }

  function toOklab(rgb) {
    var c = rgbOf(rgb);
    if (!c) return null;
    var r = +c[0], g = +c[1], b = +c[2];
    if (!(r - r === 0 && g - g === 0 && b - b === 0)) return null; /* a channel that is not a number has no colour */
    return linearToLab(toLinear(r), toLinear(g), toLinear(b), [0, 0, 0], 0);
  }

  function fromOklab(lab) {
    if (!lab || typeof lab !== "object" || !(lab.length >= 3)) return null;
    var o = labToLinear(+lab[0], +lab[1], +lab[2], [0, 0, 0]);
    o[0] = toGamma(o[0]); o[1] = toGamma(o[1]); o[2] = toGamma(o[2]);
    return o;
  }

  /* ---------- OKLCH and the sRGB gamut ---------- */

  function toOklch(rgb) {
    var lab = toOklab(rgb);
    if (!lab) return null;
    var C = Math.sqrt(lab[1] * lab[1] + lab[2] * lab[2]), h = 0;
    if (C < 1e-7) C = 0; /* a grey has no hue; report 0 instead of rounding noise */
    else {
      h = Math.atan2(lab[2], lab[1]) / RAD;
      if (h < 0) h += 360;
      if (h >= 360) h = 0;
    }
    return [lab[0], C, h];
  }

  var probe = [0, 0, 0];

  function fits(L, a, b) {
    labToLinear(L, a, b, probe);
    var lo = -TINY * L * L * L; /* near black the channels are as small as the tolerance, so it shrinks with them */
    return probe[0] >= lo && probe[0] <= 1 + TINY &&
           probe[1] >= lo && probe[1] <= 1 + TINY &&
           probe[2] >= lo && probe[2] <= 1 + TINY;
  }

  /* Adds to out every x in (0, hi] where the cubic a0 + a1 x + a2 x^2 + a3 x^3 crosses 0 or 1.
     The cubic is split at its turning points and each rising or falling stretch is bisected. */
  function crossings(a0, a1, a2, a3, hi, out) {
    var xs = [0, hi], d = a2 * a2 - 3 * a3 * a1, q, x, i, j, t, v0, v1, lo, up, mid, rising;
    if (d > 0) {
      q = -(a2 + (a2 < 0 ? -1 : 1) * Math.sqrt(d));
      x = q / (3 * a3); if (x > 0 && x < hi) xs.push(x);
      x = a1 / q; if (x > 0 && x < hi) xs.push(x);
      xs.sort(function (p, r) { return p - r; });
    }
    for (i = 0; i + 1 < xs.length; i++) {
      v0 = a0 + xs[i] * (a1 + xs[i] * (a2 + xs[i] * a3));
      v1 = a0 + xs[i + 1] * (a1 + xs[i + 1] * (a2 + xs[i + 1] * a3));
      for (t = 0; t <= 1; t++) {
        if ((v0 > t) === (v1 > t)) continue;
        lo = xs[i]; up = xs[i + 1]; rising = v1 > t;
        for (j = 0; j < 44; j++) {
          mid = (lo + up) / 2;
          if ((a0 + mid * (a1 + mid * (a2 + mid * a3)) > t) === rising) up = mid; else lo = mid;
        }
        out.push((lo + up) / 2);
      }
    }
  }

  /* Largest chroma up to hi that is inside sRGB at this lightness and hue direction; expects
     0 < L < 1. Along such a line each linear channel is a cubic in chroma, so the edge of the
     gamut is always a point where one channel crosses 0 or 1. Bisecting each channel, instead of
     the colour as a whole, matters around pure blue: the gamut folds over there, the line to
     #0000ff leaves it and comes back, and a single bisection stops well short of the blue. */
  function chromaLimit(L, ca, sa, hi) {
    var pl = M2I[0] * L, pm = M2I[3] * L, ps = M2I[6] * L;
    var kl = M2I[1] * ca + M2I[2] * sa, km = M2I[4] * ca + M2I[5] * sa, kn = M2I[7] * ca + M2I[8] * sa;
    var l0 = pl * pl * pl, l1 = 3 * pl * pl * kl, l2 = 3 * pl * kl * kl, l3 = kl * kl * kl;
    var m0 = pm * pm * pm, m1 = 3 * pm * pm * km, m2 = 3 * pm * km * km, m3 = km * km * km;
    var s0 = ps * ps * ps, s1 = 3 * ps * ps * kn, s2 = 3 * ps * kn * kn, s3 = kn * kn * kn;
    var found = [], c, i;
    for (c = 0; c < 9; c += 3) {
      crossings(
        M1I[c] * l0 + M1I[c + 1] * m0 + M1I[c + 2] * s0,
        M1I[c] * l1 + M1I[c + 1] * m1 + M1I[c + 2] * s1,
        M1I[c] * l2 + M1I[c + 1] * m2 + M1I[c + 2] * s2,
        M1I[c] * l3 + M1I[c + 1] * m3 + M1I[c + 2] * s3,
        hi, found);
    }
    found.sort(function (p, r) { return r - p; });
    for (i = 0; i < found.length; i++) if (fits(L, found[i] * ca, found[i] * sa)) return found[i];
    return 0;
  }

  /* No sRGB colour reaches a chroma of 0.5 (the most vivid sit near 0.32), so it is a safe ceiling. */
  var CHROMA_CEILING = 0.5;

  /* A hue that is not a finite number counts as 0 degrees. */
  function hueOf(h) { h = +h; return h - h === 0 ? h * RAD : 0; }

  function maxChroma(L, hDegrees) {
    L = +L;
    if (!(L > 0 && L < 1)) return 0;
    var h = hueOf(hDegrees);
    return chromaLimit(L, Math.cos(h), Math.sin(h), CHROMA_CEILING);
  }

  function fromOklch(L, C, hDegrees) {
    L = +L; C = C > 0 ? +C : 0;
    var h = hueOf(hDegrees), ca = Math.cos(h), sa = Math.sin(h), ok = true, used = C, o;
    if (!(L > 0 && L < 1)) {
      /* black, white, or a lightness that is off the scale: there is no room for any chroma */
      ok = C <= TINY && L >= -TINY && L <= 1 + TINY;
      L = clamp01(L); used = 0;
    } else if (!fits(L, C * ca, C * sa)) {
      ok = false;
      used = chromaLimit(L, ca, sa, C < CHROMA_CEILING ? C : CHROMA_CEILING);
    }
    o = labToLinear(L, used * ca, used * sa, [0, 0, 0]);
    o[0] = clamp01(toGamma(o[0])); o[1] = clamp01(toGamma(o[1])); o[2] = clamp01(toGamma(o[2]));
    return { rgb: o, inGamut: ok, C: used };
  }

  /* ---------- colour difference ---------- */

  function distance(a, b) {
    var p = toOklab(a), q = toOklab(b);
    if (!p || !q) return NaN;
    var dL = p[0] - q[0], da = p[1] - q[1], db = p[2] - q[2];
    return 100 * Math.sqrt(dL * dL + da * da + db * db);
  }

  function closeness(d) {
    /* About 2 is the smallest difference most people can see side by side. */
    return d < 2 ? "very close" : d < 4 ? "close" : d < 8 ? "similar" : "different";
  }

  /* Each list entry keeps its OKLab value in a hidden property, so a list is converted once and
     later calls only measure distances. The cache remembers which hex it was made from. */
  function cachedLab(item) {
    var c = item._oklab;
    if (c && c.hex === item.hex) return c.lab;
    var lab = toOklab(parse(item.hex));
    if (lab) {
      try { Object.defineProperty(item, "_oklab", { value: { hex: item.hex, lab: lab }, enumerable: false, writable: true, configurable: true }); }
      catch (e) { /* a frozen entry is simply converted again next time */ }
    }
    return lab;
  }

  function nearest(target, list, n) {
    var t = toOklab(target), found = [], out = [], i, lab, dL, da, db;
    if (!t || !list) return out;
    for (i = 0; i < list.length; i++) {
      lab = list[i] ? cachedLab(list[i]) : null;
      if (!lab) continue; /* entries without a usable hex are left out */
      dL = lab[0] - t[0]; da = lab[1] - t[1]; db = lab[2] - t[2];
      found.push({ item: list[i], distance: 100 * Math.sqrt(dL * dL + da * da + db * db), order: i });
    }
    found.sort(function (p, q) { return p.distance - q.distance || p.order - q.order; });
    n = n === undefined || n === null ? found.length : Math.max(0, Math.min(found.length, Math.floor(+n) || 0));
    for (i = 0; i < n; i++) out.push({ item: found[i].item, distance: found[i].distance });
    return out;
  }

  /* ---------- plain subtractive CMYK ---------- */

  function cmyk(rgb) {
    var c = rgbOf(rgb);
    if (!c) return null;
    var r = clamp01(c[0]), g = clamp01(c[1]), b = clamp01(c[2]);
    var k = 1 - Math.max(r, g, b);
    if (k >= 1) return [0, 0, 0, 1];
    return [(1 - r - k) / (1 - k), (1 - g - k) / (1 - k), (1 - b - k) / (1 - k), k];
  }

  /* ---------- filament mixing ---------- */

  /* A recipe table can be scanned on every slider move up to roughly this many rows. Five inputs
     at a 5% step is 10,626 rows; six inputs at 5% is 53,130. */
  var MAX_ROWS = 1000000;

  /* Ways of sharing `units` equal portions between k inputs. */
  function rowCount(units, k) {
    var n = 1, i;
    for (i = 1; i < k; i++) n = n * (units + i) / i;
    return Math.round(n);
  }

  /* Blends are predicted with single-constant Kubelka-Munk theory. Each input's linear-light
     red, green and blue are read as reflectances R; K/S = (1 - R)^2 / 2R adds in proportion to
     the amount of each input, and the blend's reflectance is recovered from the total. */
  function mixer(inputs, step) {
    var k = inputs && inputs.length, i, c, rgb, R;
    if (!(k >= 2 && k <= 6)) throw new Error("Colour.mixer needs between 2 and 6 input colours.");
    step = step === undefined || step === null ? 5 : +step;
    if (!(step >= 1) || step % 1 !== 0 || 100 % step !== 0) throw new Error("Colour.mixer step must be a whole number that divides 100.");
    var units = 100 / step, rows = rowCount(units, k);
    if (rows > MAX_ROWS) throw new Error("Colour.mixer: " + k + " inputs at a " + step + "% step makes too many recipes. Use a larger step.");

    var ks = new Float64Array(k * 3), ownLab = new Float64Array(k * 3), ownHex = [], Lmin = Infinity, Lmax = -Infinity, strength;
    for (i = 0; i < k; i++) {
      rgb = inputs[i] ? parse(inputs[i].hex) : null;
      if (!rgb) throw new Error("Colour.mixer input " + (i + 1) + " has no usable hex colour.");
      ownHex.push(hex(rgb));
      linearToLab(toLinear(rgb[0]), toLinear(rgb[1]), toLinear(rgb[2]), ownLab, i * 3);
      if (ownLab[i * 3] < Lmin) Lmin = ownLab[i * 3];
      if (ownLab[i * 3] > Lmax) Lmax = ownLab[i * 3];
      /* strength: how hard this filament tints a blend. 1 is the textbook model; a real spool can be
         weaker or stronger, so it is meant to be set from a few printed test blends. */
      strength = +inputs[i].strength;
      if (!(strength > 0) || strength === Infinity) strength = 1;
      for (c = 0; c < 3; c++) {
        R = toLinear(rgb[c]);
        R = R < 0.002 ? 0.002 : R > 0.998 ? 0.998 : R;
        ks[i * 3 + c] = strength * (1 - R) * (1 - R) / (2 * R);
      }
    }

    /* Linear-light colour of a blend; w holds one weight per input, summing to 1.
       R = 1 + KS - sqrt(KS^2 + 2 KS), worked out as its reciprocal 1 / (1 + KS + sqrt(...)),
       which is the same number without the rounding loss when KS is large. */
    function blend(w, out) {
      var c, i, KS;
      for (c = 0; c < 3; c++) {
        KS = 0;
        for (i = 0; i < k; i++) KS += w[i] * ks[i * 3 + c];
        out[c] = 1 / (1 + KS + Math.sqrt(KS * KS + 2 * KS));
      }
      return out;
    }

    function predict(parts) {
      if (!parts || parts.length !== k) return null;
      var w = [], sum = 0, n = 0, only = -1, i, p, lin;
      for (i = 0; i < k; i++) {
        p = +parts[i];
        if (!(p >= 0) || p === Infinity) return null;
        if (p > 0) { n++; only = i; }
        sum += p; w.push(p);
      }
      if (!n || sum === Infinity) return null;
      if (n === 1) return ownHex[only]; /* one filament on its own is exactly its own colour */
      for (i = 0; i < k; i++) w[i] /= sum;
      lin = blend(w, [0, 0, 0]);
      return hex([toGamma(lin[0]), toGamma(lin[1]), toGamma(lin[2])]);
    }

    /* Every recipe in multiples of step, built the first time it is needed. */
    var table = null;
    function build() {
      if (table) return table;
      var lab = new Float32Array(rows * 3), parts = new Uint8Array(rows * k), used = new Uint8Array(rows);
      var cur = [], w = [], lin = [0, 0, 0], row = 0, i;
      for (i = 0; i < k; i++) { cur.push(0); w.push(0); }

      function emit() {
        var n = 0, only = 0, o = row * k, j;
        for (j = 0; j < k; j++) {
          parts[o + j] = cur[j] * step; w[j] = cur[j] / units;
          if (cur[j]) { n++; only = j; }
        }
        used[row] = n;
        if (n === 1) {
          lab[row * 3] = ownLab[only * 3]; lab[row * 3 + 1] = ownLab[only * 3 + 1]; lab[row * 3 + 2] = ownLab[only * 3 + 2];
        } else {
          blend(w, lin);
          linearToLab(lin[0], lin[1], lin[2], lab, row * 3);
        }
        row++;
      }

      function fill(j, left) {
        if (j === k - 1) { cur[j] = left; emit(); return; }
        for (var u = left; u >= 0; u--) { cur[j] = u; fill(j + 1, left - u); }
      }

      fill(0, units);
      table = { lab: lab, parts: parts, used: used, d2: new Float32Array(rows), rows: rows };
      return table;
    }

    /* The table row nearest an OKLab colour. */
    function scan(t) {
      var T = build(), lab = T.lab, d2 = T.d2, used = T.used, n = T.rows;
      var tL = t[0], ta = t[1], tb = t[2], best = Infinity, pick = 0, i, j, dL, da, db, d;
      for (i = 0, j = 0; i < n; i++, j += 3) {
        dL = lab[j] - tL; da = lab[j + 1] - ta; db = lab[j + 2] - tb;
        d = dL * dL + da * da + db * db;
        d2[i] = d;
        if (d < best) { best = d; pick = i; }
      }
      /* Simpler recipes are easier to print: among the rows within 0.25 of the best distance,
         take the one with the fewest filaments in it, and the closest of those. */
      if (used[pick] > 1) {
        var limit = Math.sqrt(best) + 0.0025, fewest = used[pick], closest = d2[pick];
        limit *= limit;
        for (i = 0; i < n; i++) {
          d = d2[i];
          if (d <= limit && (used[i] < fewest || (used[i] === fewest && d < closest))) { pick = i; fewest = used[i]; closest = d; }
        }
      }
      return pick;
    }

    function nearest(target) {
      var t = toOklab(target);
      if (!t) return null;
      var T = build(), pick = scan(t), parts = [], i, h;
      for (i = 0; i < k; i++) parts.push(T.parts[pick * k + i]);
      h = predict(parts);
      return { parts: parts, hex: h, distance: distance(target, h) };
    }

    /* How far any recipe (parts in per cent) is from an OKLab colour, before rounding to a hex. */
    var mw = [], mlin = [0, 0, 0], mlab = [0, 0, 0];
    function gap(parts, t) {
      var count = 0, only = 0, sum = 0, i, dL, da, db;
      for (i = 0; i < k; i++) { if (parts[i] > 0) { count++; only = i; } sum += parts[i]; }
      if (count === 1) { mlab[0] = ownLab[only * 3]; mlab[1] = ownLab[only * 3 + 1]; mlab[2] = ownLab[only * 3 + 2]; }
      else { for (i = 0; i < k; i++) mw[i] = parts[i] / sum; blend(mw, mlin); linearToLab(mlin[0], mlin[1], mlin[2], mlab, 0); }
      dL = mlab[0] - t[0]; da = mlab[1] - t[1]; db = mlab[2] - t[2];
      return Math.sqrt(dL * dL + da * da + db * db);
    }

    /* Moves single doses (fine, in per cent) from one filament to another while each move brings the
       blend at least 0.05 closer, or 0.25 closer when it would bring another filament into the recipe.
       Changes parts in place and returns how far the result is from t. */
    function refine(parts, t, fine) {
      var best = gap(parts, t), guard = 0, i, j, g, d, from, to, added;
      while (guard++ < 1000) {
        from = -1; d = best;
        for (i = 0; i < k; i++) {
          if (parts[i] < fine) continue;
          parts[i] -= fine;
          for (j = 0; j < k; j++) {
            if (j === i) continue;
            added = parts[j] === 0;
            parts[j] += fine;
            g = gap(parts, t);
            if (g < d && best - g > (added ? 0.0025 : 0.0005)) { d = g; from = i; to = j; }
            parts[j] -= fine;
          }
          parts[i] += fine;
        }
        if (from < 0) break;
        parts[from] -= fine; parts[to] += fine; best = d;
      }
      return best;
    }

    /* The recipe to quote for a colour somebody asks for.
       1. A screen's pure black and pure white are outside what plastic can do, so the target's lightness is
          first brought inside the range of the filaments themselves. The distance returned is to that target.
       2. One spool on its own prints better than a blend, so it wins when it is within 2 of the target,
          which is closer than most people can see.
       3. Otherwise the table gives the nearest recipes in multiples of step.
       4. If the printers can meter a smaller dose (fine, in per cent, dividing step), the nine best table
          recipes are each refined dose by dose and the closest result is kept, the simpler one when two
          results are within 0.25 of each other. */
    function match(target, fine) {
      var t = toOklab(target);
      if (!t) return null;
      if (t[0] < Lmin) t[0] = Lmin; else if (t[0] > Lmax) t[0] = Lmax;
      var parts = [], solo = -1, i, j, g, d, h, hl, dL, da, db, T, pick;
      for (i = 0, d = 0.02; i < k; i++) {
        dL = ownLab[i * 3] - t[0]; da = ownLab[i * 3 + 1] - t[1]; db = ownLab[i * 3 + 2] - t[2];
        g = Math.sqrt(dL * dL + da * da + db * db);
        if (g < d) { d = g; solo = i; }
      }
      fine = +fine;
      if (solo >= 0) for (i = 0; i < k; i++) parts.push(i === solo ? 100 : 0);
      else {
        T = build(); pick = scan(t);                       /* scan leaves every row's squared distance in T.d2 */
        if (!(fine >= 1 && fine < step && fine % 1 === 0 && step % fine === 0)) {
          for (i = 0; i < k; i++) parts.push(T.parts[pick * k + i]);
        } else {
          var N = 8, idx = [], val = [], d2 = T.d2, n = T.rows, starts = [pick], p, count, bestG = Infinity, bestCount = 0, q;
          for (i = 0; i < n; i++) {
            d = d2[i];
            if (idx.length === N && d >= val[N - 1]) continue;
            for (j = idx.length; j > 0 && val[j - 1] > d; j--) { idx[j] = idx[j - 1]; val[j] = val[j - 1]; }
            idx[j] = i; val[j] = d;
            if (idx.length > N) { idx.length = N; val.length = N; }
          }
          for (i = 0; i < idx.length; i++) if (idx[i] !== pick) starts.push(idx[i]);
          for (q = 0; q < starts.length; q++) {
            p = []; count = 0;
            for (i = 0; i < k; i++) p.push(T.parts[starts[q] * k + i]);
            g = refine(p, t, fine);
            for (i = 0; i < k; i++) if (p[i] > 0) count++;
            if (g < bestG - 0.0025 || (g <= bestG + 0.0025 && (count < bestCount || (count === bestCount && g < bestG)))) { bestG = g; bestCount = count; parts = p; }
          }
        }
      }
      h = predict(parts); hl = toOklab(h);
      dL = hl[0] - t[0]; da = hl[1] - t[1]; db = hl[2] - t[2];
      return { parts: parts, hex: h, distance: 100 * Math.sqrt(dL * dL + da * da + db * db) };
    }

    function code(parts) {
      var out = [], i, p, inp, id;
      for (i = 0; i < k; i++) {
        p = Math.round(parts ? +parts[i] : 0);
        if (!(p > 0)) p = 0;
        inp = inputs[i] || {};
        id = inp.id !== undefined && inp.id !== null && inp.id !== "" ? String(inp.id) : inp.name ? String(inp.name).charAt(0).toUpperCase() : "?";
        out.push(id + (p < 10 ? "0" + p : String(p)));
      }
      return out.join(" ");
    }

    var api = { inputs: inputs, step: step, predict: predict, nearest: nearest, match: match, code: code };
    Object.defineProperty(api, "size", { enumerable: true, get: function () { return build().rows; } });
    return api;
  }

  var Colour = {
    parse: parse,
    hex: hex,
    toOklab: toOklab,
    fromOklab: fromOklab,
    toOklch: toOklch,
    fromOklch: fromOklch,
    maxChroma: maxChroma,
    distance: distance,
    closeness: closeness,
    nearest: nearest,
    cmyk: cmyk,
    mixer: mixer
  };

  if (typeof module === "object" && module && module.exports) module.exports = Colour;
  if (typeof window !== "undefined") window.Colour = Colour;
})();
