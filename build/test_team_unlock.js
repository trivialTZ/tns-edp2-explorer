/* The unlock dialog with two encrypted layers (docs/team.js): which password opens which layer, what is stored, and that
 * the stored key opens the same layer at the next visit. Synthetic files made here with throwaway passwords.   node build/test_team_unlock.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const crypto = require('crypto');
const docs = path.join(__dirname, '../docs');

const b64 = b => Buffer.from(b).toString('base64');
function layer(password, aad, marker) {                     // the files of build/crypto_layer.py
  const salt = crypto.randomBytes(16), key = crypto.pbkdf2Sync(password.normalize('NFC'), salt, 600000, 32, 'sha256');
  const seal = (name, text) => {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
    c.setAAD(Buffer.from(aad + name));
    return { iv: b64(iv), ct: b64(Buffer.concat([c.update(text, 'utf8'), c.final(), c.getAuthTag()])) };
  };
  const cat = { v: 1, names: ['2025aa'], cols: ['edp2_sep'], rows: [[marker]], sources: {}, notes: [], match_radius_arcsec: 2 };
  return { 'keyinfo.js': `TNSX.onKeyInfo(${JSON.stringify({ v: 1, kdf: 'PBKDF2-SHA256', iter: 600000, salt: b64(salt), check: seal('check', 'tnsx-edp2 key check v1') })});`,
    'catalog.js': `TNSX.onEnc("catalog",${JSON.stringify(seal('catalog', JSON.stringify(cat)))});`,
    '000.js': `TNSX.onEnc("lc-000",${JSON.stringify(seal('lc-000', JSON.stringify({ '2025aa': { edp2_dia: { t: [marker] } } })))});` };
}
const PW = { team: 'throwaway team password', group: 'throwaway group password' };
const site = { 'data/edp2/': layer(PW.team, 'tnsx-edp2/v1/', 0.11), 'data/edp2g/': layer(PW.group, 'tnsx-edp2g/v1/', 0.22) };

function visit(session, meta) {                              // one page load; `session` is the browser's sessionStorage
  const el = () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {}, querySelector: () => ({}), classList: { add() {} } });
  const store = m => ({ getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } });
  const document = { head: el(), body: el(), documentElement: el(), readyState: 'complete', createElement: el, addEventListener() {}, getElementById: el, querySelector: () => null, querySelectorAll: () => [] };
  const window = { addEventListener() {}, location: { hash: '', reload() {} }, crypto: crypto.webcrypto, sessionStorage: store(session), localStorage: store({}), TNSX: {} };
  window.window = window;
  const loads = [], ctx = vm.createContext({ window, document, navigator: { platform: 'test' }, location: window.location, URLSearchParams, Map, Set, TextEncoder, TextDecoder, Uint8Array,
    atob, btoa, console: { warn() {}, log() {} }, setTimeout: () => 0, clearTimeout() {}, getComputedStyle: () => ({ getPropertyValue: () => '' }) });
  const run = f => vm.runInContext(f, ctx);
  run(fs.readFileSync(path.join(docs, 'app.js'), 'utf8'));
  const X = window.TNSXApp;
  X.S.meta = meta;
  X.U.loadScript = src => {
    const [, dir, file] = src.match(/^(.*\/)([^/?]+)(\?.*)?$/), txt = (site[dir] || {})[file];
    loads.push(dir + file);
    if (!txt) return Promise.reject(new Error('could not load ' + src));
    run('var TNSX = window.TNSX;' + txt);
    return Promise.resolve();
  };
  run(fs.readFileSync(path.join(docs, 'team.js'), 'utf8'));
  return { X, T: X.team, loads };
}
const both = () => ({ mode: 'public', team_access: true, group_access: true });
const catalogue = () => ({ meta: { mode: 'public', sources: {} }, cols: ['name'], rows: [['2025aa']] });

(async function () {
  for (const who of ['team', 'group']) {
    const ses = {}, dir = who === 'team' ? 'data/edp2/' : 'data/edp2g/';
    let v = visit(ses, both());
    assert.strictEqual(await v.T.ready, null, 'locked at first');
    await v.T.unlock(PW[who], false);
    const rec = JSON.parse(ses['tnsx-team-key']);
    assert.strictEqual(rec.layer, who === 'team' ? undefined : 'edp2g', 'the record of a team key is as before');
    v = visit(ses, both());                                  // the page reloads
    const p = await v.T.ready, d = catalogue();
    assert.strictEqual(p.rows[0][0], who === 'team' ? 0.11 : 0.22, who + ' password opens its own catalogue');
    assert(v.T.apply(d, p) && d.meta.team === true && (d.meta.group === true) === (who === 'group'));
    assert.strictEqual((await v.T.shard(0))['2025aa'].edp2_dia.t[0], who === 'team' ? 0.11 : 0.22);
    assert(v.loads.every(f => f.startsWith(dir)), 'after unlocking only its own layer is read: ' + v.loads);
  }
  let ses = {}, v = visit(ses, both());
  await assert.rejects(v.T.unlock('neither of the two', false), e => e.user && /did not unlock/.test(e.message));
  assert.deepStrictEqual([ses, v.loads], [{}, ['data/edp2/keyinfo.js', 'data/edp2g/keyinfo.js']], 'a wrong password is tried on both and stores nothing');
  v = visit(ses, { mode: 'public', team_access: true });      // a build without the group layer
  await assert.rejects(v.T.unlock(PW.group, false), e => e.user);
  assert.deepStrictEqual(v.loads, ['data/edp2/keyinfo.js']);
  // a key of one layer is no key for the other, whatever the record says
  ses = {}; v = visit(ses, both()); await v.T.unlock(PW.group, false);
  const rec = JSON.parse(ses['tnsx-team-key']); delete rec.layer;
  const ses2 = { 'tnsx-team-key': JSON.stringify(rec) };
  assert.strictEqual(await visit(ses2, both()).T.ready, null, 'a group key does not open the team layer');
  assert(!('tnsx-team-key' in ses2), 'and is forgotten');
  console.log('team unlock: two passwords, two layers; wrong password, old builds and swapped keys fail closed');
})().catch(e => { console.error(e); process.exit(1); });
