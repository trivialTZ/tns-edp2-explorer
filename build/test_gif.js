/* The GIF encoder of the animation download (docs/gif.js): encode, decode again with an independent LZW decoder, compare.   node build/test_gif.js */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const w = { TNSXApp: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../docs/gif.js'), 'utf8'), { window: w, Uint8Array, Map, Math, Object });
const W = 211, H = 97, frames = []; let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
for (let f = 0; f < 3; f++) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const g = y < 60 ? Math.floor(rnd() * 256) : (x + 9 * f) % 256; d.set(y > 80 ? [200, 54, 36, 255] : [g, g, g, 255], 4 * (y * W + x)); }
  frames.push(d);
}
const b = w.TNSXApp.gif(frames, [450, 450, 1100], W, H);
assert.strictEqual(Buffer.from(b.slice(0, 6)).toString(), 'GIF89a');
assert.deepStrictEqual([b[6] | b[7] << 8, b[8] | b[9] << 8, b[10]], [W, H, 0xF7]);
let p = 13 + 768 + 19, n = 0; const delays = [], pal = k => [b[13 + 3 * k], b[14 + 3 * k], b[15 + 3 * k]];
while (b[p] !== 0x3B) {
  assert.deepStrictEqual([b[p], b[p + 1]], [0x21, 0xF9]); delays.push((b[p + 4] | b[p + 5] << 8) * 10); p += 8;
  assert.strictEqual(b[p], 0x2C); p += 10; assert.strictEqual(b[p++], 8);
  const s = []; while (b[p]) { for (let k = 1; k <= b[p]; k++) s.push(b[p + k]); p += b[p] + 1; } p++;
  const out = []; let bit = 0, size = 9, tab, prev = null; const reset = () => { tab = []; for (let k = 0; k < 256; k++) tab.push([k]); tab.push(null, null); size = 9; prev = null; }; reset();
  for (;;) {
    let c = 0; for (let k = 0; k < size; k++, bit++) c |= (s[bit >> 3] >> (bit & 7) & 1) << k;
    if (c === 256) { reset(); continue; }
    if (c === 257) break;
    const e = c < tab.length ? tab[c] : prev.concat(prev[0]); for (const v of e) out.push(v);
    if (prev && tab.length < 4096) { tab.push(prev.concat(e[0])); if (tab.length === 1 << size && size < 12) size++; }
    prev = e;
  }
  assert.strictEqual(out.length, W * H, 'every pixel of frame ' + n);
  for (let k = 0; k < out.length; k++) { const q = pal(out[k]); for (let j = 0; j < 3; j++) assert(Math.abs(q[j] - frames[n][4 * k + j]) <= 4, 'colour of pixel ' + k); }
  n++;
}
assert.deepStrictEqual([n, delays], [3, [450, 450, 1100]]);
console.log('GIF encoder: three frames decode to the same pixels, delays kept');
