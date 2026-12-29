/* PrintGL: a small WebGL renderer that draws 3D printed parts. Studio lighting, layer lines that
   catch the light, cast shadows, a reflective build plate, a part growing layer by layer with its
   infill showing, and a shader for each filament finish (silk, metallic, translucent, glow and so on).
   The example models are generated in code. No dependencies and no image files. */
(function () {
  "use strict";
  var TAU = Math.PI * 2;

  /* ---------- vectors and matrices ---------- */

  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function norm(a) { var l = Math.sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function persp(f, asp, n, fr) { var t = 1 / Math.tan(f / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (fr + n) / (n - fr), -1, 0, 0, 2 * fr * n / (n - fr), 0]; }
  function look(e, c) {
    var z = norm([e[0] - c[0], e[1] - c[1], e[2] - c[2]]), x = norm(cross([0, 0, 1], z)), y = cross(z, x);
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1];
  }
  function mul(a, b) { var o = new Float32Array(16); for (var c = 0; c < 4; c++) for (var r = 0; r < 4; r++) { var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
  function hex(s) { var m = /^#?([0-9a-f]{6})$/i.exec(String(s || "").trim()); if (!m) return [1, 0.29, 0.07]; var n = parseInt(m[1], 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }

  /* ---------- mesh building. Every face is wound anticlockwise seen from outside. ---------- */

  function tri(o, a, b, c) { o.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); }
  function quad(o, a, b, c, d) { tri(o, a, b, c); tri(o, a, c, d); }
  // Everything added since the last mark is drawn in colour slot `slot` (for parts made of several colours).
  function mark(o, groups, slot) { var start = groups.length ? groups[groups.length - 1].end : 0, end = o.length / 3; if (end > start) groups.push({ start: start, end: end, slot: slot }); }

  // Spin a profile of [radius, height] points round the vertical axis.
  // The profile runs from the axis outwards along the bottom, up the outside and back to the axis
  // (or, for a ring or a hollow shape, round a closed loop in the same direction).
  function revolve(o, profile, seg, opt) {
    opt = opt || {};
    var cx = opt.cx || 0, cy = opt.cy || 0, rings = [], i, j;
    for (j = 0; j < profile.length; j++) {
      var r = profile[j][0], z = profile[j][1], ring = [];
      for (i = 0; i < seg; i++) {
        var a = i / seg * TAU, m = r > 0 && opt.scale ? opt.scale(a, z) : 1, ang = a + (opt.twist ? opt.twist(z) : 0);
        ring.push([cx + r * m * Math.cos(ang), cy + r * m * Math.sin(ang), z]);
      }
      rings.push(ring);
    }
    for (j = 0; j + 1 < profile.length; j++) {
      var r0 = profile[j][0], r1 = profile[j + 1][0];
      if (r0 <= 0 && r1 <= 0) continue;
      for (i = 0; i < seg; i++) {
        var k = (i + 1) % seg, p = rings[j][i], q = rings[j][k], s = rings[j + 1][k], t = rings[j + 1][i];
        if (r0 <= 0) tri(o, p, s, t); else if (r1 <= 0) tri(o, p, q, s); else quad(o, p, q, s, t);
      }
    }
  }

  // Extrude a flat outline between two heights. With an inner outline (same point count) it makes a ring.
  function prism(o, outer, inner, z0, z1) {
    var n = outer.length, i, k, cx = 0, cy = 0;
    if (!inner) for (i = 0; i < n; i++) { cx += outer[i][0] / n; cy += outer[i][1] / n; }
    for (i = 0; i < n; i++) {
      k = (i + 1) % n;
      var a = outer[i], b = outer[k];
      quad(o, [a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]);
      if (inner) {
        var c = inner[i], d = inner[k];
        quad(o, [d[0], d[1], z0], [c[0], c[1], z0], [c[0], c[1], z1], [d[0], d[1], z1]);
        quad(o, [a[0], a[1], z1], [b[0], b[1], z1], [d[0], d[1], z1], [c[0], c[1], z1]);
        quad(o, [b[0], b[1], z0], [a[0], a[1], z0], [c[0], c[1], z0], [d[0], d[1], z0]);
      } else {
        tri(o, [cx, cy, z1], [a[0], a[1], z1], [b[0], b[1], z1]);
        tri(o, [cx, cy, z0], [b[0], b[1], z0], [a[0], a[1], z0]);
      }
    }
  }

  // An upright plate: a convex outline of [radius, height] points (anticlockwise), given thickness, standing at an angle round the axis.
  function plate(o, poly, th, ang) {
    var c = Math.cos(ang), s = Math.sin(ang), h = th / 2, n = poly.length, i;
    function P(rz, side) { return [rz[0] * c - side * h * s, rz[0] * s + side * h * c, rz[1]]; }
    for (i = 1; i + 1 < n; i++) { tri(o, P(poly[0], -1), P(poly[i], -1), P(poly[i + 1], -1)); tri(o, P(poly[0], 1), P(poly[i + 1], 1), P(poly[i], 1)); }
    for (i = 0; i < n; i++) { var a = poly[i], b = poly[(i + 1) % n]; quad(o, P(a, -1), P(a, 1), P(b, 1), P(b, -1)); }
  }

  function torus(o, R, r, zc, seg, m) {
    var prof = [], k;
    for (k = 0; k <= m; k++) { var a = -Math.PI / 2 + k / m * TAU; prof.push([R + r * Math.cos(a), zc + r * Math.sin(a)]); }
    revolve(o, prof, seg);
  }

  function ball(o, r, zc, seg, m, cx, cy) {
    var prof = [[0, zc - r]], k;
    for (k = 1; k < m; k++) { var a = -Math.PI / 2 + k / m * Math.PI; prof.push([r * Math.cos(a), zc + r * Math.sin(a)]); }
    prof.push([0, zc + r]);
    revolve(o, prof, seg, { cx: cx || 0, cy: cy || 0 });
  }

  function circle(cx, cy, r, n) { var p = []; for (var i = 0; i < n; i++) { var a = i / n * TAU; p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return p; }

  function roundRect(cx, cy, w, h, r, k) {
    var p = [], hw = w / 2 - r, hh = h / 2 - r;
    [[hw, hh], [-hw, hh], [-hw, -hh], [hw, -hh]].forEach(function (c, q) {
      for (var s = 0; s <= k; s++) { var a = (q + s / k) * Math.PI / 2; p.push([cx + c[0] + r * Math.cos(a), cy + c[1] + r * Math.sin(a)]); }
    });
    return p;
  }

  /* ---------- example models (millimetres, z up, sitting on z = 0) ---------- */

  function vase() {
    var o = [], H = 72, rows = 60, wall = 1.8, floor = 2.2, prof = [[0, 0]], j, t;
    function R(t) { return 10 + 13 * Math.sin(Math.PI * (0.08 + 0.92 * Math.pow(t, 0.85))) - 2 * t + 4 * Math.pow(Math.max(0, t - 0.86) / 0.14, 2); }
    for (j = 0; j <= rows; j++) { t = j / rows; prof.push([R(t), t * H]); }
    for (j = rows; j >= 2; j--) { t = j / rows; prof.push([R(t) - wall, t * H]); }
    prof.push([R(2 / rows) - wall, floor], [0, floor]);
    revolve(o, prof, 112, { scale: function (a) { return 1 + 0.075 * Math.cos(7 * a); }, twist: function (z) { return 1.3 * z / H; } });
    return o;
  }

  function gear(o, cx, cy, teeth, pitch, phase, h) {
    var tau = TAU / teeth, root = pitch - 2.7, tip = pitch + 2.7, ang = [], outer = [], t;
    for (t = 0; t < teeth; t++) [[-0.5, root], [-0.3, root], [-0.15, tip], [0.15, tip], [0.3, root]].forEach(function (s) {
      var a = phase + (t + s[0]) * tau; ang.push(a); outer.push([cx + s[1] * Math.cos(a), cy + s[1] * Math.sin(a)]);
    });
    function at(r) { return ang.map(function (a) { return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }); }
    var bore = at(3.2);
    prism(o, outer, bore, 0, h);
    prism(o, at(Math.min(pitch * 0.42, 10)), bore, h, h + 4.5);
  }

  function gears() {
    var o = [];
    gear(o, -15, 0, 18, 27, 0, 8);
    gear(o, 27, 0, 10, 15, Math.PI + TAU / 20, 8);
    return o;
  }

  function enclosure() {
    var o = [], W = 76, D = 50, r = 7, w = 2.4, H = 30, k = 8, y0 = 30, ly = -30;
    prism(o, roundRect(0, y0, W, D, r, k), null, 0, w);
    prism(o, roundRect(0, y0, W, D, r, k), roundRect(0, y0, W - 2 * w, D - 2 * w, r - w, k), w, H);
    [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(function (s) {
      var x = s[0] * (W / 2 - w - 4.2), y = y0 + s[1] * (D / 2 - w - 4.2);
      prism(o, circle(x, y, 3.6, 20), circle(x, y, 1.5, 20), w, H - 4);
    });
    prism(o, roundRect(0, ly, W, D, r, k), null, 0, w);
    prism(o, roundRect(0, ly, W - 2 * w - 0.6, D - 2 * w - 0.6, r - w - 0.3, k), roundRect(0, ly, W - 2 * w - 4, D - 2 * w - 4, r - w - 2, k), w, w + 2.6);
    return o;
  }

  function terrain() {
    var o = [], n = 60, S = 84, c = S / n, hs = new Float32Array(n * n), i, j, h2 = S / 2;
    function f(x, y) {
      var m = Math.exp(-(Math.pow(x - 0.36, 2) + Math.pow(y - 0.6, 2)) / 0.05) * 0.95
        + Math.exp(-(Math.pow(x - 0.72, 2) + Math.pow(y - 0.3, 2)) / 0.035) * 0.6
        + 0.1 * Math.sin(x * 9 + 1.3) * Math.cos(y * 7) + 0.06 * Math.sin((x + y) * 17) + 0.05 * Math.cos((x - y) * 23 + 0.7);
      return Math.max(0, m + 0.12);
    }
    for (j = 0; j < n; j++) for (i = 0; i < n; i++) hs[j * n + i] = 3 + Math.round(f((i + 0.5) / n, (j + 0.5) / n) * 30 / 1.5) * 1.5;
    function Hh(i, j) { return i < 0 || j < 0 || i >= n || j >= n ? 0 : hs[j * n + i]; }
    for (j = 0; j < n; j++) for (i = 0; i < n; i++) {
      var x0 = -h2 + i * c, x1 = x0 + c, y0 = -h2 + j * c, y1 = y0 + c, h = hs[j * n + i];
      quad(o, [x0, y0, h], [x1, y0, h], [x1, y1, h], [x0, y1, h]);
    }
    for (j = 0; j < n; j++) for (i = -1; i < n; i++) {
      var A = Hh(i, j), B = Hh(i + 1, j), x = -h2 + (i + 1) * c, ya = -h2 + j * c, yb = ya + c;
      if (A > B) quad(o, [x, ya, B], [x, yb, B], [x, yb, A], [x, ya, A]);
      else if (B > A) quad(o, [x, yb, A], [x, ya, A], [x, ya, B], [x, yb, B]);
    }
    for (j = -1; j < n; j++) for (i = 0; i < n; i++) {
      var A2 = Hh(i, j), B2 = Hh(i, j + 1), y = -h2 + (j + 1) * c, xa = -h2 + i * c, xb = xa + c;
      if (A2 > B2) quad(o, [xb, y, B2], [xa, y, B2], [xa, y, A2], [xb, y, A2]);
      else if (B2 > A2) quad(o, [xa, y, A2], [xb, y, A2], [xb, y, B2], [xa, y, B2]);
    }
    quad(o, [-h2, -h2, 0], [-h2, h2, 0], [h2, h2, 0], [h2, -h2, 0]);
    return o;
  }

  function knot() {
    var o = [], M = 280, m = 18, sc = 9, r = 4.3, zc = 3.2 + sc + r - 0.9, rings = [], i, k;
    function K(u) { var q = 2 + Math.cos(3 * u); return [sc * q * Math.cos(2 * u), sc * q * Math.sin(2 * u), zc + sc * Math.sin(3 * u)]; }
    for (i = 0; i < M; i++) {
      var u = i / M * TAU, p = K(u), pa = K(u + 1e-3), pb = K(u - 1e-3);
      var T = norm([pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]]), B1 = norm(cross(T, [0, 0, 1])), B2 = cross(T, B1), ring = [];
      for (k = 0; k < m; k++) {
        var ph = k / m * TAU, cs = Math.cos(ph) * r, sn = Math.sin(ph) * r;
        ring.push([p[0] + cs * B1[0] + sn * B2[0], p[1] + cs * B1[1] + sn * B2[1], p[2] + cs * B1[2] + sn * B2[2]]);
      }
      rings.push(ring);
    }
    for (i = 0; i < M; i++) for (k = 0; k < m; k++) {
      var i2 = (i + 1) % M, k2 = (k + 1) % m;
      quad(o, rings[i][k], rings[i][k2], rings[i2][k2], rings[i2][k]);
    }
    revolve(o, [[0, 0], [30, 0], [31, 1], [31, 2.2], [30, 3.2], [0, 3.2]], 72);
    return o;
  }

  function spacers() {
    var o = [], nx = 4, ny = 3, gap = 17, x, y, i;
    for (y = 0; y < ny; y++) for (x = 0; x < nx; x++) {
      var cx = (x - (nx - 1) / 2) * gap, cy = (y - (ny - 1) / 2) * gap, hexo = [];
      for (i = 0; i < 24; i++) { var a = i / 24 * TAU, rr = 6 / Math.cos((a % (Math.PI / 3)) - Math.PI / 6); hexo.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]); }
      prism(o, hexo, circle(cx, cy, 2.4, 24), 0, 11);
    }
    return o;
  }

  function knob() {
    var o = [];
    revolve(o, [[0, 0], [16, 0], [16.6, 0.8], [16.6, 3.4], [13.4, 5], [13.2, 6.4], [12.5, 15.6], [12.2, 16.6], [11.2, 17.6], [0, 17.6]], 160,
      { scale: function (a, z) { return z > 6 && z < 16 ? 1 + 0.045 * Math.cos(20 * a) : 1; } });
    return o;
  }

  // A ring stack: a base and post with five rings and a ball on top, each in its own colour.
  function rings() {
    var o = [], g = [], R = [19.5, 17.2, 14.9, 12.6, 10.3], r = [6.4, 5.8, 5.2, 4.6, 4.0], z = 5.8, i;
    revolve(o, [[0, 0], [25, 0], [27, 1.6], [27, 4.2], [25.4, 5.8], [0, 5.8]], 72);
    revolve(o, [[0, 5.8], [5, 5.8], [3.6, 62], [0, 62]], 40);
    mark(o, g, 0);
    for (i = 0; i < 5; i++) { torus(o, R[i], r[i], z + r[i], 64, 22); mark(o, g, i + 1); z += 2 * r[i] - 0.7; }
    ball(o, 6.2, z + 5.2, 40, 18); mark(o, g, 6);
    return { pos: o, groups: g };
  }

  // A model rocket standing on three fins: body, nose, fins and a porthole in four colours.
  function rocket() {
    var o = [], g = [], i;
    revolve(o, [[0, 8], [7, 8], [9.5, 14], [11.2, 22], [11.8, 31], [11.5, 39], [10.4, 46.5], [8.6, 53], [0, 53]], 64);
    mark(o, g, 0);
    revolve(o, [[0, 53], [8.6, 53], [6.7, 59.5], [4.5, 65], [2.3, 69.4], [0.9, 71.4], [0, 72]], 64);
    mark(o, g, 1);
    for (i = 0; i < 3; i++) plate(o, [[9, 10], [21, 0], [21, 7], [11, 27]], 3, i / 3 * TAU + 0.5);
    revolve(o, [[0, 3], [5.2, 3], [6.4, 8.6], [0, 8.6]], 40);
    mark(o, g, 2);
    ball(o, 3.7, 37, 28, 14, 10.4 * Math.cos(-1.07), 10.4 * Math.sin(-1.07));
    mark(o, g, 3);
    return { pos: o, groups: g };
  }

  // A soft concertina boot: the kind of part that is printed in flexible filament.
  function bellows() {
    var o = [], N = 5, p = 8.4, c0 = 5, H = N * p + 2 * c0, wall = 1.7, steps = N * 14, zs = [0, c0 * 0.5], out = [], inn = [], i;
    function Rz(z) { if (z < c0 || z > H - c0) return 15; return 18.2 - 3.2 * Math.cos(TAU * (z - c0) / p); }
    for (i = 0; i <= steps; i++) zs.push(c0 + i / steps * N * p);
    zs.push(H - c0 * 0.5, H);
    zs.forEach(function (z) { out.push([Rz(z), z]); });
    for (i = zs.length - 1; i >= 0; i--) inn.push([Rz(zs[i]) - wall, zs[i]]);
    var prof = out.concat(inn); prof.push(out[0]);
    revolve(o, prof, 80);
    return o;
  }

  // A thin, open lampshade with a twisted ripple: shows off translucent filament.
  function shade() {
    var o = [], H = 58, rows = 46, wall = 1.5, out = [], inn = [], j, t;
    function R(t) { return 13 + 19 * Math.pow(Math.sin(Math.PI * (0.12 + 0.8 * t)), 1.3) - 3 * t; }
    for (j = 0; j <= rows; j++) { t = j / rows; out.push([R(t), t * H]); }
    for (j = rows; j >= 0; j--) { t = j / rows; inn.push([R(t) - wall, t * H]); }
    var prof = out.concat(inn); prof.push(out[0]);
    revolve(o, prof, 128, { scale: function (a) { return 1 + 0.045 * Math.cos(16 * a); }, twist: function (z) { return 0.9 * z / H; } });
    return o;
  }

  function nozzleTip() { var o = []; revolve(o, [[0, 0], [0.18, 0], [0.95, 0.9], [0.95, 1.5], [0, 1.5]], 6); return o; }
  function nozzleBody() {
    var o = [], prof = [[0, 3.5]], f;
    prism(o, [[-1.5, -0.95], [1.1, -0.95], [1.1, 0.95], [-1.5, 0.95]], null, 1.5, 2.8);
    revolve(o, [[0, 2.8], [0.3, 2.8], [0.3, 3.5], [0, 3.5]], 16);
    for (f = 0; f < 6; f++) { var z = 3.5 + f * 0.66; prof.push([1.15, z], [1.15, z + 0.36], [0.7, z + 0.36], [0.7, z + 0.66]); }
    prof.push([0, 3.5 + 6 * 0.66]);
    revolve(o, prof, 28);
    return o;
  }
  function unitBox() { var o = []; prism(o, [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], null, -0.5, 0.5); return o; }

  /* ---------- normals, bounds, layer samples ---------- */

  function finish(arr, creaseDeg) {
    var pos = arr instanceof Float32Array ? arr : new Float32Array(arr), n = pos.length / 9, fn = new Float32Array(n * 3), nrm = new Float32Array(pos.length), i, k;
    var min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (i = 0; i < n; i++) {
      var o = i * 9, ux = pos[o + 3] - pos[o], uy = pos[o + 4] - pos[o + 1], uz = pos[o + 5] - pos[o + 2], vx = pos[o + 6] - pos[o], vy = pos[o + 7] - pos[o + 1], vz = pos[o + 8] - pos[o + 2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      fn[i * 3] = nx / l; fn[i * 3 + 1] = ny / l; fn[i * 3 + 2] = nz / l;
      for (k = 0; k < 9; k++) { var val = pos[o + k], d = k % 3; if (val < min[d]) min[d] = val; if (val > max[d]) max[d] = val; }
    }
    if (!creaseDeg) {
      for (i = 0; i < n; i++) for (k = 0; k < 3; k++) { nrm[i * 9 + k * 3] = fn[i * 3]; nrm[i * 9 + k * 3 + 1] = fn[i * 3 + 1]; nrm[i * 9 + k * 3 + 2] = fn[i * 3 + 2]; }
    } else {
      // Weld matching corners, then average the faces round each corner that lie within the crease angle.
      var ids = new Map(), vid = new Int32Array(n * 3), lists = [], cosC = Math.cos(creaseDeg * Math.PI / 180);
      for (i = 0; i < n * 3; i++) {
        var k1 = Math.round(pos[i * 3] * 1000) * 4194304 + Math.round(pos[i * 3 + 1] * 1000), k2 = Math.round(pos[i * 3 + 2] * 1000), sub = ids.get(k1), id;
        if (!sub) { sub = new Map(); ids.set(k1, sub); }
        id = sub.get(k2);
        if (id === undefined) { id = lists.length; sub.set(k2, id); lists.push([]); }
        vid[i] = id; lists[id].push((i / 3) | 0);
      }
      for (i = 0; i < n * 3; i++) {
        var f = (i / 3) | 0, L = lists[vid[i]], ax = fn[f * 3], ay = fn[f * 3 + 1], az = fn[f * 3 + 2], sx = 0, sy = 0, sz = 0;
        for (k = 0; k < L.length; k++) { var g = L[k] * 3; if (ax * fn[g] + ay * fn[g + 1] + az * fn[g + 2] >= cosC) { sx += fn[g]; sy += fn[g + 1]; sz += fn[g + 2]; } }
        var sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
        nrm[i * 3] = sx / sl; nrm[i * 3 + 1] = sy / sl; nrm[i * 3 + 2] = sz / sl;
      }
    }
    var size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    return { pos: pos, nrm: nrm, min: min, max: max, size: size, tris: n, groups: null, radius: Math.max(1e-6, Math.sqrt(size[0] * size[0] + size[1] * size[1] + size[2] * size[2]) / 2) };
  }

  // For each of K heights, a ring of points where the surface crosses that height: the path the nozzle follows.
  function layerPaths(mesh, K) {
    if (mesh.paths) return mesh.paths;
    var pos = mesh.pos, z0 = mesh.min[2], H = mesh.size[2] || 1, buckets = [], counts = new Int32Array(K), seed = 7, i, s, CAP = 56;
    for (s = 0; s < K; s++) buckets.push([]);
    for (i = 0; i < pos.length; i += 9) {
      var lo = Math.min(pos[i + 2], pos[i + 5], pos[i + 8]), hi = Math.max(pos[i + 2], pos[i + 5], pos[i + 8]);
      var s0 = Math.max(0, Math.ceil((lo - z0) / H * K - 0.5)), s1 = Math.min(K - 1, Math.floor((hi - z0) / H * K - 0.5));
      for (s = s0; s <= s1; s++) {
        var z = z0 + (s + 0.5) / K * H, px = 0, py = 0, hits = 0;
        for (var e = 0; e < 3; e++) {
          var a = i + e * 3, b = i + ((e + 1) % 3) * 3, za = pos[a + 2], zb = pos[b + 2];
          if ((za < z) !== (zb < z)) { var t = (z - za) / (zb - za); px += pos[a] + (pos[b] - pos[a]) * t; py += pos[a + 1] + (pos[b + 1] - pos[a + 1]) * t; hits++; }
        }
        if (hits < 2) continue;
        var pt = [px / hits, py / hits], c = counts[s]++;
        if (c < CAP) buckets[s].push(pt);
        else { seed = (seed * 1664525 + 1013904223) >>> 0; var r = seed % (c + 1); if (r < CAP) buckets[s][r] = pt; }
      }
    }
    buckets.forEach(function (b) {
      var cx = 0, cy = 0; b.forEach(function (p) { cx += p[0] / b.length; cy += p[1] / b.length; });
      b.sort(function (p, q) { return Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(q[1] - cy, q[0] - cx); });
    });
    mesh.paths = buckets;
    return buckets;
  }

  // Where the nozzle is at print progress `frac` (0..1) and time `t` in seconds.
  function nozzleAt(mesh, frac, t) {
    var K = 72, paths = layerPaths(mesh, K), s = Math.max(0, Math.min(K - 1, Math.floor(frac * K)));
    while (s > 0 && !paths[s].length) s--;
    var b = paths[s];
    if (!b.length) return [(mesh.min[0] + mesh.max[0]) / 2, (mesh.min[1] + mesh.max[1]) / 2];
    var u = (t * 16) % b.length, i0 = Math.floor(u), i1 = (i0 + 1) % b.length, f = u - i0;
    return [b[i0][0] + (b[i1][0] - b[i0][0]) * f, b[i0][1] + (b[i1][1] - b[i0][1]) * f];
  }

  var builders = {
    vase: [vase, 40, { pitch: 0.3, dist: 3.5, yaw: -0.5 }],
    gears: [gears, 28, { pitch: 0.72, dist: 3.1, yaw: -0.35 }],
    enclosure: [enclosure, 28, { pitch: 0.62, dist: 3.1, yaw: -0.75 }],
    terrain: [terrain, 0, { pitch: 0.6, dist: 3.3, yaw: -0.6 }],
    knot: [knot, 50, { pitch: 0.5, dist: 3.2, yaw: -0.4 }],
    spacers: [spacers, 28, { pitch: 0.66, dist: 3.1, yaw: -0.5 }],
    knob: [knob, 32, { pitch: 0.52, dist: 3.4, yaw: -0.4 }],
    rings: [rings, 40, { pitch: 0.4, dist: 3.3, yaw: -0.5 }],
    rocket: [rocket, 35, { pitch: 0.3, dist: 3.4, yaw: -0.6 }],
    bellows: [bellows, 40, { pitch: 0.36, dist: 3.4, yaw: -0.5 }],
    shade: [shade, 40, { pitch: 0.36, dist: 3.4, yaw: -0.5 }],
  }, built = {};
  function model(name) {
    if (!built[name]) {
      var b = builders[name] || builders.vase, raw = b[0](), m = finish(raw.pos || raw, b[1]);
      m.groups = raw.groups || null; m.view = b[2]; built[name] = m;
    }
    return built[name];
  }

  /* ---------- finishes ---------- */

  var FIN = { standard: 0, matte: 1, silk: 2, dual: 3, tri: 4, metallic: 5, translucent: 6, neon: 7, glow: 8, marble: 9, wood: 10, carbon: 11, glitter: 12, gradient: 13, rainbow: 14, thermo: 15 };

  /* ---------- shaders ---------- */

  function v3(a) { a = norm(a); return "vec3(" + a.map(function (x) { return x.toFixed(4); }).join(",") + ")"; }
  var PREC = "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n";

  var VS = [
    "attribute vec3 p;attribute vec3 n;",
    "uniform mat4 m;uniform vec3 off;uniform vec3 sc;uniform vec4 sq;uniform vec2 sqc;",
    "varying vec3 vp;varying vec3 vo;varying vec3 vn;",
    "void main(){",
    "  vec3 w=p*sc+off;vo=w;",
    "  if(sq.x>0.0){",                                   // squeeze: press the part down and let it bulge
    "    float t=clamp((w.z-sq.y)/sq.z,0.0,1.0);",
    "    w.z=sq.y+(w.z-sq.y)*(1.0-sq.x);",
    "    w.xy=sqc+(w.xy-sqc)*(1.0+sq.x*sq.w*sin(3.14159*t));",
    "  }",
    "  vp=w;vn=n;gl_Position=m*vec4(w,1.0);",
    "}"].join("\n");

  var FS = PREC + [
    "varying vec3 vp;varying vec3 vo;varying vec3 vn;",
    "uniform vec3 eye;uniform vec3 col;uniform vec3 col2;uniform vec3 col3;uniform vec3 glow;uniform vec3 flr;uniform vec3 ctr;",
    "uniform float cut;uniform float lh;uniform float gloss;uniform float z0;uniform float zh;uniform float ll;",
    "uniform float fin;uniform float night;uniform float heat;uniform float pass;uniform float amt;uniform vec2 rot;uniform vec4 plt;uniform vec2 sun;",
    // Light directions are in the camera's frame (x to the right, y away from the viewer, z up), so the part turns under fixed studio lights.
    "const vec3 KEY=" + v3([-0.5, -0.55, 0.75]) + ";const vec3 FIL=" + v3([0.8, -0.3, 0.3]) + ";const vec3 RIM=" + v3([0.55, 0.75, 0.42]) + ";const vec3 KIK=" + v3([-0.85, 0.45, 0.12]) + ";",
    "vec3 cam(vec3 v){return vec3(v.x*rot.x+v.y*rot.y,v.y*rot.x-v.x*rot.y,v.z);}",
    // hash and vnoise follow Inigo Quilez's value-noise shader (MIT licence, copyright 2013 Inigo Quilez). The tone curve
    // further down is Krzysztof Narkowicz's published fit of the ACES film curve.
    "float hash(vec3 p){p=fract(p*0.3183099+vec3(0.1,0.17,0.13));p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}",
    "float vnoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.0-2.0*f);",
    "  return mix(mix(mix(hash(i),hash(i+vec3(1.0,0.0,0.0)),f.x),mix(hash(i+vec3(0.0,1.0,0.0)),hash(i+vec3(1.0,1.0,0.0)),f.x),f.y),",
    "    mix(mix(hash(i+vec3(0.0,0.0,1.0)),hash(i+vec3(1.0,0.0,1.0)),f.x),mix(hash(i+vec3(0.0,1.0,1.0)),hash(i+vec3(1.0,1.0,1.0)),f.x),f.y),f.z);}",
    "float fbm(vec3 p){return 0.5*vnoise(p)+0.25*vnoise(p*2.03+7.1)+0.125*vnoise(p*4.1+3.3);}",
    "vec3 lin(vec3 c){return pow(c,vec3(2.2));}",
    "vec3 hue(float h){return clamp(abs(fract(h+vec3(0.0,0.6667,0.3333))*6.0-3.0)-1.0,0.0,1.0);}",
    // How much of the build plate lies under the point xy: the same rounded square the plate is drawn with.
    "float onPlate(vec2 xy){vec2 d=abs((xy-plt.xy)*plt.z)-vec2(0.86);return 1.0-smoothstep(-0.012,0.006,length(max(d,0.0))+min(max(d.x,d.y),0.0)-0.14);}",
    // The studio: a soft dome over a floor, a warm key softbox, a cool rim light and an orange kicker.
    "vec3 env(vec3 d,float r){",
    "  float w=mix(0.03,0.6,r*r),e=1.0/(1.0+6.0*r*r);",
    "  vec3 c=mix(flr,vec3(0.2,0.225,0.26),smoothstep(-0.25,0.8,d.z))*(1.0-0.5*r);",
    "  c+=vec3(1.0,0.96,0.9)*4.2*e*smoothstep(1.0-1.7*w-0.03,1.0-0.5*w,dot(d,KEY));",
    "  c+=vec3(0.6,0.76,1.0)*2.4*e*smoothstep(1.0-2.0*w-0.04,1.0-0.6*w,dot(d,RIM));",
    "  c+=vec3(1.0,0.5,0.2)*0.9*e*smoothstep(1.0-2.4*w-0.06,1.0-0.6*w,dot(d,KIK));",
    "  return c;",
    "}",
    "void main(){",
    "  if(vo.z>cut)discard;",
    "  if(pass>1.5){gl_FragColor=vec4(0.0,0.0,0.0,plt.z>0.0?amt*onPlate(vp.xy-sun*(vp.z-plt.w)):amt);return;}",   // cast shadow, which stops at the edge of a build plate
    "  vec3 N=normalize(vn),V=normalize(eye-vp);",
    "  if(dot(N,V)<0.0)N=-N;",
    // layers: each one is a rounded bead, so the surface leans up and down across it and catches the light
    "  float t=(vo.z-z0)/lh,f=fract(t),side=1.0-N.z*N.z,fade=ll,topk=smoothstep(0.92,0.995,abs(N.z))*ll;",
    "  float u=(vo.x+vo.y)*0.7071/(lh*2.2),fu=fract(u);",
    "#ifdef DERIV",
    "  fade*=1.0-smoothstep(0.3,0.85,fwidth(t));",
    "  topk*=1.0-smoothstep(0.3,0.85,fwidth(u));",
    "#endif",
    "  float groove=(1.0-smoothstep(0.0,0.22,f)*smoothstep(1.0,0.78,f))*side*fade;",
    "  float tgr=(1.0-smoothstep(0.0,0.2,fu)*smoothstep(1.0,0.8,fu))*topk;",
    "  vec3 Nb=normalize(N+vec3(0.0,0.0,(f-0.5)*1.15*side*fade)+vec3(0.5,0.5,0.0)*(fu-0.5)*0.55*topk);",
    "  vec3 Nl=cam(Nb),Vl=cam(V);",
    "  vec3 q=vec3(vo.xy-ctr.xy,vo.z-z0)*ctr.z;",
    "  float gz=clamp((vo.z-z0)/zh,0.0,1.0),NdV0=max(dot(N,V),0.0);",
    "  vec3 base=lin(col),emis=vec3(0.0);",
    "  float rough=1.0-0.8*gloss,metal=0.0,spc=0.55+0.9*gloss,alpha=1.0,tint=0.0,spark=0.0,lit=mix(1.0,0.055,night);",
    "  if(fin>0.5){",
    "    if(fin<1.5){rough=0.97;spc=0.3;}",                                // matte
    "    else if(fin<2.5){rough=0.24;spc=1.8;tint=0.75;}",                   // silk
    "    else if(fin<4.5){",                                                // two- and three-colour silk: the colour depends on which way the wall faces
    "      vec3 b2=lin(col2),b3=lin(col3),mx;vec2 d=normalize(N.xy+vec2(1e-4,0.0));float a=atan(d.y,d.x)+gz*2.4;",
    "      if(fin<3.5){mx=mix(base,b2,smoothstep(-0.45,0.45,sin(a+0.9)));mx=mix(mx,0.5*(base+b2),smoothstep(0.7,0.98,abs(N.z)));}",
    "      else{float w1=pow(0.5+0.5*cos(a-0.6),2.5),w2=pow(0.5+0.5*cos(a-2.6944),2.5),w3=pow(0.5+0.5*cos(a-4.7888),2.5);",
    "        mx=(base*w1+b2*w2+b3*w3)/(w1+w2+w3);mx=mix(mx,(base+b2+b3)/3.0,smoothstep(0.7,0.98,abs(N.z)));}",
    "      base=mx;if(gloss<0.2){rough=0.95;spc=0.3;}else{rough=0.24;spc=1.8;tint=0.75;}",
    "    }",
    "    else if(fin<5.5){metal=0.82;rough=0.4;spc=1.25;",                 // metallic: fine flakes in the plastic
    "      vec3 cq=q*150.0,id=floor(cq),fn=normalize(Nl+(vec3(hash(id+3.1),hash(id+7.3),hash(id+11.7))-0.5)*0.9);",
    "      spark=pow(max(dot(fn,normalize(KEY+Vl)),0.0),40.0)*1.6*smoothstep(0.5,0.15,length(fract(cq)-0.5));}",
    "    else if(fin<6.5){alpha=clamp(mix(0.5,0.95,pow(1.0-NdV0,1.6))+0.22*groove,0.0,1.0);rough=0.22;spc=1.6;}",   // translucent
    "    else if(fin<7.5){emis=base*0.5*lit;rough=0.7;spc=0.5;}",          // fluorescent
    "    else if(fin<8.5){emis=lin(col2)*(0.7+0.6*fbm(q*3.0))*1.5*night;rough=0.8;spc=0.4;}",   // glow in the dark
    "    else if(fin<9.5){float s1=vnoise(q*58.0),s2=vnoise(q*125.0+3.7);",  // marble: dark specks
    "      base=mix(base,lin(col2),clamp(smoothstep(0.72,0.78,s1)*0.8+smoothstep(0.74,0.8,s2)*0.65,0.0,1.0));rough=0.92;spc=0.35;}",
    "    else if(fin<10.5){float band=vnoise(vec3(1.7,2.3,floor(t)*0.31)),grain=vnoise(vec3(q.xy*34.0,t*0.5));",   // wood: shade changes layer to layer
    "      base*=0.7+0.45*band;base*=1.0-0.4*smoothstep(0.55,0.9,grain);rough=0.96;spc=0.25;}",
    "    else if(fin<11.5){base*=0.72+0.5*vnoise(q*170.0);rough=0.82;spc=0.6;spark=pow(vnoise(q*190.0+5.0),10.0)*0.35;}",   // carbon fibre
    "    else if(fin<12.5){vec3 cq=q*75.0,id=floor(cq),fn=normalize(Nl+(vec3(hash(id+3.1),hash(id+7.3),hash(id+11.7))-0.5)*1.5);float h=hash(id);",   // glitter
    "      spark=(step(0.5,h)*pow(max(dot(fn,normalize(KEY+Vl)),0.0),80.0)*9.0+step(0.75,h)*pow(max(dot(fn,normalize(RIM+Vl)),0.0),80.0)*6.0)*smoothstep(0.5,0.15,length(fract(cq)-0.5));rough=0.45;spc=1.0;}",
    "    else if(fin<13.5){vec3 b2=lin(col2),b3=lin(col3);base=gz<0.5?mix(base,b2,smoothstep(0.0,1.0,gz*2.0)):mix(b2,b3,smoothstep(0.0,1.0,gz*2.0-1.0));}",   // colour blends up the part
    "    else if(fin<14.5){base=lin(mix(vec3(1.0),hue(fract(gz*1.15+heat)),0.9));}",   // rainbow
    "    else{float s=gz+0.3*(fbm(q*2.2)-0.5);",                             // changes colour with warmth: cool colour, warm colour, and a third for the warmest part if the filament has one
    "      base=mix(mix(lin(col3),lin(col2),smoothstep(heat-0.5,heat-0.18,s)),base,smoothstep(heat-0.16,heat+0.16,s));}",
    "  }",
    "  float NdL=max(dot(Nl,KEY),0.0),NdF=max(dot(Nl,FIL),0.0),hemi=0.5+0.5*Nl.z,NdV=max(dot(Nl,Vl),0.0);",
    "  float ao=mix(0.7,1.0,smoothstep(0.0,0.2,gz))*(1.0-0.3*groove)*(1.0-0.22*tgr);",
    "  vec3 F0=mix(vec3(0.04),base,metal);F0=mix(F0,max(F0,base*0.65+0.03),tint);",
    "  vec3 Fr=F0+(vec3(1.0)-F0)*pow(1.0-NdV,5.0)*(1.0-0.75*rough);",
    "  vec3 amb=mix(flr*0.9+0.03,vec3(0.3,0.32,0.36),hemi);",
    "  vec3 sp=env(reflect(-Vl,Nl),rough)*Fr*spc+mix(vec3(1.0),base*2.5,0.4)*spark*(0.3+0.7*NdL);",
    "  vec3 c=base*(1.0-0.75*metal)*(amb+vec3(1.0,0.97,0.92)*NdL+vec3(0.55,0.66,0.85)*0.22*NdF)+sp;",
    "  if(fin>5.5&&fin<6.5)c=base*(0.36+0.3*hemi+0.45*NdL+0.6*max(dot(-cam(N),KEY),0.0))+sp;",   // light carries through the wall
    "  c=c*ao*lit+emis;",
    "  c=mix(c,lin(glow)*2.2,smoothstep(cut-lh*3.0,cut,vo.z)*0.9);",       // the layer being printed is still hot
    "  c*=1.2;c=c*(2.51*c+0.03)/(c*(2.43*c+0.59)+0.14);",
    "  c=pow(clamp(c,0.0,1.0),vec3(1.0/2.2));",
    "  if(pass>0.5){alpha*=amt*exp(-(vo.z-z0)/(zh*0.38+1e-5));",           // reflection in the plate fades with height, and is only seen in the plate
    "    if(plt.z>0.0)alpha*=onPlate(eye.xy+(vp.xy-eye.xy)*(plt.w-eye.z)/(vp.z-eye.z));}",
    "  gl_FragColor=vec4(c*alpha,alpha);",
    "}"].join("\n");

  var PVS = "attribute vec3 p;uniform mat4 m;varying vec3 vp;void main(){vp=p;gl_Position=m*vec4(p,1.0);}";
  var PFS = PREC + [
    "varying vec3 vp;",
    "uniform float mode;uniform vec3 col;uniform vec3 glow;uniform float alpha;uniform vec4 box;uniform float sp;",
    "float grid(vec2 g){",
    "#ifdef DERIV",
    "  vec2 d=abs(fract(g-0.5)-0.5)/max(fwidth(g),vec2(1e-5));return 1.0-min(min(d.x,d.y),1.0);",
    "#else",
    "  vec2 d=abs(fract(g-0.5)-0.5);return 1.0-smoothstep(0.0,0.03,min(d.x,d.y));",
    "#endif",
    "}",
    "void main(){",
    "  vec2 q=(vp.xy-box.xy)/box.zw;",
    "  if(mode<0.5){",                                   // soft contact shadow under the part
    "    gl_FragColor=vec4(0.0,0.0,0.0,alpha*(1.0-smoothstep(0.2,1.0,length(q))));",
    "  }else if(mode<1.5){",                             // the cut face: infill pattern
    "    float a=abs(fract((vp.x+vp.y)/sp)-0.5)*2.0,b=abs(fract((vp.x-vp.y)/sp)-0.5)*2.0;",
    "    float line=1.0-smoothstep(0.14,0.3,min(a,b));",
    "    vec3 base=pow(col,vec3(2.2)),hot=pow(glow,vec3(2.2));",
    "    vec3 c=mix(base*0.2+hot*0.06,mix(base,hot,0.6)*1.5,line);",
    "    gl_FragColor=vec4(pow(c,vec3(1.0/2.2)),1.0);",
    "  }else if(mode<2.5){gl_FragColor=vec4(col*alpha,alpha);",          // flat colour
    "  }else if(mode<3.5){float a=pow(max(0.0,1.0-length(q)),2.2)*alpha;gl_FragColor=vec4(col*a,0.0);",   // heat glow, added to what is behind it
    "  }else if(mode<4.5){",                             // the build plate: rounded, with a printed grid and a lit edge
    "    vec2 d=abs(q)-vec2(0.86);float sd=length(max(d,0.0))+min(max(d.x,d.y),0.0)-0.14;",
    "    float a=(1.0-smoothstep(-0.012,0.006,sd))*alpha;",
    "    vec3 c=col*(0.75+0.6*(1.0-smoothstep(0.0,1.3,length(q-vec2(0.3,-0.35)))));",
    "    c=mix(c,glow,grid(vp.xy/sp)*0.85*(1.0-smoothstep(-0.2,-0.05,sd)));",
    "    c+=vec3(0.16,0.19,0.24)*smoothstep(-0.05,-0.012,sd);",
    "    gl_FragColor=vec4(c*a,a);",
    "  }else{float a=grid(vp.xy/sp)*alpha*(1.0-smoothstep(0.45,1.0,length(q)));gl_FragColor=vec4(col*a,a);}",   // a grid that fades out
    "}"].join("\n");

  function compile(gl, vs, fs, attribs) {
    function sh(t, s) { var x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; }
    var pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs));
    attribs.forEach(function (a, i) { gl.bindAttribLocation(pr, i, a); });
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { if (window.console && !gl.isContextLost()) console.warn("PrintGL shader", gl.getProgramInfoLog(pr)); return null; }
    var u = {}, n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var info = gl.getActiveUniform(pr, i); u[info.name] = gl.getUniformLocation(pr, info.name); }
    return { pr: pr, u: u };
  }

  /* ---------- renderer ---------- */

  var ZERO = [0, 0, 0], ONE = [1, 1, 1], FAR = 1e9;
  var CMYK = [[0.05, 0.68, 0.93], [0.93, 0.09, 0.55], [0.98, 0.84, 0.1], [0.2, 0.22, 0.26]];

  function Scene(canvas, opts) {
    opts = opts || {};
    this.ok = false; this.lost = false; this.canvas = canvas; this.manual = !!opts.manual; this.mesh = null; this.dragging = false;
    this.view = { yaw: -0.6, pitch: 0.5, dist: 3.4, fov: 0.5, lift: 0.5 };
    this.style = { color: [1, 0.29, 0.07], glow: [1, 0.42, 0.1], gloss: 0.3, lines: 1, layers: 60, grid: [0.78, 0.8, 0.84], plate: null, shadow: 0.35, cut: null, cap: true, nozzle: null };
    var gl = null, self = this;
    try { gl = canvas.getContext("webgl", { antialias: true, alpha: true, stencil: true, premultipliedAlpha: true }); } catch (e) { gl = null; }
    if (!gl) return;
    this.gl = gl;
    if (!this.init()) return;
    canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); self.lost = true; });
    canvas.addEventListener("webglcontextrestored", function () { self.lost = false; if (self.init() && self.onrestore) self.onrestore(); });
  }

  Scene.prototype.init = function () {
    var gl = this.gl, head = gl.getExtension("OES_standard_derivatives") ? "#extension GL_OES_standard_derivatives : enable\n#define DERIV\n" : "";
    this.part = compile(gl, VS, head + FS, ["p", "n"]);
    this.plane = compile(gl, PVS, head + PFS, ["p"]);
    this.buffers = new Map(); this.scratch = gl.createBuffer();
    this.ok = !!(this.part && this.plane);
    if (this.ok) gl.enable(gl.DEPTH_TEST);
    return this.ok;
  };

  Scene.prototype.upload = function (mesh) {
    var gl = this.gl, b = this.buffers.get(mesh);
    if (!b) {
      b = { p: gl.createBuffer(), n: gl.createBuffer(), count: mesh.pos.length / 3 };
      gl.bindBuffer(gl.ARRAY_BUFFER, b.p); gl.bufferData(gl.ARRAY_BUFFER, mesh.pos, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.n); gl.bufferData(gl.ARRAY_BUFFER, mesh.nrm, gl.STATIC_DRAW);
      this.buffers.set(mesh, b);
    }
    return b;
  };

  Scene.prototype.setMesh = function (mesh) { if (this.ok) { this.mesh = mesh; if (!this.lost) this.upload(mesh); } };

  Scene.prototype.forget = function (mesh) {
    var b = this.ok && this.buffers.get(mesh);
    if (b) { this.gl.deleteBuffer(b.p); this.gl.deleteBuffer(b.n); this.buffers.delete(mesh); }
    if (this.mesh === mesh) this.mesh = null;
  };

  Scene.prototype.draw = function () {
    if (!this.ok || this.lost || !this.mesh) return false;
    var gl = this.gl, c = this.canvas, st = this.style, v = this.view, M = this.mesh, self = this, T = this.part, P = this.plane;
    if (!this.manual) {
      var dpr = Math.min(2, window.devicePixelRatio || 1), cw = Math.round(c.clientWidth * dpr), ch = Math.round(c.clientHeight * dpr);
      if (!cw || !ch) return false;
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    }
    // A manual scene is sized by its owner. With scene.size = [w, h] the picture fills only the bottom left corner of a larger canvas.
    var w = this.manual && this.size ? this.size[0] : c.width, h = this.manual && this.size ? this.size[1] : c.height, asp = w / h;
    var z0 = M.min[2], H = Math.max(M.size[2], 1e-6), cx = (M.min[0] + M.max[0]) / 2, cy = (M.min[1] + M.max[1]) / 2, R = M.radius;
    var lift = v.lift == null ? 0.5 : v.lift, target = [cx, cy, z0 + H * lift], d = v.dist * R, cp = Math.cos(v.pitch);
    if (v.fit) {
      // Distance at which the footprint (at any yaw) and the height both sit inside the frame.
      var Rh = Math.sqrt(M.size[0] * M.size[0] + M.size[1] * M.size[1]) / 2, sn = Math.sin(v.pitch), sp = Math.abs(sn);
      var th = Math.tan((v.fov || 0.5) / 2), tH = asp >= 1 ? th * asp : th, tV = asp >= 1 ? th : th / asp;
      var halfV = (H * cp + 2 * Rh * sp) / 2;
      d = Math.max(Rh / tH * (v.padX || 1.12) + Rh * cp, halfV / tV * (v.padY || 1.2) + Rh * sp);
      // A tall part leans towards the camera as the view tilts, so also keep the top and bottom rims of its bounding cylinder in the frame.
      var up = H * (1 - lift), dn = -H * lift, rim = function (dz, r) { return r * cp + dz * sn + Math.abs(dz * cp - r * sn) * 1.08 / tV; };
      d = Math.max(d, rim(up, Rh), rim(up, -Rh), rim(dn, Rh), rim(dn, -Rh), Rh * Math.sqrt(cp * cp + 1.1664 / (tH * tH)) + Math.max(up * sn, dn * sn)) * (v.zoom || 1);
    }
    var eye = [target[0] + d * cp * Math.sin(v.yaw), target[1] - d * cp * Math.cos(v.yaw), target[2] + d * Math.sin(v.pitch)];
    var fov = v.fov || 0.5; if (asp < 1) fov = 2 * Math.atan(Math.tan(fov / 2) / asp);
    var mvp = mul(persp(fov, asp, d * 0.05, d * 3 + R * 6), look(eye, target));
    var lh = H / st.layers, printing = st.cut != null && st.cut < 1;
    var cutZ = printing ? z0 + Math.floor(st.cut * st.layers) * lh + lh * 0.02 : z0 + H + lh * 10;
    var fin = FIN[st.finish] || 0, night = st.night || 0, squash = st.squash || 0, clear = fin === FIN.translucent;
    var cyaw = Math.cos(v.yaw), syaw = Math.sin(v.yaw);
    var flr = st.floor || (st.plate ? [0.02, 0.024, 0.032] : [0.34, 0.35, 0.37]);
    var half = Math.max(M.size[0], M.size[1]) * 0.72 + R * 0.2, zp = z0 - H * 0.0005, cell = half / 6;

    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clearStencil(0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    function usePlane() { gl.useProgram(P.pr); gl.uniformMatrix4fv(P.u.m, false, mvp); gl.enableVertexAttribArray(0); gl.disableVertexAttribArray(1); }
    function flat(verts, prim, mode, col, alpha) {
      gl.bindBuffer(gl.ARRAY_BUFFER, self.scratch); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.uniform1f(P.u.mode, mode); gl.uniform3fv(P.u.col, col); gl.uniform1f(P.u.alpha, alpha);
      gl.drawArrays(prim, 0, verts.length / 3);
    }
    function rect(x0, y0, x1, y1, z) { return new Float32Array([x0, y0, z, x1, y0, z, x0, y1, z, x1, y1, z]); }
    // Draw a mesh with the part shader. o: colours, gloss, lines, cut height, finish, and the pass (0 picture, 1 reflection, 2 shadow).
    function drawPart(mesh, o) {
      var b = self.upload(mesh), g = mesh.groups, cols = o.colors, i;
      gl.useProgram(T.pr);
      gl.uniformMatrix4fv(T.u.m, false, o.m || mvp); gl.uniform3fv(T.u.eye, o.eye || eye);
      gl.uniform3fv(T.u.col, o.col); gl.uniform3fv(T.u.col2, o.col2 || (o.fin === FIN.marble ? [o.col[0] * 0.22, o.col[1] * 0.22, o.col[2] * 0.25] : o.col)); gl.uniform3fv(T.u.col3, o.col3 || o.col2 || o.col);
      gl.uniform3fv(T.u.glow, st.glow); gl.uniform3fv(T.u.flr, flr); gl.uniform3f(T.u.ctr, cx, cy, 1 / R);
      gl.uniform1f(T.u.cut, o.cut == null ? FAR : o.cut); gl.uniform1f(T.u.lh, lh); gl.uniform1f(T.u.gloss, o.gloss == null ? 0.3 : o.gloss);
      gl.uniform1f(T.u.z0, z0); gl.uniform1f(T.u.zh, H); gl.uniform1f(T.u.ll, o.lines || 0);
      gl.uniform1f(T.u.fin, o.fin || 0); gl.uniform1f(T.u.night, night); gl.uniform1f(T.u.heat, st.heat == null ? 0.5 : st.heat);
      gl.uniform1f(T.u.pass, o.pass || 0); gl.uniform1f(T.u.amt, o.amt || 0); gl.uniform2f(T.u.rot, cyaw, syaw);
      gl.uniform3fv(T.u.off, o.off || ZERO); gl.uniform3fv(T.u.sc, o.sc || ONE);
      gl.uniform4f(T.u.sq, o.rigid ? 0 : squash, z0, H, 0.3); gl.uniform2f(T.u.sqc, cx, cy);
      gl.uniform4f(T.u.plt, cx, cy, o.clip ? 1 / half : 0, zp); gl.uniform2f(T.u.sun, o.sun ? o.sun[0] : 0, o.sun ? o.sun[1] : 0);
      gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.p); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.n); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
      if (g && cols && cols.length && o.pass !== 2) for (i = 0; i < g.length; i++) { gl.uniform3fv(T.u.col, cols[g[i].slot] || o.col); gl.drawArrays(gl.TRIANGLES, g[i].start, g[i].end - g[i].start); }
      else gl.drawArrays(gl.TRIANGLES, 0, b.count);
    }
    var main = { col: st.color, col2: st.color2, col3: st.color3, colors: st.colors, gloss: st.gloss, lines: st.lines, cut: cutZ, fin: fin };

    /* the build plate, and the part mirrored in it */
    usePlane();
    gl.depthMask(false); gl.enable(gl.BLEND);
    if (st.plate) {
      gl.uniform4f(P.u.box, cx, cy, half, half); gl.uniform1f(P.u.sp, cell); gl.uniform3fv(P.u.glow, st.grid || st.plate);
      flat(rect(cx - half, cy - half, cx + half, cy + half, zp), gl.TRIANGLE_STRIP, 4, st.plate, 1);
      if (st.reflect) {
        gl.depthMask(true);
        var mir = { m: mul(mvp, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 2 * zp, 1]), eye: [eye[0], eye[1], 2 * zp - eye[2]], pass: 1, amt: st.reflect * (1 - 0.8 * night), clip: true };
        for (var key in main) mir[key] = main[key];
        drawPart(M, mir);
        gl.clear(gl.DEPTH_BUFFER_BIT); gl.depthMask(false);
        usePlane();
      }
    } else if (st.grid) {
      gl.uniform4f(P.u.box, cx, cy, half * 1.5, half * 1.5); gl.uniform1f(P.u.sp, cell);
      flat(rect(cx - half * 1.5, cy - half * 1.5, cx + half * 1.5, cy + half * 1.5, zp), gl.TRIANGLE_STRIP, 5, st.grid, 1);
    }

    /* shadows: a soft patch where the part meets the plate, then the part's own outline cast by the key light */
    if (st.shadow) {
      var hx = M.size[0] * 0.6 + R * 0.1, hy = M.size[1] * 0.6 + R * 0.1;
      gl.uniform4f(P.u.box, cx, cy, hx, hy);
      flat(rect(cx - hx, cy - hy, cx + hx, cy + hy, zp), gl.TRIANGLE_STRIP, 0, ZERO, st.shadow * 0.55 * (1 - 0.7 * night));
      var S = st.soft == null ? 6 : st.soft, strength = Math.min(0.9, st.shadow * (clear ? 0.5 : 0.95)) * (1 - 0.85 * night);
      if (S > 0 && strength > 0.01) {
        var each = 1 - Math.pow(1 - strength, 1 / S), Ls = norm([-0.27 * cyaw + 0.3 * syaw, -0.27 * syaw - 0.3 * cyaw, 0.91]), ux = norm(cross(Ls, [0, 0, 1])), uy = cross(Ls, ux);
        // The copies fan out with height. Keep the fan narrower than the part is across the light, so a tall thin part still casts one soft shadow.
        var across = (M.size[0] * Math.abs(Ls[1]) + M.size[1] * Math.abs(Ls[0])) / (Math.sqrt(Ls[0] * Ls[0] + Ls[1] * Ls[1]) || 1), fan = 0.12 * Math.min(1, 1.6 * across / H);
        gl.enable(gl.STENCIL_TEST); gl.disable(gl.DEPTH_TEST); gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
        for (var i = 0; i < S; i++) {
          var rad = fan * Math.sqrt((i + 0.5) / S), an = i * 2.39996, ca = Math.cos(an) * rad, sa = Math.sin(an) * rad;
          var L = norm([Ls[0] + ux[0] * ca + uy[0] * sa, Ls[1] + ux[1] * ca + uy[1] * sa, Ls[2] + ux[2] * ca + uy[2] * sa]), a = L[0] / L[2], b = L[1] / L[2];
          gl.stencilFunc(gl.NOTEQUAL, i + 1, 0xff);
          drawPart(M, { m: mul(mvp, [1, 0, 0, 0, 0, 1, 0, 0, -a, -b, 0, 0, a * zp, b * zp, zp, 1]), col: ZERO, cut: cutZ, pass: 2, amt: each, clip: !!st.plate, sun: [a, b] });
        }
        gl.disable(gl.STENCIL_TEST); gl.enable(gl.DEPTH_TEST);
        gl.clear(gl.STENCIL_BUFFER_BIT);
      }
    }
    gl.depthMask(true);

    /* the part */
    if (clear) {
      // See-through: the far walls first, then the near ones over them.
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT); gl.depthMask(false); drawPart(M, main);
      gl.cullFace(gl.BACK); gl.depthMask(true); drawPart(M, main);
      gl.disable(gl.CULL_FACE);
    } else { gl.disable(gl.BLEND); drawPart(M, main); }
    gl.disable(gl.BLEND);

    /* the cut face. Count faces behind the cut with the stencil buffer, then fill where the part is solid. */
    if (printing && st.cap) {
      gl.enable(gl.STENCIL_TEST); gl.colorMask(false, false, false, false); gl.depthMask(false); gl.disable(gl.DEPTH_TEST);
      gl.stencilFunc(gl.ALWAYS, 0, 0xff);
      gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.INCR_WRAP);
      gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.DECR_WRAP);
      drawPart(M, { col: st.color, cut: cutZ, pass: 2, amt: 0 });
      gl.colorMask(true, true, true, true); gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
      gl.stencilFunc(gl.NOTEQUAL, 0, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
      usePlane();
      gl.uniform3fv(P.u.glow, st.glow); gl.uniform1f(P.u.sp, Math.max(M.size[0], M.size[1]) / 9);
      flat(rect(M.min[0] - 1, M.min[1] - 1, M.max[0] + 1, M.max[1] + 1, cutZ - lh * 0.03), gl.TRIANGLE_STRIP, 1, st.color, 1);
      gl.disable(gl.STENCIL_TEST);
    }

    /* the print head: nozzle, heater, carriage on its rail, and the filaments feeding it */
    if (st.nozzle && (printing || st.headLift)) {
      var k = R * 0.062, at = [st.nozzle[0], st.nozzle[1], (printing ? cutZ : z0 + H) + lh * 0.2 + (st.headLift || 0) * k];
      if (printing) {
        usePlane(); gl.enable(gl.BLEND); gl.depthMask(false);
        gl.uniform4f(P.u.box, at[0], at[1], k * 5.5, k * 5.5);
        flat(rect(at[0] - k * 5.5, at[1] - k * 5.5, at[0] + k * 5.5, at[1] + k * 5.5, cutZ + lh * 0.05), gl.TRIANGLE_STRIP, 3, [1, 0.5, 0.16], 0.75);
        gl.disable(gl.BLEND); gl.depthMask(true);
      }
      var K3 = [k, k, k];
      drawPart(parts.tip(), { col: [0.86, 0.62, 0.22], gloss: 0.9, fin: FIN.metallic, off: at, sc: K3, rigid: true });
      drawPart(parts.body(), { col: [0.6, 0.64, 0.7], gloss: 0.6, fin: FIN.metallic, off: at, sc: K3, rigid: true });
      if (st.rig) {
        var top = at[2] + 7.4 * k, feeds = st.feeds || CMYK;
        drawPart(parts.box(), { col: [0.13, 0.15, 0.19], gloss: 0.5, off: [at[0], at[1] + 0.4 * k, top + 2.3 * k], sc: [6.4 * k, 5.4 * k, 4.6 * k], rigid: true });
        drawPart(parts.box(), { col: [1, 0.29, 0.07], gloss: 0.6, off: [at[0], at[1] + 0.4 * k, top + 3.3 * k], sc: [6.6 * k, 5.6 * k, 0.7 * k], rigid: true });
        drawPart(parts.box(), { col: [0.5, 0.54, 0.6], gloss: 0.8, fin: FIN.metallic, off: [cx, at[1] + 4.3 * k, top + 2.3 * k], sc: [half * 3.4, 2.2 * k, 2.2 * k], rigid: true });
        // filament: one ribbon per feed, turned to face the camera, curving up and back out of the picture
        usePlane();
        for (var fi = 0; fi < feeds.length; fi++) {
          var fx = (fi - (feeds.length - 1) / 2), p0 = [at[0] + fx * 1.25 * k, at[1] + 0.4 * k, top + 4.6 * k], p3 = [at[0] + fx * 4.5 * k, at[1] + 26 * k, top + 46 * k];
          var p1 = [p0[0], p0[1], p0[2] + 16 * k], p2 = [p3[0], p3[1] - 16 * k, p3[2] - 8 * k], vs = [], wd = 0.3 * k, n;
          for (n = 0; n <= 14; n++) {
            var u = n / 14, m1 = 1 - u, pt = [0, 1, 2].map(function (j) { return m1 * m1 * m1 * p0[j] + 3 * m1 * m1 * u * p1[j] + 3 * m1 * u * u * p2[j] + u * u * u * p3[j]; });
            var dir = norm([0, 1, 2].map(function (j) { return 3 * m1 * m1 * (p1[j] - p0[j]) + 6 * m1 * u * (p2[j] - p1[j]) + 3 * u * u * (p3[j] - p2[j]); }));
            var s = norm(cross(dir, [eye[0] - pt[0], eye[1] - pt[1], eye[2] - pt[2]]));
            vs.push(pt[0] - s[0] * wd, pt[1] - s[1] * wd, pt[2] - s[2] * wd, pt[0] + s[0] * wd, pt[1] + s[1] * wd, pt[2] + s[2] * wd);
          }
          flat(new Float32Array(vs), gl.TRIANGLE_STRIP, 2, feeds[fi], 1);
        }
      }
    }
    return true;
  };

  var partCache = {}, parts = {
    tip: function () { return partCache.tip || (partCache.tip = finish(nozzleTip(), 20)); },
    body: function () { return partCache.body || (partCache.body = finish(nozzleBody(), 30)); },
    box: function () { return partCache.box || (partCache.box = finish(unitBox(), 0)); },
  };

  // Drag to turn, arrow keys to turn, optional wheel zoom.
  Scene.prototype.orbit = function (o) {
    if (!this.ok) return;
    o = o || {};
    var self = this, c = this.canvas, last = null, pid = null;
    function changed() { if (o.onchange) o.onchange(); }
    c.addEventListener("pointerdown", function (e) { if (pid !== null || e.button) return; pid = e.pointerId; last = [e.clientX, e.clientY]; self.dragging = true; try { c.setPointerCapture(pid); } catch (x) {} });
    c.addEventListener("pointermove", function (e) {
      if (!last || e.pointerId !== pid) return;
      self.view.yaw -= (e.clientX - last[0]) * 0.01;
      if (o.pitch !== false) self.view.pitch = Math.max(-0.2, Math.min(1.45, self.view.pitch + (e.clientY - last[1]) * 0.01));
      last = [e.clientX, e.clientY]; changed();
    });
    function up(e) { if (e && e.pointerId !== pid) return; pid = null; last = null; self.dragging = false; }
    c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up); c.addEventListener("lostpointercapture", up);
    // The wheel zooms only on a pinch or once the preview has been clicked, so it never traps page scrolling.
    if (o.zoom) c.addEventListener("wheel", function (e) { if (!e.ctrlKey && document.activeElement !== c) return; e.preventDefault(); var f = e.deltaY > 0 ? 1.1 : 0.9; self.view.dist = Math.max(1.6, Math.min(9, self.view.dist * f)); self.view.zoom = Math.max(0.45, Math.min(2.6, (self.view.zoom || 1) * f)); changed(); }, { passive: false });
    c.addEventListener("keydown", function (e) {
      var k = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.12], ArrowDown: [0, -0.12] }[e.key];
      if (!k || (o.pitch === false && !k[0])) return;       // with tilting off, up and down are left to scroll the page
      e.preventDefault(); self.view.yaw += k[0]; self.view.pitch = Math.max(-0.2, Math.min(1.45, self.view.pitch + k[1])); changed();
    });
  };

  // Turn "finish + colours" into renderer settings. A two-colour blend becomes three stops.
  function styleOf(o) {
    var c1 = hex(o.colour), c2 = o.colour2 ? hex(o.colour2) : null, c3 = o.colour3 ? hex(o.colour3) : null, f = FIN[o.finish] == null ? "standard" : o.finish, cs = o.colours;
    if (f === "gradient" && c2 && !c3) { c3 = c2; c2 = [(c1[0] + c3[0]) / 2, (c1[1] + c3[1]) / 2, (c1[2] + c3[2]) / 2]; }
    if (typeof cs === "string") cs = cs.split(",");
    return { color: c1, color2: c2, color3: c3, colors: cs && cs.length ? cs.filter(Boolean).map(hex) : null, finish: f };
  }

  window.PrintGL = {
    look: styleOf,
    Scene: Scene, model: model, hex: hex, nozzleAt: nozzleAt, finishes: Object.keys(FIN),
    fromPositions: function (pos) { return finish(pos, 0); },
    names: Object.keys(builders),
  };
})();
