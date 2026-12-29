/* Tests for src/colour.js. Run with: node tests/colour.test.js
   Uses node:assert and plain code only. Prints one summary line; exits non-zero if anything fails. */
"use strict";
var assert = require("node:assert");
var Colour = require("../src/colour.js");

var passed = 0, failures = [], scanMs = null;

function test(name, fn) {
  try { fn(); passed++; }
  catch (e) { failures.push(name + ": " + (e && e.message ? e.message : String(e))); }
}

function close(actual, expected, tolerance, what) {
  assert.ok(Math.abs(actual - expected) <= tolerance,
    (what || "value") + " should be " + expected + " within " + tolerance + ", got " + actual);
}

/* Small deterministic generator (a linear congruential one), so every run sees the same colours. */
function generator(seed) {
  var s = seed >>> 0;
  return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

function randomHex(next) {
  var n = Math.floor(next() * 16777216);
  return "#" + (n + 16777216).toString(16).slice(1);
}

function nonZero(parts) {
  var n = 0, i;
  for (i = 0; i < parts.length; i++) if (parts[i] > 0) n++;
  return n;
}

function labDistance(p, q) {
  return 100 * Math.sqrt((p[0] - q[0]) * (p[0] - q[0]) + (p[1] - q[1]) * (p[1] - q[1]) + (p[2] - q[2]) * (p[2] - q[2]));
}

/* The blend model written out a second time, straight from its description, to check the library
   against: linear light, clamp to 0.002..0.998, K/S = (1 - R)^2 / 2R, weighted sum,
   R = 1 + KS - sqrt(KS^2 + 2 KS), back to gamma-encoded sRGB. */
function toLinear(v) { return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
function toGamma(v) { return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; }
function modelRgb(inputs, parts) {
  var out = [], c, i, R, KS;
  for (c = 0; c < 3; c++) {
    KS = 0;
    for (i = 0; i < inputs.length; i++) {
      R = Math.min(0.998, Math.max(0.002, toLinear(Colour.parse(inputs[i].hex)[c])));
      KS += parts[i] / 100 * (1 - R) * (1 - R) / (2 * R);
    }
    out.push(toGamma(1 + KS - Math.sqrt(KS * KS + 2 * KS)));
  }
  return out;
}

/* Every way of sharing `units` portions between k inputs. */
function compositions(k, units) {
  var out = [], cur = [];
  function fill(i, left) {
    if (i === k - 1) { cur[i] = left; out.push(cur.slice()); return; }
    for (var u = 0; u <= left; u++) { cur[i] = u; fill(i + 1, left - u); }
  }
  fill(0, units);
  return out;
}

var CMYKW = [
  { id: "C", name: "Cyan", hex: "#00a3da" },
  { id: "M", name: "Magenta", hex: "#d5007f" },
  { id: "Y", name: "Yellow", hex: "#ffd500" },
  { id: "K", name: "Black", hex: "#1c1c1e" },
  { id: "W", name: "White", hex: "#f5f5f2" }
];
var IDEAL = [
  { id: "C", name: "Cyan", hex: "#00ffff" },
  { id: "M", name: "Magenta", hex: "#ff00ff" },
  { id: "Y", name: "Yellow", hex: "#ffff00" },
  { id: "K", name: "Black", hex: "#000000" },
  { id: "W", name: "White", hex: "#ffffff" }
];

/* ---------- parse and hex ---------- */

test("parse reads #rrggbb, rrggbb and #rgb in any case, with spaces around", function () {
  var orange = [1, 128 / 255, 0];
  assert.deepStrictEqual(Colour.parse("#ff8000"), orange);
  assert.deepStrictEqual(Colour.parse("ff8000"), orange);
  assert.deepStrictEqual(Colour.parse("#FF8000"), orange);
  assert.deepStrictEqual(Colour.parse("  #Ff8000 "), orange);
  assert.deepStrictEqual(Colour.parse("\tFF8000\n"), orange);
  assert.deepStrictEqual(Colour.parse("#f80"), [1, 136 / 255, 0]);
  assert.deepStrictEqual(Colour.parse(" #F80 "), [1, 136 / 255, 0]);
  assert.deepStrictEqual(Colour.parse("#000"), [0, 0, 0]);
  assert.deepStrictEqual(Colour.parse("#ffffff"), [1, 1, 1]);
  assert.deepStrictEqual(Colour.parse("#abcdef"), [171 / 255, 205 / 255, 239 / 255]);
});

test("parse returns null for anything else", function () {
  ["", " ", "#", "#ff80", "ff800", "#ff80000", "#ff8000aa", "#gg0000", "f80", "red", "rgb(255,128,0)",
    "# ff8000", "#ff 8000", "0xff8000", "##ff8000", "#ff8000;"].forEach(function (s) {
    assert.strictEqual(Colour.parse(s), null, JSON.stringify(s) + " should not parse");
  });
  [null, undefined, 16744448, [1, 0.5, 0], {}, true].forEach(function (v) {
    assert.strictEqual(Colour.parse(v), null);
  });
});

test("hex formats in lower case, rounds and clamps", function () {
  assert.strictEqual(Colour.hex([1, 128 / 255, 0]), "#ff8000");
  assert.strictEqual(Colour.hex([0, 0, 0]), "#000000");
  assert.strictEqual(Colour.hex([1, 1, 1]), "#ffffff");
  assert.strictEqual(Colour.hex(Colour.parse("#ABCDEF")), "#abcdef");
  assert.strictEqual(Colour.hex([2, -1, 0.5]), "#ff0080");
  assert.strictEqual(Colour.hex([1.0000001, -0.0000001, 0.2]), "#ff0033");
  assert.strictEqual(Colour.hex([NaN, 0.2, 1]), "#0033ff");
  assert.strictEqual(Colour.hex([0.004, 0.0019, 0.998]), "#0100fe");
  assert.strictEqual(Colour.hex([0.5, 0.5, 0.5]), "#808080");
  assert.strictEqual(Colour.hex([0.999, 0.999, 0.999]), "#ffffff");
});

test("hex and parse round trip", function () {
  var next = generator(11), i, h, digits = "0123456789abcdef", a, b, c;
  for (i = 0; i < 200; i++) {
    h = randomHex(next);
    assert.strictEqual(Colour.hex(Colour.parse(h)), h);
    assert.strictEqual(Colour.hex(Colour.parse(h.slice(1).toUpperCase())), h);
  }
  for (a = 0; a < 16; a++) for (b = 0; b < 16; b++) for (c = 0; c < 16; c++) {
    h = digits.charAt(a) + digits.charAt(b) + digits.charAt(c);
    assert.strictEqual(Colour.hex(Colour.parse("#" + h)),
      "#" + h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2));
  }
});

/* ---------- OKLab ---------- */

test("OKLab of white is L 1, a 0, b 0 and of black is 0", function () {
  var white = Colour.toOklab([1, 1, 1]), black = Colour.toOklab([0, 0, 0]);
  close(white[0], 1, 1e-9, "white L"); close(white[1], 0, 1e-9, "white a"); close(white[2], 0, 1e-9, "white b");
  close(black[0], 0, 1e-12, "black L"); close(black[1], 0, 1e-12, "black a"); close(black[2], 0, 1e-12, "black b");
});

test("OKLab matches the published values for red, green and blue to 3 decimals", function () {
  var cases = [
    [[1, 0, 0], [0.628, 0.225, 0.126]],
    [[0, 1, 0], [0.866, -0.234, 0.179]],
    [[0, 0, 1], [0.452, -0.032, -0.312]]
  ];
  cases.forEach(function (c) {
    var lab = Colour.toOklab(c[0]), i;
    for (i = 0; i < 3; i++) close(lab[i], c[1][i], 0.0005, "OKLab of " + Colour.hex(c[0]) + " [" + i + "]");
  });
});

test("greys are neutral and lightness is the cube root of linear light", function () {
  [0x10, 0x40, 0x77, 0xc0, 0xf0].forEach(function (n) {
    var v = n / 255, lab = Colour.toOklab([v, v, v]);
    close(lab[0], Math.cbrt(toLinear(v)), 1e-9, "grey L");
    close(lab[1], 0, 1e-9, "grey a"); close(lab[2], 0, 1e-9, "grey b");
  });
});

test("toOklab and fromOklab round trip for 200 colours within 1e-6", function () {
  var next = generator(2024), i, j, rgb, back;
  for (i = 0; i < 200; i++) {
    rgb = [next(), next(), next()];
    back = Colour.fromOklab(Colour.toOklab(rgb));
    for (j = 0; j < 3; j++) close(back[j], rgb[j], 1e-6, "channel " + j + " of colour " + i);
  }
});

test("fromOklab is not clamped and still round trips outside the gamut", function () {
  var h = 150 * Math.PI / 180, lab = [0.7, 0.4 * Math.cos(h), 0.4 * Math.sin(h)], rgb = Colour.fromOklab(lab), back, i;
  assert.ok(Math.min(rgb[0], rgb[1], rgb[2]) < 0 || Math.max(rgb[0], rgb[1], rgb[2]) > 1, "expected a channel outside 0..1");
  back = Colour.toOklab(rgb);
  for (i = 0; i < 3; i++) close(back[i], lab[i], 1e-6, "lab " + i);
});

/* ---------- OKLCH and gamut mapping ---------- */

test("toOklch gives lightness, chroma and a hue from 0 up to 360", function () {
  var red = Colour.toOklch([1, 0, 0]), next = generator(5), i, rgb, lab, lch;
  close(red[0], 0.628, 0.0005, "red L"); close(red[1], 0.2577, 0.0005, "red C"); close(red[2], 29.23, 0.01, "red hue");
  close(Colour.toOklch("#00ff00")[2], 142.5, 0.01, "green hue");
  close(Colour.toOklch("#0000ff")[2], 264.05, 0.01, "blue hue");
  for (i = 0; i < 200; i++) {
    rgb = [next(), next(), next()]; lab = Colour.toOklab(rgb); lch = Colour.toOklch(rgb);
    assert.ok(lch[2] >= 0 && lch[2] < 360, "hue out of range: " + lch[2]);
    assert.ok(lch[1] >= 0);
    close(lch[0], lab[0], 1e-12, "L");
    close(lch[1] * Math.cos(lch[2] * Math.PI / 180), lab[1], 1e-9, "a from C and h");
    close(lch[1] * Math.sin(lch[2] * Math.PI / 180), lab[2], 1e-9, "b from C and h");
  }
});

test("greys report zero chroma and zero hue", function () {
  ["#000000", "#333333", "#808080", "#d0d0d0", "#ffffff"].forEach(function (h) {
    var lch = Colour.toOklch(h);
    assert.strictEqual(lch[1], 0); assert.strictEqual(lch[2], 0);
  });
});

test("fromOklch returns real colours unchanged and flags them as in gamut", function () {
  var next = generator(77), i, j, rgb, lch, out;
  var list = ["#ff0000", "#00ff00", "#0000ff", "#ffff00", "#00ffff", "#ff00ff", "#ffffff", "#000000", "#0000aa", "#0010ff"].map(Colour.parse);
  for (i = 0; i < 200; i++) list.push([next(), next(), next()]);
  list.forEach(function (rgb) {
    lch = Colour.toOklch(rgb); out = Colour.fromOklch(lch[0], lch[1], lch[2]);
    assert.strictEqual(out.inGamut, true, Colour.hex(rgb) + " should be in gamut");
    assert.strictEqual(out.C, lch[1]);
    for (j = 0; j < 3; j++) close(out.rgb[j], rgb[j], 1e-6, "channel " + j + " of " + Colour.hex(rgb));
  });
});

test("fromOklch flags a grey as in gamut and an impossible chroma as mapped", function () {
  var grey = Colour.fromOklch(0.5, 0, 0), wild = Colour.fromOklch(0.7, 0.4, 150), back, i;
  assert.strictEqual(grey.inGamut, true); assert.strictEqual(grey.C, 0);
  for (i = 0; i < 3; i++) close(grey.rgb[i], 0.38857, 1e-4, "grey channel");
  assert.strictEqual(wild.inGamut, false);
  assert.ok(wild.C > 0.05 && wild.C < 0.4, "chroma should be reduced, got " + wild.C);
  for (i = 0; i < 3; i++) assert.ok(wild.rgb[i] >= 0 && wild.rgb[i] <= 1, "channel outside 0..1: " + wild.rgb[i]);
  back = Colour.toOklch(wild.rgb);
  close(back[0], 0.7, 1e-6, "lightness kept"); close(back[2], 150, 1e-3, "hue kept"); close(back[1], wild.C, 1e-6, "chroma used");
});

test("fromOklch maps a sweep of lightness and hue onto the edge of the gamut", function () {
  var L, h, out, back, i, lo, hi, dh;
  for (L = 0.05; L < 0.96; L += 0.05) for (h = 0; h < 360; h += 10) {
    out = Colour.fromOklch(L, 0.5, h);
    assert.strictEqual(out.inGamut, false);
    for (i = 0; i < 3; i++) assert.ok(out.rgb[i] >= 0 && out.rgb[i] <= 1, "channel outside 0..1 at L " + L + " h " + h);
    lo = Math.min(out.rgb[0], out.rgb[1], out.rgb[2]); hi = Math.max(out.rgb[0], out.rgb[1], out.rgb[2]);
    assert.ok(lo < 1e-6 || hi > 1 - 1e-6, "not on the gamut edge at L " + L + " h " + h);
    close(out.C, Colour.maxChroma(L, h), 1e-9, "chroma used at L " + L + " h " + h);
    back = Colour.toOklch(out.rgb);
    dh = Math.abs(back[2] - h); if (dh > 180) dh = 360 - dh;
    close(back[0], L, 1e-5, "lightness kept"); assert.ok(dh < 0.01, "hue moved by " + dh + " at L " + L + " h " + h);
  }
});

test("fromOklch copes with lightness at and beyond the ends", function () {
  var over = Colour.fromOklch(1.2, 0.1, 40), under = Colour.fromOklch(-0.2, 0.1, 40), i;
  var white = Colour.fromOklch(1, 0, 0), black = Colour.fromOklch(0, 0, 0), tinted = Colour.fromOklch(1, 0.1, 200);
  for (i = 0; i < 3; i++) {
    close(over.rgb[i], 1, 1e-9); close(under.rgb[i], 0, 1e-9);
    close(white.rgb[i], 1, 1e-9); close(black.rgb[i], 0, 1e-9); close(tinted.rgb[i], 1, 1e-9);
    assert.ok(over.rgb[i] <= 1 && white.rgb[i] <= 1 && tinted.rgb[i] <= 1);
  }
  assert.strictEqual(over.inGamut, false); assert.strictEqual(over.C, 0);
  assert.strictEqual(under.inGamut, false); assert.strictEqual(under.C, 0);
  assert.strictEqual(white.inGamut, true); assert.strictEqual(black.inGamut, true);
  assert.strictEqual(tinted.inGamut, false); assert.strictEqual(tinted.C, 0);
});

test("maxChroma is the edge of the gamut", function () {
  var next = generator(31), i, L, h, mc, at, beyond;
  [0, 1, -0.5, 1.5].forEach(function (v) { assert.strictEqual(Colour.maxChroma(v, 120), 0); });
  for (i = 0; i < 300; i++) {
    L = 0.02 + 0.96 * next(); h = 360 * next(); mc = Colour.maxChroma(L, h);
    assert.ok(mc > 0 && mc < 0.4, "unexpected maxChroma " + mc);
    at = Colour.fromOklch(L, mc, h); beyond = Colour.fromOklch(L, mc + 0.001, h);
    assert.strictEqual(at.inGamut, true, "edge should be in gamut at L " + L + " h " + h);
    assert.strictEqual(beyond.inGamut, false, "past the edge should be out of gamut at L " + L + " h " + h);
    close(beyond.C, mc, 1e-9, "mapped chroma");
  }
});

test("maxChroma is never below the chroma of a real colour, pure blue included", function () {
  var r, g, b, lch, blue = Colour.toOklch("#0000ff"), mapped, i;
  for (r = 0; r <= 255; r += 15) for (g = 0; g <= 255; g += 15) for (b = 0; b <= 255; b += 15) {
    lch = Colour.toOklch([r / 255, g / 255, b / 255]);
    if (lch[0] <= 0 || lch[0] >= 1) continue;
    assert.ok(Colour.maxChroma(lch[0], lch[2]) >= lch[1] - 1e-9, "maxChroma too small for " + Colour.hex([r / 255, g / 255, b / 255]));
  }
  /* the gamut folds over at blue; a single bisection along the line stops near 0.266 */
  close(Colour.maxChroma(blue[0], blue[2]), blue[1], 1e-9, "maxChroma at pure blue");
  mapped = Colour.fromOklch(blue[0], 0.45, blue[2]);
  for (i = 0; i < 3; i++) close(mapped.rgb[i], i === 2 ? 1 : 0, 1e-6, "blue channel " + i);
});

/* ---------- distance and closeness ---------- */

test("distance is zero for the same colour and symmetric", function () {
  var next = generator(404), i, a, b, c;
  for (i = 0; i < 100; i++) {
    a = randomHex(next); b = randomHex(next); c = randomHex(next);
    assert.strictEqual(Colour.distance(a, a), 0);
    assert.strictEqual(Colour.distance(a, b), Colour.distance(b, a));
    assert.ok(a === b || Colour.distance(a, b) > 0);
    assert.ok(Colour.distance(a, c) <= Colour.distance(a, b) + Colour.distance(b, c) + 1e-9, "triangle inequality");
  }
});

test("distance is OKLab distance times 100 and takes hex or [r,g,b]", function () {
  var p = Colour.toOklab("#d62f2f"), q = Colour.toOklab("#2456ff");
  close(Colour.distance("#000000", "#ffffff"), 100, 1e-9, "black to white");
  close(Colour.distance("#d62f2f", "#2456ff"), labDistance(p, q), 1e-12);
  assert.strictEqual(Colour.distance("#ff8000", [1, 128 / 255, 0]), 0);
  assert.strictEqual(Colour.distance([1, 0, 0], "#F00"), 0);
  assert.strictEqual(Colour.distance(" #D62F2F ", "2456ff"), Colour.distance("#d62f2f", "#2456ff"));
  assert.ok(Number.isNaN(Colour.distance("nope", "#ffffff")));
  assert.ok(Number.isNaN(Colour.distance("#ffffff", null)));
});

test("closeness puts distances into four bands", function () {
  assert.strictEqual(Colour.closeness(0), "very close");
  assert.strictEqual(Colour.closeness(1.999), "very close");
  assert.strictEqual(Colour.closeness(2), "close");
  assert.strictEqual(Colour.closeness(3.999), "close");
  assert.strictEqual(Colour.closeness(4), "similar");
  assert.strictEqual(Colour.closeness(7.999), "similar");
  assert.strictEqual(Colour.closeness(8), "different");
  assert.strictEqual(Colour.closeness(100), "different");
});

/* ---------- nearest stocked colours ---------- */

function stockList() {
  return [
    { name: "Signal red", hex: "#d4302c" },
    { name: "Pumpkin", hex: "#f2681c" },
    { name: "Sunflower", hex: "#f4c21b" },
    { name: "Leaf green", hex: "#2a9d52" },
    { name: "Ultramarine", hex: "#2a52e0" },
    { name: "Jet black", hex: "#222428" },
    { name: "Chalk white", hex: "#efeee8" },
    { name: "Slate grey", hex: "#8a9098" },
    { name: "Sea glass", hex: "#9fd8cf", hex2: "#ff00ff" }
  ];
}

test("nearest returns the n closest entries, nearest first", function () {
  var list = stockList(), target = "#e0402f", out = Colour.nearest(target, list, 3), all, i;
  assert.strictEqual(out.length, 3);
  assert.strictEqual(out[0].item, list[0]);
  assert.strictEqual(out[1].item, list[1]);
  for (i = 0; i < out.length; i++) {
    assert.deepStrictEqual(Object.keys(out[i]), ["item", "distance"]);
    close(out[i].distance, Colour.distance(target, out[i].item.hex), 1e-9, "distance of " + out[i].item.name);
    if (i) assert.ok(out[i].distance >= out[i - 1].distance, "not sorted");
  }
  all = Colour.nearest(target, list, 50);
  assert.strictEqual(all.length, list.length);
  for (i = 1; i < all.length; i++) assert.ok(all[i].distance >= all[i - 1].distance, "not sorted");
  assert.strictEqual(Colour.nearest(target, list).length, list.length);
  assert.strictEqual(Colour.nearest(target, list, 0).length, 0);
  assert.strictEqual(Colour.nearest(target, list, 1)[0].item, list[0]);
  assert.strictEqual(Colour.nearest(Colour.parse(target), list, 1)[0].item, list[0]);
  assert.deepStrictEqual(Colour.nearest("not a colour", list, 3), []);
  assert.deepStrictEqual(Colour.nearest(target, [], 3), []);
});

test("nearest puts an exact match first at distance 0, ties in list order", function () {
  var list = stockList(), out;
  list.push({ name: "Slate grey again", hex: "#8A9098" });
  out = Colour.nearest("#8a9098", list, 2);
  assert.strictEqual(out[0].item.name, "Slate grey"); assert.strictEqual(out[0].distance, 0);
  assert.strictEqual(out[1].item.name, "Slate grey again"); assert.strictEqual(out[1].distance, 0);
});

test("nearest ignores hex2 and skips entries without a usable hex", function () {
  var plain = [{ hex: "#9fd8cf" }, { hex: "#2a52e0" }], twoTone = [{ hex: "#9fd8cf", hex2: "#ff00ff" }, { hex: "#2a52e0", hex2: "#000000" }];
  var a = Colour.nearest("#ff00ff", plain, 2), b = Colour.nearest("#ff00ff", twoTone, 2), odd;
  assert.strictEqual(a[0].distance, b[0].distance); assert.strictEqual(a[1].distance, b[1].distance);
  assert.strictEqual(b[0].item, twoTone[1]);
  odd = Colour.nearest("#ff0000", [{ hex: "nope" }, {}, null, { hex: "#fe0000" }, { hex2: "#ff0000" }], 5);
  assert.strictEqual(odd.length, 1); assert.strictEqual(odd[0].item.hex, "#fe0000");
});

test("nearest caches OKLab on each entry out of sight and notices a changed hex", function () {
  var list = stockList(), before = JSON.stringify(list), keys = Object.keys(list[0]).join(","), frozen, out;
  Colour.nearest("#123456", list, 3);
  assert.strictEqual(JSON.stringify(list), before, "cache must not show up when the list is serialised");
  assert.strictEqual(Object.keys(list[0]).join(","), keys, "cache must not be enumerable");
  assert.ok(Object.getOwnPropertyNames(list[0]).length > Object.keys(list[0]).length, "expected a hidden cache property");
  list[0].hex = "#123456";
  out = Colour.nearest("#123456", list, 1);
  assert.strictEqual(out[0].item, list[0]); assert.strictEqual(out[0].distance, 0);
  frozen = [Object.freeze({ hex: "#101010" }), Object.freeze({ hex: "#f0f0f0" })];
  assert.strictEqual(Colour.nearest("#ffffff", frozen, 1)[0].item, frozen[1]);
  assert.strictEqual(Colour.nearest("#000000", frozen, 1)[0].item, frozen[0]);
});

test("nearest is quick enough to run on every slider move with 200 entries", function () {
  var next = generator(909), list = [], i, start, ms, out;
  for (i = 0; i < 200; i++) list.push({ name: "Colour " + i, hex: randomHex(next) });
  Colour.nearest("#808080", list, 6);
  start = performance.now();
  for (i = 0; i < 500; i++) out = Colour.nearest([next(), next(), next()], list, 6);
  ms = (performance.now() - start) / 500;
  assert.strictEqual(out.length, 6);
  assert.ok(ms < 2, "averaged " + ms.toFixed(3) + " ms a call");
});

/* ---------- CMYK ---------- */

test("cmyk of the primaries, black, white and a grey", function () {
  assert.deepStrictEqual(Colour.cmyk([1, 0, 0]), [0, 1, 1, 0]);
  assert.deepStrictEqual(Colour.cmyk([0, 1, 0]), [1, 0, 1, 0]);
  assert.deepStrictEqual(Colour.cmyk([0, 0, 1]), [1, 1, 0, 0]);
  assert.deepStrictEqual(Colour.cmyk([0, 1, 1]), [1, 0, 0, 0]);
  assert.deepStrictEqual(Colour.cmyk([1, 0, 1]), [0, 1, 0, 0]);
  assert.deepStrictEqual(Colour.cmyk([1, 1, 0]), [0, 0, 1, 0]);
  assert.deepStrictEqual(Colour.cmyk([1, 1, 1]), [0, 0, 0, 0]);
  assert.deepStrictEqual(Colour.cmyk([0, 0, 0]), [0, 0, 0, 1]);
  assert.deepStrictEqual(Colour.cmyk([0.5, 0.5, 0.5]), [0, 0, 0, 0.5]);
  assert.deepStrictEqual(Colour.cmyk([1, 0.5, 0]), [0, 0.5, 1, 0]);
  var c = Colour.cmyk([0.2, 0.4, 0.8]);
  close(c[0], 0.75, 1e-12); close(c[1], 0.5, 1e-12); close(c[2], 0, 1e-12); close(c[3], 0.2, 1e-12);
});

/* ---------- mixer ---------- */

test("mixer checks its inputs and step", function () {
  var two = CMYKW.slice(0, 2);
  assert.throws(function () { Colour.mixer(CMYKW.slice(0, 1), 5); });
  assert.throws(function () { Colour.mixer(CMYKW.concat(CMYKW.slice(0, 2)), 5); });
  assert.throws(function () { Colour.mixer(null, 5); });
  [0, -5, 3, 7, 2.5, 30, 200, "x"].forEach(function (step) {
    assert.throws(function () { Colour.mixer(two, step); }, "step " + step + " should be refused");
  });
  [1, 2, 4, 5, 10, 20, 25, 50, 100].forEach(function (step) {
    assert.strictEqual(Colour.mixer(two, step).size, 100 / step + 1);
  });
  assert.throws(function () { Colour.mixer([{ id: "A", hex: "#123456" }, { id: "B", hex: "blue" }], 5); });
  assert.throws(function () { Colour.mixer(CMYKW, 1); }, "a table of millions of rows should be refused");
});

test("mixer keeps its inputs as given", function () {
  assert.strictEqual(Colour.mixer(CMYKW, 5).inputs, CMYKW);
});

test("pure inputs predict themselves", function () {
  [CMYKW, IDEAL].forEach(function (set) {
    var m = Colour.mixer(set, 5);
    set.forEach(function (input, i) {
      var parts = [0, 0, 0, 0, 0]; parts[i] = 100;
      assert.strictEqual(m.predict(parts), input.hex);
    });
  });
});

test("predict follows the stated blend model", function () {
  var recipes = [[50, 0, 50, 0, 0], [35, 5, 50, 10, 0], [0, 20, 0, 0, 80], [10, 10, 10, 10, 60], [0, 0, 95, 5, 0], [25, 25, 25, 25, 0], [5, 0, 0, 0, 95], [33, 33, 34, 0, 0]];
  [CMYKW, IDEAL].forEach(function (set) {
    var m = Colour.mixer(set, 5);
    recipes.forEach(function (parts) {
      assert.strictEqual(m.predict(parts), Colour.hex(modelRgb(set, parts)), "recipe " + parts.join("/"));
    });
  });
});

test("equal parts of cyan and yellow make a green", function () {
  var m = Colour.mixer(CMYKW, 5), mix = m.predict([50, 0, 50, 0, 0]), rgb = Colour.parse(mix);
  var hue = Colour.toOklch(mix)[2], cyan = Colour.toOklch(CMYKW[0].hex)[2], yellow = Colour.toOklch(CMYKW[2].hex)[2];
  assert.ok(rgb[1] > rgb[0] && rgb[1] > rgb[2], "green channel should be the largest in " + mix);
  assert.ok(hue > yellow && hue < cyan, "hue " + hue + " should lie between yellow " + yellow + " and cyan " + cyan);
});

test("adding white lightens and adding black darkens", function () {
  var m = Colour.mixer(CMYKW, 5);
  function L(parts) { return Colour.toOklab(m.predict(parts))[0]; }
  [0, 1, 2].forEach(function (i) {
    var whiter = [], blacker = [], share, parts;
    for (share = 0; share <= 75; share += 25) {
      parts = [0, 0, 0, 0, 0]; parts[i] = 100 - share; parts[4] = share; whiter.push(L(parts));
      parts = [0, 0, 0, 0, 0]; parts[i] = 100 - share; parts[3] = share; blacker.push(L(parts));
    }
    for (share = 1; share < whiter.length; share++) {
      assert.ok(whiter[share] > whiter[share - 1], CMYKW[i].name + " should get lighter with more white");
      assert.ok(blacker[share] < blacker[share - 1], CMYKW[i].name + " should get darker with more black");
    }
  });
});

test("predict works on the proportions and returns null for unusable parts", function () {
  var m = Colour.mixer(CMYKW, 5);
  assert.strictEqual(m.predict([1, 0, 1, 0, 0]), m.predict([50, 0, 50, 0, 0]));
  assert.strictEqual(m.predict([50, 50]), null);
  assert.strictEqual(m.predict([0, 0, 0, 0, 0]), null);
  assert.strictEqual(m.predict([-5, 105, 0, 0, 0]), null);
  assert.strictEqual(m.predict([NaN, 100, 0, 0, 0]), null);
  assert.strictEqual(m.predict(null), null);
});

test("table size is 10626 for 5 inputs at step 5 and 1771 for 4 inputs", function () {
  assert.strictEqual(Colour.mixer(CMYKW, 5).size, 10626);
  assert.strictEqual(Colour.mixer(CMYKW).size, 10626, "step should default to 5");
  assert.strictEqual(Colour.mixer(CMYKW.slice(0, 4), 5).size, 1771);
  assert.strictEqual(Colour.mixer(CMYKW.slice(0, 3), 25).size, 15);
  assert.strictEqual(Colour.mixer(CMYKW.slice(0, 3), 100).size, 3);
  assert.strictEqual(Colour.mixer(CMYKW.concat([{ id: "O", name: "Orange", hex: "#f2681c" }]), 10).size, 3003);
  assert.strictEqual(Colour.mixer(CMYKW, 5).size, compositions(5, 20).length);
});

test("nearest of an input colour is 100% of that input", function () {
  [CMYKW, IDEAL].forEach(function (set) {
    var m = Colour.mixer(set, 5);
    set.forEach(function (input, i) {
      var want = [0, 0, 0, 0, 0], got = m.nearest(input.hex);
      want[i] = 100;
      assert.deepStrictEqual(got.parts, want, "recipe for " + input.name);
      assert.strictEqual(got.hex, input.hex);
      assert.strictEqual(got.distance, 0);
    });
  });
});

test("nearest returns whole steps that add up to 100, with the matching hex and distance", function () {
  var m = Colour.mixer(CMYKW, 5), next = generator(1234), i, j, target, got, sum;
  for (i = 0; i < 50; i++) {
    target = randomHex(next); got = m.nearest(target); sum = 0;
    assert.deepStrictEqual(Object.keys(got), ["parts", "hex", "distance"]);
    assert.ok(Array.isArray(got.parts) && got.parts.length === 5);
    for (j = 0; j < 5; j++) { assert.strictEqual(got.parts[j] % 5, 0); assert.ok(got.parts[j] >= 0); sum += got.parts[j]; }
    assert.strictEqual(sum, 100);
    assert.strictEqual(got.hex, m.predict(got.parts));
    assert.strictEqual(got.distance, Colour.distance(target, got.hex));
    assert.deepStrictEqual(m.nearest(Colour.parse(target)), got, "hex and [r,g,b] targets should agree");
  }
  assert.strictEqual(m.nearest("not a colour"), null);
  assert.deepStrictEqual(m.nearest(m.predict([50, 0, 50, 0, 0])).parts, [50, 0, 50, 0, 0]);
});

test("nearest agrees with an exhaustive search, simpler-recipe rule included", function () {
  var m = Colour.mixer(CMYKW, 5), next = generator(55), rows = compositions(5, 20), labs = [], counts = [], index = {};
  var targets = ["#ffffff", "#000000", "#808080", "#f4b6c2", "#7a3fa0", "#2a9d52", "#02268a", "#3f6113", "#49b005", "#343294"], t, i, tl, d, best, got, at, limit;
  rows.forEach(function (units, r) {
    var parts = units.map(function (u) { return u * 5; }), n = nonZero(parts), only = parts.indexOf(100);
    labs.push(n === 1 ? Colour.toOklab(CMYKW[only].hex) : Colour.toOklab(modelRgb(CMYKW, parts)));
    counts.push(n); index[parts.join(",")] = r;
  });
  for (i = 0; i < 24; i++) targets.push(randomHex(next));
  for (t = 0; t < targets.length; t++) {
    tl = Colour.toOklab(targets[t]); d = []; best = Infinity;
    for (i = 0; i < labs.length; i++) { d.push(labDistance(labs[i], tl)); if (d[i] < best) best = d[i]; }
    got = m.nearest(targets[t]); at = index[got.parts.join(",")];
    assert.ok(at !== undefined, "recipe not in the table for " + targets[t]);
    assert.ok(d[at] <= best + 0.25 + 1e-3, targets[t] + ": chosen recipe is " + d[at] + " away, best is " + best);
    limit = best + 0.25 - 1e-3;
    for (i = 0; i < labs.length; i++) {
      if (d[i] > limit) continue;
      assert.ok(counts[i] >= counts[at], targets[t] + ": a simpler recipe was within reach");
      if (counts[i] === counts[at]) assert.ok(d[i] >= d[at] - 1e-3, targets[t] + ": a nearer recipe of the same size was passed over");
    }
  }
});

test("nearest prefers a simpler recipe that is within 0.25 of the best", function () {
  /* Two almost identical oranges: an even three-way blend is the exact answer, but white with
     either orange alone is within 0.25 of it and easier to print. */
  var inputs = [{ id: "W", hex: "#ffffff" }, { id: "A", hex: "#c05a28" }, { id: "B", hex: "#c25926" }];
  var m = Colour.mixer(inputs, 5), exact = [50, 25, 25], target = m.predict(exact), got = m.nearest(target);
  var tl = Colour.toOklab(target), dExact = labDistance(Colour.toOklab(modelRgb(inputs, exact)), tl), dGot = labDistance(Colour.toOklab(modelRgb(inputs, got.parts)), tl);
  assert.deepStrictEqual(got.parts, [50, 50, 0]);
  assert.strictEqual(nonZero(got.parts), 2);
  assert.ok(dExact < dGot - 0.05, "the three-way blend (" + dExact + ") should be the nearer one (chosen: " + dGot + ")");
  assert.ok(dGot <= dExact + 0.25, "the chosen recipe should be within 0.25 of the best");
  assert.ok(got.distance < 0.5);
});

test("nearest keeps the fuller recipe when no simpler one is within 0.25", function () {
  var inputs = [{ id: "W", hex: "#ffffff" }, { id: "A", hex: "#3c78c8" }, { id: "B", hex: "#4074c4" }];
  var m = Colour.mixer(inputs, 5), target = m.predict([50, 25, 25]), got = m.nearest(target);
  assert.strictEqual(nonZero(got.parts), 3);
  assert.strictEqual(got.parts[0], 50);
  assert.strictEqual(got.hex, target);
});

test("nearest averages under 20 ms over 50 targets, table build included", function () {
  var m = Colour.mixer(CMYKW, 5), next = generator(8), targets = [], i, start, withBuild;
  for (i = 0; i < 50; i++) targets.push([next(), next(), next()]);
  start = performance.now();
  for (i = 0; i < 50; i++) m.nearest(targets[i]);
  withBuild = (performance.now() - start) / 50;
  start = performance.now();
  for (i = 0; i < 50; i++) m.nearest(targets[i]);
  scanMs = (performance.now() - start) / 50;
  assert.ok(withBuild < 20, "averaged " + withBuild.toFixed(3) + " ms with the table build");
  assert.ok(scanMs < 5, "a scan averaged " + scanMs.toFixed(3) + " ms");
});

test("code writes ids with two-digit percentages, and 100 in full", function () {
  var m = Colour.mixer(CMYKW, 5);
  assert.strictEqual(m.code([35, 5, 50, 10, 0]), "C35 M05 Y50 K10 W00");
  assert.strictEqual(m.code([100, 0, 0, 0, 0]), "C100 M00 Y00 K00 W00");
  assert.strictEqual(m.code([0, 0, 0, 0, 100]), "C00 M00 Y00 K00 W100");
  assert.strictEqual(m.code([20, 20, 20, 20, 20]), "C20 M20 Y20 K20 W20");
  assert.ok(/^C\d{2,3} M\d{2,3} Y\d{2,3} K\d{2,3} W\d{2,3}$/.test(m.code(m.nearest("#7a3fa0").parts)));
  assert.strictEqual(Colour.mixer([{ id: "W", hex: "#ffffff" }, { id: "Bk", hex: "#000000" }], 10).code([90, 10]), "W90 Bk10");
});

/* ---------- loading ---------- */

test("the browser build attaches window.Colour", function () {
  var id = require.resolve("../src/colour.js"), again;
  assert.strictEqual(typeof globalThis.Colour, "undefined", "nothing should be attached globally under Node");
  delete require.cache[id];
  globalThis.window = {};
  try {
    again = require("../src/colour.js");
    assert.strictEqual(globalThis.window.Colour, again);
    ["parse", "hex", "toOklab", "fromOklab", "toOklch", "fromOklch", "maxChroma", "distance", "closeness", "nearest", "cmyk", "mixer"].forEach(function (name) {
      assert.strictEqual(typeof globalThis.window.Colour[name], "function", name + " missing");
    });
  } finally {
    delete globalThis.window;
  }
});

/* ---------- added after the independent check ---------- */

test("values that are not numbers are refused, not turned into colours", function () {
  assert.strictEqual(Colour.toOklab([NaN, 0, 0]), null);
  assert.strictEqual(Colour.toOklab([Infinity, 0, 0]), null);
  assert.deepStrictEqual(Colour.nearest([NaN, 0, 0], [{ hex: "#ff0000" }], 2), []);
  assert.strictEqual(Colour.fromOklab(null), null);
  assert.strictEqual(Colour.fromOklab(undefined), null);
  assert.strictEqual(Colour.fromOklab([0.5]), null);
  var grey = Colour.fromOklch(0.5, 0, Infinity);
  assert.ok(grey.inGamut, "a grey has no hue, so an unusable hue must not matter");
  close(grey.rgb[0], grey.rgb[2], 1e-9); assert.ok(grey.rgb[0] > 0.3);
  assert.ok(Colour.maxChroma(0.6, Infinity) > 0.05);
  close(Colour.maxChroma(0.6, Infinity), Colour.maxChroma(0.6, 0), 1e-12);
  var m = Colour.mixer(CMYKW, 5);
  assert.strictEqual(m.nearest([NaN, 0, 0]), null);
  assert.strictEqual(m.match([NaN, 0, 0], 1), null);
  assert.strictEqual(m.predict([1e308, 1e308, 0, 0, 0]), null);
  assert.strictEqual(Colour.mixer([{ name: "teal", hex: "#088" }, { hex: "#fff" }, { id: 7, hex: "#000" }, { id: "", hex: "#f00" }], 25).code([25, 25, 25, 25]), "T25 ?25 725 ?25");
});

test("maxChroma is not overstated next to black", function () {
  assert.ok(Colour.maxChroma(0.001, 80) < 4e-4, "got " + Colour.maxChroma(0.001, 80));
});

test("match: finer doses are never worse than the table and still add up to 100", function () {
  var m = Colour.mixer(CMYKW, 5), next = generator(77), i, j, t, a, b, sum, better = 0;
  for (i = 0; i < 60; i++) {
    t = randomHex(next); a = m.match(t); b = m.match(t, 1); sum = 0;
    for (j = 0; j < 5; j++) { assert.strictEqual(a.parts[j] % 5, 0); assert.strictEqual(b.parts[j] % 1, 0); assert.ok(b.parts[j] >= 0); sum += b.parts[j]; }
    assert.strictEqual(sum, 100, t);
    assert.strictEqual(b.hex, m.predict(b.parts));
    assert.ok(b.distance <= a.distance + 0.5, t + ": fine " + b.distance + " against table " + a.distance);
    if (b.distance < a.distance - 0.5) better++;
    assert.deepStrictEqual(m.match(t, 5), a, "a dose as large as the step changes nothing");
    assert.deepStrictEqual(m.match(t, 3), a, "a dose that does not divide the step is ignored");
  }
  assert.ok(better >= 15, "finer doses should help many colours, helped " + better);
  assert.strictEqual(m.match("not a colour"), null);
});

test("match: a screen's pure black and white count as the black and white filaments", function () {
  var m = Colour.mixer(CMYKW, 5), k = m.match("#000000", 1), w = m.match("#ffffff", 1);
  assert.deepStrictEqual(k.parts, [0, 0, 0, 100, 0]);
  assert.deepStrictEqual(w.parts, [0, 0, 0, 0, 100]);
  assert.strictEqual(Colour.closeness(k.distance), "very close");
  assert.strictEqual(Colour.closeness(w.distance), "very close");
  assert.ok(m.nearest("#000000").distance > 10, "the plain table search still reports the true distance");
});

test("strength changes how hard a filament tints, and never its own colour", function () {
  var weak = CMYKW.map(function (c, i) { return { id: c.id, name: c.name, hex: c.hex, strength: i === 3 ? 0.25 : 1 }; });
  var a = Colour.mixer(CMYKW, 5), b = Colour.mixer(weak, 5);
  assert.strictEqual(b.predict([0, 0, 0, 100, 0]), a.predict([0, 0, 0, 100, 0]));
  assert.ok(Colour.toOklab(b.predict([0, 0, 0, 5, 95]))[0] > Colour.toOklab(a.predict([0, 0, 0, 5, 95]))[0] + 0.03, "a weaker black darkens white less");
  var odd = CMYKW.map(function (c) { return { id: c.id, hex: c.hex, strength: -1 }; });
  assert.strictEqual(Colour.mixer(odd, 5).predict([50, 50, 0, 0, 0]), a.predict([50, 50, 0, 0, 0]), "an unusable strength counts as 1");
});

/* ---------- summary ---------- */

failures.forEach(function (f) { console.error("FAIL " + f); });
console.log("colour.test.js: " + passed + " passed, " + failures.length + " failed" +
  (scanMs === null ? "" : "; mixer.nearest averaged " + scanMs.toFixed(3) + " ms over 50 targets (5 inputs, step 5, 10626 recipes)"));
if (failures.length) process.exitCode = 1;
