/* TNS x EDP2 Explorer — a small GIF89a encoder for the animation download (docs/anim.js). No dependencies.
 * X.gif(frames, delays, w, h): frames = RGBA byte arrays (canvas getImageData), delays in ms; returns a Uint8Array. One palette
 * for all frames: 176 greys, and the 80 most used other colours in steps of 8 per channel. */
(function () {
  'use strict';
  var X = window.TNSXApp;
  function palette(frames) {
    var n = {}, pal = [], i;
    for (i = 0; i < 176; i++) { var g = Math.round(i * 255 / 175); pal.push([g, g, g]); }
    frames.forEach(function (d) {
      for (var k = 0; k < d.length; k += 4) {
        var r = d[k], a = d[k + 1], b = d[k + 2];
        if (Math.abs(r - a) < 7 && Math.abs(a - b) < 7 && Math.abs(r - b) < 7) continue;
        var c = (r >> 3) << 10 | (a >> 3) << 5 | b >> 3;
        n[c] = (n[c] || 0) + 1;
      }
    });
    Object.keys(n).sort(function (p, q) { return n[q] - n[p]; }).slice(0, 80).forEach(function (c) { c = +c; pal.push([(c >> 10) * 8 + 4, (c >> 5 & 31) * 8 + 4, (c & 31) * 8 + 4]); });
    while (pal.length < 256) pal.push([0, 0, 0]);
    return pal;
  }
  function indexer(pal) {
    var memo = {};
    return function (r, g, b) {
      if (Math.abs(r - g) < 7 && Math.abs(g - b) < 7 && Math.abs(r - b) < 7) return Math.round((r + g + b) / 3 * 175 / 255);
      var c = (r >> 3) << 10 | (g >> 3) << 5 | b >> 3;
      if (memo[c] !== undefined) return memo[c];
      var best = 0, d = 1e9;
      for (var i = 0; i < 256; i++) { var p = pal[i], e = (p[0] - r) * (p[0] - r) + (p[1] - g) * (p[1] - g) + (p[2] - b) * (p[2] - b); if (e < d) { d = e; best = i; } }
      return (memo[c] = best);
    };
  }
  function lzw(px, out) {                    // LZW, 8-bit symbols, in sub-blocks
    var bits = 0, acc = 0, block = [], size = 9, next = 258, tab = new Map();
    function flush() { if (block.length) { out.push(block.length); for (var j = 0; j < block.length; j++) out.push(block[j]); block = []; } }
    function put(code) { acc |= code << bits; bits += size; while (bits >= 8) { block.push(acc & 255); acc >>= 8; bits -= 8; if (block.length === 255) flush(); } }
    out.push(8); put(256);
    var cur = px[0];
    for (var i = 1; i < px.length; i++) {
      var k = px[i], key = cur * 256 + k, hit = tab.get(key);
      if (hit !== undefined) { cur = hit; continue; }
      put(cur);
      if (next === 4096) { put(256); size = 9; next = 258; tab = new Map(); }
      else { if (next === 1 << size) size++; tab.set(key, next++); }
      cur = k;
    }
    put(cur); put(257);
    if (bits) block.push(acc & 255);
    flush(); out.push(0);
  }
  X.gif = function (frames, delays, w, h) {
    var pal = palette(frames), at = indexer(pal), out = [], s16 = function (v) { out.push(v & 255, v >> 8); };
    'GIF89a'.split('').forEach(function (c) { out.push(c.charCodeAt(0)); });
    s16(w); s16(h); out.push(0xF7, 0, 0);
    pal.forEach(function (p) { out.push(p[0], p[1], p[2]); });
    out.push(0x21, 0xFF, 11); 'NETSCAPE2.0'.split('').forEach(function (c) { out.push(c.charCodeAt(0)); }); out.push(3, 1, 0, 0, 0);
    frames.forEach(function (d, f) {
      var px = new Uint8Array(w * h);
      for (var i = 0; i < px.length; i++) px[i] = at(d[4 * i], d[4 * i + 1], d[4 * i + 2]);
      out.push(0x21, 0xF9, 4, 4); s16(Math.round(delays[f] / 10)); out.push(0, 0, 0x2C); s16(0); s16(0); s16(w); s16(h); out.push(0);
      lzw(px, out);
    });
    out.push(0x3B);
    return new Uint8Array(out);
  };
})();
