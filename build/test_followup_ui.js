/* DP2 supernova samples on the site (team layer): filters, deep links, sorting,
 * and the object, Home and About renderers. Wording of one layer comes with the data (followup.texts).
 * Synthetic rows only; no browser, no real data, no credentials.   node build/test_followup_ui.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const docs = path.join(__dirname, '../docs');

function load(files) {
  const el = () => ({ innerHTML: '', textContent: '', hidden: false, style: {}, setAttribute() {}, getAttribute: () => null, appendChild() {}, addEventListener() {},
    classList: { add() {}, toggle() {}, remove() {} }, querySelector: () => null });
  const views = {};
  const document = { head: el(), body: el(), documentElement: el(), readyState: 'complete', createElement: el, addEventListener() {},
    getElementById: id => (views[id] = views[id] || el()), querySelector: () => null, querySelectorAll: () => [] };
  const window = { addEventListener() {}, location: { hash: '' }, matchMedia: null, TNSX: {} };
  window.window = window;
  const ctx = vm.createContext({ window, document, navigator: { platform: 'test' }, location: window.location, URLSearchParams, Map, Set,
    console, setTimeout, clearTimeout, getComputedStyle: () => ({ getPropertyValue: () => '' }) });
  files.forEach(f => vm.runInContext(fs.readFileSync(path.join(docs, f), 'utf8'), ctx, { filename: f }));
  return { X: window.TNSXApp, views };
}

const cols = ['name', 'prefix', 'ra', 'dec', 'type', 'z', 'group', 'disc_mjd', 'disc_mag', 'internal', 'region', 'shard', 'edp2_id', 'edp2_sep',
  'edp2_salt', 'edp2_salt_z', 'edp2_salt_t0', 'edp2_salt_zerr', 'edp2_salt_x1', 'edp2_salt_c', 'edp2_salt_dmu', 'edp2_salt_iac', 'edp2_salt_tns', 'edp2_salt_tnssep', 'edp2_salt_tnstype',
  'edp2_fu', 'edp2_fu_lvl', 'edp2_fu_st', 'edp2_fu_hub', 'edp2_fu_old', 'edp2_fu_why', 'edp2_fu_fail', 'edp2_fu_pre', 'edp2_fu_zfree', 'edp2_fu_pz', 'edp2_fu_pzlo', 'edp2_fu_pzhi', 'edp2_fu_pzsrc', 'edp2_fu_pzq', 'edp2_fu_nochk', 'edp2_fu_orig', 'edp2_fu_nid', 'edp2_fu_id', 'edp2_fu_fit', 'edp2_fu_s', 'edp2_fu_ssp', 'edp2_fu_cc', 'edp2_fu_img',
  'edp2_fu_specz', 'edp2_fu_szmark', 'edp2_fu_szsrc', 'edp2_fu_sztier', 'edp2_fu_zalt', 'edp2_fu_flags', 'edp2_fu_recheck', 'edp2_fu_note', 'edp2_fu_snr',
  'edp2_fu_sptype', 'edp2_fu_tmpl', 'edp2_fu_anim', 'edp2_salt_nsig5', 'edp2_salt_nights', 'edp2_salt_zerr2',
  'edp2_fu_hflag', 'edp2_fu_hra', 'edp2_fu_hdec', 'edp2_fu_hcat', 'edp2_fu_hconf', 'edp2_fu_hnote', 'edp2_fu_hr', 'edp2_fu_hrsrc', 'edp2_fu_tides', 'edp2_fu_dmuerr', 'edp2_fu_mb', 'edp2_fu_mberr', 'host_status', 'host_ra', 'host_dec', 'host_conf', 'host_p', 'host_id'].filter(c => c !== 'edp2_salt_zerr2');
function row(o) { return cols.map(c => (c in o ? o[c] : null)); }
const base = { prefix: 'SN', ra: 10, dec: -40, type: 'SN Ia', group: 'G', disc_mjd: 60800, disc_mag: 20, region: 'WFD', shard: 0 };
const PRIV_Z = 0.31234, PRIV_SRC = 'SURVEY X (LABEL END)', MARK = 'MARK A, MARK B';
const HOST = { edp2_fu_hflag: 'host', edp2_fu_hra: 10.0005, edp2_fu_hdec: -40.0002, edp2_fu_hcat: 'LS-DR10', edp2_fu_hr: 20.12, edp2_fu_hrsrc: 'some table' };
const AUTO = { host_status: 'associated', host_ra: 10.01, host_dec: -40.01, host_conf: 'high', host_p: 0.99, host_id: 'AUTO-1' };
const rows = [
  row({ ...base, name: '2025aa', z: 0.05, edp2_salt: 'strict', edp2_salt_z: 0.06, edp2_fu: 'gold-ok', edp2_fu_lvl: 'gold', edp2_fu_st: 'ok', edp2_fu_hub: true, edp2_fu_old: 'P1a', edp2_fu_orig: 'ORIGIN L',
    edp2_fu_fit: 'specz', edp2_fu_zfree: 0.06, edp2_fu_pre: '2+', edp2_fu_s: 40.2, edp2_fu_cc: 'Ib', edp2_fu_img: 'clean', edp2_fu_specz: 0.0512, edp2_fu_szsrc: 'OzDES', edp2_fu_sztier: 'S1', edp2_salt_t0: 60850, edp2_fu_tmpl: 'gr', edp2_fu_anim: 0,
    ...HOST, ...AUTO, edp2_fu_tides: 'A', edp2_salt_nsig5: 56, edp2_salt_nights: 60, edp2_salt_dmu: -0.92, edp2_fu_dmuerr: 0.4, edp2_fu_mb: 21.5, edp2_fu_mberr: 0.05 }),
  row({ ...base, name: '2025ab', edp2_fu: 'gold-look', edp2_fu_lvl: 'gold', edp2_fu_st: 'look', edp2_fu_hub: false, edp2_fu_old: 'NP1b', edp2_fu_why: 'another redshift fits better', edp2_fu_orig: 'ORIGIN K', edp2_fu_nid: 'E001', edp2_fu_fit: null, edp2_fu_s: 5.5, edp2_fu_hflag: 'no host found', edp2_fu_hnote: 'between two galaxies', ...AUTO }),
  row({ ...base, name: '2025ac', type: null, edp2_salt: 'good', edp2_salt_z: 0.4, edp2_salt_dmu: 0.2, edp2_salt_nsig5: 11, edp2_salt_nights: 30 }),                                   // September only
  row({ ...base, name: '2025ad', type: null }),                                                                        // not a candidate
  row({ ...base, name: '771000000000000001', prefix: 'DP2', type: null, shard: 10000, edp2_id: '771000000000000001', edp2_salt: 'broad', edp2_salt_z: PRIV_Z,
    edp2_fu: 'wide-ok', edp2_fu_lvl: 'wide', edp2_fu_st: 'ok', edp2_fu_hub: false, edp2_fu_old: 'P3', edp2_fu_fail: 'x1 error below 0.5', edp2_fu_zfree: 0.3377, edp2_fu_pz: 0.35, edp2_fu_pzlo: 0.31, edp2_fu_pzhi: 0.42, edp2_fu_pzsrc: 'DP2 (FlexZBoost)', edp2_fu_pzq: 'poor or not screened', edp2_fu_orig: 'ORIGIN E', edp2_fu_fit: 'specz', edp2_fu_s: 9.1, edp2_fu_ssp: 12.0,
    edp2_fu_specz: PRIV_Z, edp2_fu_szmark: MARK, ...HOST, edp2_fu_hconf: 'visual B', edp2_salt_tns: '2025zz', edp2_salt_nsig5: 9, edp2_salt_nights: 20, edp2_salt_dmu: 0.1, edp2_fu_dmuerr: 0.3, edp2_fu_szsrc: PRIV_SRC, edp2_fu_sztier: 'S1', edp2_fu_flags: 'peak_fit_only;large_offset', edp2_fu_recheck: 'two fits disagree',
    edp2_fu_zalt: 0.6, edp2_fu_img: 'nuclear', edp2_fu_sptype: 'Ia (secure)' }),
  row({ ...base, name: '771000000000000002', prefix: 'DP2', type: null, shard: 10000, edp2_id: '771000000000000002', edp2_salt_z: 0.2, edp2_salt_tns: 'AT 2025ad',
    edp2_fu: 'unselected', edp2_fu_lvl: 'unselected', edp2_fu_why: 'neither model fits', edp2_fu_nochk: 'image', edp2_fu_orig: 'ORIGIN U', edp2_fu_nid: 'N007', edp2_fu_fit: 'free', edp2_fu_s: 1.0, edp2_fu_specz: 0.25,
    edp2_fu_szmark: MARK, edp2_fu_szsrc: PRIV_SRC }),       // a marked spec-z, but a free-z fit
];
const meta = { mode: 'private', team: true, sources: {}, followup: { n: 4, n_samples: 3, by_level: { gold: 2, gold_R: 0, wide: 1, supplement: 0, unselected: 1 }, by_cls: { 'gold-ok': 1, 'gold-look': 1, 'wide-ok': 1, unselected: 1 },
  classes: ['gold-ok', 'gold-look', 'wide-ok', 'unselected'], by_status: { ok: 2, look: 1 }, n_hubble: 1, n_zalt: 1, n_new: 2, n_specz: 3, n_on_tns: 2, n_new_rows: 1,
  n_sptype: 1, s_pass: 2.79, s_sp_pass: 6.38, texts: { about: '<p>SAMPLE TEXT</p>{tmpl}<a href="#/samples/hubble">H</a>', tides: { A: 'bright', B: 'bright, a flag' }, tides_note: 'TIDES NOTE.', hubble: 'HUBBLE NOTE.', sptype_note: 'NOTE A, NOTE B', typed: 'TYPED X', old: { P1a: 'OLD ONE', P3: 'OLD THREE' } } } };

function setup() {
  const app = load(['app.js', 'gif.js', 'anim.js', 'filters.js', 'object.js', 'sky.js', 'home.js', 'samples.js', 'about.js']);
  const X = app.X, S = X.S;
  S.meta = JSON.parse(JSON.stringify(meta)); S.cols = cols; S.rows = rows.map(r => r.slice()); S.N = rows.length; S.isPrivate = true; S.srcKeys = [];
  cols.forEach((c, j) => { S.C[c] = j; });
  rows.forEach((r, i) => { S.byName.set(String(r[0]), i); S.rids[i] = []; S.search[i] = '|' + r[0] + '|'; S.nameKey[i] = X.U.tnsNameKey(r[0]); });
  S.nDp2Only = 2; S.nTns = 4;
  X.F.init();
  return { X, S, F: X.F, app };
}
function run(F, q) { F.state = F.fromParams(new URLSearchParams(q)); return F.evaluate(); }
const names = (S, idx) => Array.from(idx, i => S.rows[i][0]);
// values made in the vm context carry its Array prototype: compare plain copies
const eq = (a, b, m) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, m);

// ---- helpers and the class facet
let app, { X, S, F } = setup();
eq(['gold-look', 'gold_R-ok', 'supplement', 'unselected', 'P1a', 'gold', 'supplement-ok', 'x', null].map(c => X.fuLevel(c)), ['gold', 'gold_R', 'supplement', 'unselected', null, null, null, null, null]);
eq(['gold-look', 'supplement', 'gold-maybe'].map(c => X.fuStatus(c)), ['look', null, null]);
eq(['gold_R-hold', 'unselected'].map(c => X.fuName(c)), ['Gold-R · hold', 'Not selected']);
const order = ['gold-ok', 'gold-look', 'gold-hold', 'gold_R-ok', 'wide-ok', 'wide-hold', 'supplement', 'unselected'];
eq(order.slice().reverse().sort((a, b) => X.fuRank(a) - X.fuRank(b)), order, 'rank: level, then ok, look, hold');
order.forEach(c => assert(X.fuTip(c).length > 40 && !/undefined/.test(X.fuTip(c))));
const fu = F.byId.fu;
eq(fu.values.map(v => v.v), ['gold-ok', 'gold-look', 'wide-ok', 'unselected', '__none__'], 'classes in list order');
eq(fu.values.filter(v => v.head).map(v => [v.lvl, v.head]), [['gold', 'Gold'], ['wide', 'Wide'], ['unselected', 'Not selected']], 'one heading per level');
eq(F.fuByLevel.gold, ['gold-ok', 'gold-look']);
eq(names(S, run(F, 'fu=gold-ok').result), ['2025aa'], 'deep link fu=gold-ok');
eq(names(S, run(F, 'fu=gold-ok&fu=gold-look').result).sort(), ['2025aa', '2025ab'], 'a level is its classes');
eq(names(S, run(F, 'fuhub=1').result), ['2025aa'], 'Hubble set filter');
eq(names(S, run(F, 'fuold=P3').result), ['771000000000000001'], 'December 18 class filter');
eq(names(S, run(F, 'fuold=new').result), ['771000000000000002'], 'not on the December 18 list');
eq(names(S, run(F, 'fuorig=ORIGIN+E').result), ['771000000000000001'], 'origin filter');
assert.strictEqual(run(F, 'fu=__none__').result.length, 2, 'rows off the list');
eq(names(S, run(F, 'sort=edp2_fu').result).slice(0, 4), ['2025aa', '2025ab', '771000000000000001', '771000000000000002'], 'class sort, gold first');
eq(names(S, run(F, 'sort=edp2_fu_s').result).slice(0, 2), ['2025aa', '771000000000000001'], 'typing score sort, high first');
eq(Array.from(F.toParams(F.fromParams(new URLSearchParams('fu=gold-look&fuhub=0'))).entries()).filter(e => /^fu/.test(e[0])), [['fu', 'gold-look'], ['fuhub', '0']], 'URL round trip');

// every team filter of the list has a place in the Explore rail
const rail = fs.readFileSync(path.join(docs, 'explore.js'), 'utf8');
Object.keys(F.byId).filter(k => /^fu/.test(k)).forEach(k => assert(rail.includes("facetShell('" + k + "'") && rail.includes(k + ": '"), k + ' is in the rail and in the locked-link notice'));

// ---- no wording of one layer in the public code: a mark, an origin or a class label comes with the data
const code = fs.readdirSync(docs).filter(n => /\.(js|html|css)$/.test(n)).map(n => fs.readFileSync(path.join(docs, n), 'utf8')).join('\n');
assert(!/not[ ]public|non[-]public|must not be[ ]passed/i.test(code), 'public code speaks of ' + (code.match(/not[ ]public|non[-]public|must not be[ ]passed/i) || [])[0]);
eq(names(S, run(F, 'futides=A').result), ['2025aa'], 'TiDES tier filter');
eq(names(S, run(F, 'futides=0').result).length, 3, 'list events that are no addition');
assert(F.byId.futides.values.map(v => v.label).join().includes('Tier B · bright, a flag') && F.byId.futides.note === 'TIDES NOTE.');
assert.strictEqual(F.byId.sz.get(4), PRIV_Z);

// ---- object page: values always shown, with the hint
{ // flux range: one very uncertain point far away must not squeeze the light curve, and it is counted; without a model nothing changes
  const p = [{ y: 100, ey: 10 }, { y: 900, ey: 20 }, { y: -9000, ey: 4000 }], m = [0, 1000], r = X.yRange(p, 'flux', m);
  assert(r.range[0] > -200 && r.range[1] < 1200 && r.nOut === 1, 'range by the model and the good points: ' + r.range + ' ' + r.nOut);
  assert(X.yRange(p, 'flux', []).range[0] < -13000 && X.yRange(p, 'flux', []).nOut === 0, 'no model: every point counts');
  assert.strictEqual(X.yRange([{ y: 500, ey: 900 }], 'flux', m).nOut, 0, 'uncertain, but inside'); assert(X.yRange([{ y: 5000, ey: 900 }], 'flux', m).range[1] < 1200, 'only uncertain points: the model sets the range');
  assert(X.yRange([{ y: 21, ey: 0.2 }, { y: 24, ey: 9 }], 'mag', [20]).range[0] > 24, 'magnitudes as before');
}
let card = X.objectCards.fu(4);
assert(card.includes('0.3123') && card.includes(PRIV_SRC + ' · ' + MARK), 'a redshift is shown with the text on its use');
assert(card.includes('Typing score at the spectroscopic z') && card.includes('far from the chosen host') && card.includes('two fits disagree') && card.includes('Another redshift that fits') && card.includes('Redshift from the light curve alone') && card.includes('0.338') && card.includes('0.31 – 0.42') && card.includes('First gold rule not met'));
assert(card.includes('Near the host nucleus'));
assert(card.includes('Type from a spectrum') && card.includes('Ia (secure)') && card.includes('NOTE A, NOTE B'), 'type from a spectrum, its text from the data');
assert(card.includes('Wide · ok') && card.includes('OLD THREE') && card.includes('ORIGIN E'), 'a spectrum type does not change the sample shown; the earlier class is given');
assert(!X.objectCards.fu(0).includes('Type from a spectrum'), 'no type, no fact');
let salt = X.objectCards.salt(4);
assert(salt.includes('fixed at the spectroscopic z') && salt.includes('0.3123') && salt.includes(MARK), 'SALT card names the fit and the text on the redshift');
// points and residual (report of 2026-12-22, points 2 and 4)
salt = X.objectCards.salt(0);
assert(salt.includes('Points more than 5 sigma above the zero level') && /56 <span class="muted">of 60 nightly points in the fit/.test(salt) && !salt.includes('Nights with'), 'points above the zero level, of the points in the fit');
assert(salt.includes('Distance from the Gold median') && salt.includes('−0.92') && salt.includes('± 0.40') && salt.includes('more than 0.5 mag and 3 sigma from the Gold median: status look') && salt.includes('Never used to select') && salt.includes('positive means fainter'));
assert(salt.includes('Peak magnitude mB') && salt.includes('21.50'));
for (let i = 0; i < S.N; i++) assert(!/Ia-consistent/i.test(X.objectCards.salt(i)), 'no Ia-consistent line');
(function () { const w = S.rows[0][S.C.edp2_fu]; S.rows[0][S.C.edp2_fu] = 'gold-hold'; assert(!/Gold median|residual/i.test(X.objectCards.salt(0)), 'no residual on an event on hold'); S.rows[0][S.C.edp2_fu] = w; })();
assert(X.objectCards.salt(2).includes('Nights with |flux| ≥ 5 errors') && !X.objectCards.salt(2).includes('status look'), 'rows outside the list: the count they have, and no rule of the list');
// the host of the list (point 1)
let host = X.objectCards.host(0);
assert(host.indexOf('LS-DR10') > 0 && host.includes('10.000500') && host.includes('20.12') && host.includes('some table') && host.indexOf('LS-DR10') < host.indexOf('AUTO-1') && host.includes('<details class="card host-auto">') && host.includes('not used for the samples'), 'the host of the list first; the automatic one below, closed and labelled');
host = X.objectCards.host(1);
assert(host.indexOf('No host found') > 0 && host.includes('Between two galaxies') === false && host.includes('between two galaxies') && host.indexOf('No host found') < host.indexOf('host-auto'));
assert(X.objectCards.host(4).includes('visual B: probable'));
// TiDES
card = X.objectCards.fu(0);
assert(card.includes('TiDES addition') && card.includes('Tier A') && card.includes('bright') && card.includes('TIDES NOTE.') && !X.objectCards.fu(1).includes('TiDES'));
assert.strictEqual(X.objectCards.salt(1), '', 'a list row without a fit has no SALT card');
card = X.objectCards.fu(1);
assert(card.includes('Gold · look') && card.includes('another redshift fits better') && card.includes('no fit is shown'), 'fit-free card, with the reason of its status');
card = X.objectCards.fu(5);
assert(card.includes('Not selected') && card.includes('neither model fits') && card.includes('no status is given') && card.includes('Not checked') && !card.includes('>Status<'), 'outside the samples: checks, no status');
card = X.objectCards.fu(0);
assert(card.includes('OzDES') && card.includes('Hubble set') && !card.includes('MARK'), 'a redshift without a mark has no text');
assert(X.objectCards.salt(2).includes('Tier <b>Good</b>'), 'September-only rows keep the old card');
assert.strictEqual(X.objectCards.fu(2), '');
const hero = X.objectCards.hero(4);
assert(hero.includes('DP2 Wide · ok') && hero.includes(MARK) && hero.includes('TNS 2025zz'), 'DP2 hero pill, z and TNS name');
assert(X.objectCards.hero(5).includes('#/object/2025ad'), 'TNS object on this site links inside');
assert(X.objectCards.hero(0).includes('DP2 Gold · ok') && !/edp2_fu/.test(X.objectCards.hero(0)), 'TNS hero: pill, no raw follow-up columns');

// ---- Home and About
const P = X.samples;
let smp = P.resolve('gold');
eq(names(S, smp.rows), ['2025aa', '2025ab'], 'sample gold is its classes');
assert.strictEqual(P.query(smp), 'fu=gold-ok&fu=gold-look');
eq(names(S, run(F, P.query(smp, 'edp2_fu')).result), ['2025aa', '2025ab'], 'the sample as an Explore list, in gallery order');
eq(names(S, P.resolve('gold-look').rows), ['2025ab'], 'one class');
eq(names(S, P.resolve('hubble').rows), ['2025aa'], 'Hubble set');
eq(names(S, run(F, P.query(P.resolve('hubble'))).result), ['2025aa'], 'Hubble set as an Explore list');
eq(names(S, P.resolve('tides').rows), ['2025aa'], 'TiDES additions'); eq(names(S, run(F, P.query(P.resolve('tides'))).result), ['2025aa'], 'and as an Explore list');
assert.strictEqual(P.resolve('nonsense').key, 'gold', 'unknown sample: the first level');
assert.strictEqual(P.resolve('P1').key, 'gold', 'an address of the earlier list opens the first sample');
assert.strictEqual(P.resolve(null).key, 'gold');
eq([P.resolve('unselected').rows.length, P.resolve('unselected').cls], [1, null]);
assert(P.tab('gold').includes('#/samples/gold"') && P.tab('gold').includes('strict light curve, typing passes') && !P.tab('gold').includes('undefined'));
// the sky card keeps every chip of the TNS page's and adds two that follow the sample
const sky = P.sky, tnsIds = X.skyPanel({ id: 't' }).chips().map(d => d.id);
for (const key of ['gold', 'gold-ok', 'hubble', 'tides', 'wide', 'unselected']) {
  P.state.cur = P.resolve(key);
  const chips = sky.chips();
  eq(chips.map(d => d.id), ['smp', 'smprest'].concat(tnsIds), 'two new chips, the others unchanged');
  for (const a of chips) for (const b of chips) {
    sky.on = { [a.id]: true, [b.id]: true };
    const sel = names(S, sky.evaluate().sel).sort(), fuOnly = /^(smp|smprest|fu|fuG)$/;
    if (sel.length && fuOnly.test(a.id) && fuOnly.test(b.id)) eq(names(S, run(F, sky.link().split('?')[1]).result).sort(), sel, key + ': ' + a.id + ' + ' + b.id + ' opens the same rows in Explore');
  }
  sky.on = { smp: true }; const n = sky.evaluate().sel.length;
  sky.on = { smprest: true }; assert.strictEqual(n + sky.evaluate().sel.length, 4, 'sample and rest make the list');
}
sky.on = {};
assert.strictEqual(sky.evaluate().active, false, 'nothing chosen: every transient, as on the TNS page');
P.state.cur = null;
let gc = P.card(4);
assert(gc.includes('0.3123') && gc.includes('spec, MARK A') && gc.includes('Ia (secure)') && gc.includes('NOTE A'), 'gallery card: redshift and type with their texts');
assert(P.card(0).includes('0.0512') && !P.card(0).includes('zpriv'), 'public spec-z on a card');
const item = { t0: 60790, dt: 2, m: { g: [0, 50, 100, 60, 20] }, p: { g: [[4, 98, 5, 1], [6, 300, 5, 0], [2, 40, 80, 1]] } };
const svg = P.lcSvg(item, 60794);
assert(svg.includes('<circle') && svg.includes('l5 5m0 -5l-5 5') && svg.includes('peak') && !/NaN|undefined/.test(svg), 'card light curve: point, clipped point, peak');
assert.strictEqual((svg.match(/<circle/g) || []).length, 2, 'a point with an error above half the model peak is not drawn (the second circle is the hidden mark of the animation)');
assert(/data-map="-15,/.test(svg) && svg.includes('class="now" r="4.5" display="none"'), 'the card tells the animation where a night lies on its light curve');
assert.strictEqual(P.lcSvg({}, null), '', 'no fit: no curve');
(function () {                       // ticks are rest-frame days: at z = 1 the +20 tick is 40 days after peak
  const long = { t0: 60790, dt: 2, m: { g: Array.from({ length: 60 }, () => 50) }, p: { g: [] } }, X20 = z => +/<text x="([\d.]+)"[^>]*>\+20</.exec(P.lcSvg(long, 60800, z))[1];
  assert(Math.abs((X20(1) - 300 * 25 / 148) / (X20(0) - 300 * 25 / 148) - 2) < 0.01, 'ticks in rest-frame days');
})();
assert.strictEqual(run(F, '').sortKey, 'edp2_fu', 'Explore lists the samples first by default');
eq(names(S, F.last.result).slice(0, 3), ['2025aa', '2025ab', '771000000000000001']);
const html1 = (function () { const a = setup(); a.X.views.about.init(); return Object.values(a.app.views).map(e => e.innerHTML).join(''); })();
assert(html1.includes('<p>SAMPLE TEXT</p>') && html1.includes('#/samples/hubble') && !html1.includes('{tmpl}') && !html1.includes('undefined'), 'About: the text of the data, once');
assert(html1.indexOf('<h2>DP2 supernova samples') < html1.indexOf('How to use it') && html1.split('<h2>DP2 supernova samples').length === 2, 'About: the samples come first, once');

// ---- the group layer (build/group_layer.py): fewer columns and counts, and no wording of the team layer
const GOUT = ['edp2_fu_orig', 'edp2_fu_nid', 'edp2_fu_old', 'edp2_fu_szmark', 'edp2_fu_recheck', 'edp2_fu_flags', 'edp2_fu_sptype'], gc2 = cols.filter(c => !GOUT.includes(c)), at = c => cols.indexOf(c);
const grows = rows.map(r => r.slice()).filter(r => r[at('edp2_fu')] !== 'unselected');
grows[4][at('edp2_salt_z')] = 0.3377; ['edp2_fu_specz', 'edp2_fu_szsrc', 'edp2_fu_sztier', 'edp2_fu_ssp'].forEach(c => { grows[4][at(c)] = null; }); grows[4][at('edp2_fu_fit')] = 'free';
grows.forEach(r => { if (r[at('edp2_fu')]) Object.keys(AUTO).forEach(c => { r[at(c)] = null; }); });           // docs/team.js T.apply
const gmeta = { mode: 'private', team: true, group: true, sources: {}, hosts: {}, followup: { n: 3, n_samples: 3, levels: ['gold', 'wide'], by_level: { gold: 2, wide: 1 }, by_cls: { 'gold-ok': 1, 'gold-look': 1, 'wide-ok': 1 },
  classes: ['gold-ok', 'gold-look', 'wide-ok'], by_status: { ok: 2, look: 1 }, n_hubble: 1, n_zalt: 1, n_new: 1, n_specz: 1, n_on_tns: 2, n_new_rows: 0, s_pass: 2.79, s_sp_pass: 6.38, texts: { about: '<p>GROUP TEXT</p>{tmpl}', tides: { A: 'bright' }, tides_note: 'TIDES NOTE.' } } };
({ X, S, F, app } = (function () {
  const a = load(['app.js', 'gif.js', 'anim.js', 'filters.js', 'object.js', 'sky.js', 'home.js', 'samples.js', 'about.js']), T = a.X.S;
  T.meta = JSON.parse(JSON.stringify(gmeta)); T.cols = gc2; T.rows = grows.map(r => r.filter((v, j) => gc2.includes(cols[j]))); T.N = grows.length; T.isPrivate = true; T.srcKeys = [];
  gc2.forEach((c, j) => { T.C[c] = j; });
  grows.forEach((r, i) => { T.byName.set(String(r[0]), i); T.rids[i] = []; T.search[i] = '|' + r[0] + '|'; T.nameKey[i] = a.X.U.tnsNameKey(r[0]); });
  T.nDp2Only = 1; T.nTns = 4; a.X.F.init();
  return { X: a.X, S: T, F: a.X.F, app: a };
})());
eq(Object.keys(F.byId).filter(k => /^fu/.test(k)).sort(), ['fu', 'fuhub', 'fus', 'futides', 'futmpl'], 'no December 18 class and no origin filter');
eq(names(S, run(F, 'futmpl=1').result), ['2025aa'], 'events with a supernova-free template');
assert(X.samples.card(0).includes('SN-free template <b>gr</b>') && !X.samples.card(1).includes('SN-free'), 'the mark on the gallery card');
assert.strictEqual(run(F, 'fuold=P1a&fuorig=list').result.length, S.N, 'links with those filters show everything');
const NOT = /MARK A|LABEL END|NOTE A|December 18|earlier class|How it was found|Minor flags|re-search|undefined|NaN/i;
for (let i = 0; i < S.N; i++) for (const k of ['fu', 'salt', 'hero', 'host']) { const h = X.objectCards[k](i); assert(!NOT.test(h), k + ' card of row ' + i + ': ' + (h.match(NOT) || [])[0]); }
assert(X.objectCards.fu(4).includes('Wide · ok') && X.objectCards.salt(4).includes('photometric') && X.objectCards.fu(0).includes('OzDES'));
assert(!X.objectCards.host(0).includes('host-auto') && !X.objectCards.host(0).includes('AUTO-1') && X.objectCards.host(0).includes('10.000500'), 'group layer: the host of the list and no other');
for (let i = 0; i < S.N; i++) assert(!NOT.test(X.samples.card(i)), 'gallery card ' + i);
eq(['gold', 'wide', 'supplement', 'unselected', 'hubble'].map(k => X.samples.resolve(k).key), ['gold', 'wide', 'gold', 'gold', 'hubble'], 'levels without events open the first sample');
X.views.about.init();
const gabout = Object.values(app.views).map(e => e.innerHTML).join('');
assert(!NOT.test(gabout), 'About: ' + (gabout.match(NOT) || [])[0]);
assert(gabout.includes('<p>GROUP TEXT</p>') && !gabout.includes('SAMPLE TEXT'), 'About: the text of this layer');

(function () {
  const q = S.rows.findIndex(r => r[S.C.edp2_fu_pzq] === 'poor or not screened'), h = X.objectCards.fu(q), w = S.rows[q][S.C.edp2_fu_pzq];
  assert(q >= 0 && /68% range · <strong>poor or not screened<\/strong> · not used by the fit/.test(h), 'the photo-z line says when it did not pass the screen');
  S.rows[q][S.C.edp2_fu_pzq] = 'screened'; assert(!/screened/.test(X.objectCards.fu(q)), 'and nothing when it did'); S.rows[q][S.C.edp2_fu_pzq] = w;
})();
// ---- zero levels of the shown fit and templates without supernova light (build/dp2_extras.py)
const lcs = { edp2_night: { t: [60800, 60801, 60840, 60850, 60799, 60850], b: ['g', 'g', 'g', 'g', 'g', 'r'], f: [1, 1, 1, 1, 1, 1], e: [1, 1, 1, 1, 1, 1], k: [1, 1, 1, 1, 1, 1], l: [], x: ['n=1', 'n=2', 'n=1', 'n=1', 'n=1; not used by the fit (outlier clip)', 'n=1'] },
  edp2_salt: { t0: 60820, dt: 2, m: { g: [-500, 500, 1500, null], r: [40, 140] }, bl: { g: -500, r: 40 }, ble: { g: 12.3 }, pre: { g: 2, r: 0 } } };
const zr = X.objectCards.zero(0, lcs);
eq(zr.rows, [{ b: 'g', zero: -500, err: 12.3, peak: 2000, n: 4, pre: 2 }, { b: 'r', zero: 40, peak: 100, n: 1, pre: 0 }], 'clipped nights left out');
assert(/−500 <span class="muted">± 12<\/span>/.test(zr.html) && zr.html.includes('−25%') && zr.html.includes('nights before the supernova') && zr.html.includes('the fit alone') && zr.html.includes('A negative value means supernova light in the DP2 template') && !/NaN|undefined/.test(zr.html));
assert(X.objectCards.salt(0).includes('zero-slot') && !X.objectCards.salt(2).includes('zero-slot'), 'for the events of the samples only');
const th = X.objectCards.templates(0, { g: { im: 'data:image/webp;base64,AAAA', n: 2, w: 0.95, f: 1000, e: 90, s: 1.83 }, r: { im: 'data:image/webp;base64,BBBB', n: 12, w: 0.1, f: -30, e: 60, s: 1.7 } });
assert(th.includes('Our template') && th.includes('2 visits before the supernova, one of them with 95% of the weight') && th.includes('1,000 ± 90 nJy') && th.includes('50% of the peak') && th.includes('−30%') && !/NaN|undefined/.test(th), 'template panel');
// ---- animations (docs/anim.js, build/dp2_anim.py): phases from the fit of the layer, honest reasons, flux of the ring
{
  const A = X.anim, L = { t0: 60800, dt: 10, m: [0, 100, 50] }, md = A.lc.modelAt(L.t0, L.dt, L.m);
  assert(!A.has(0) && A.panelHtml(0) === '', 'without the shard number in the counts there is no panel');
  S.meta.followup.anim0 = 10040;
  assert(A.has(0) && !A.has(1) && A.panelHtml(0).includes('anim-slot') && A.panelHtml(1) === '');
  assert(Math.abs(A.day(0, 60850 + 1.06 * 12) - 12) < 1e-9, 'rest-frame days from peak of the shown fit');
  eq([md(60790), md(60805), md(60815), md(60900)], [0, 50, 75, 50]);
  eq([A.lc.fluxAt([[60805.2, 77]], md, 60805), A.lc.fluxAt([[60806, 77]], md, 60805)], [77, 50], 'the point of that night, else the model');
  assert(/verified in g, r only/.test(A.whyNone(0, 'i', 5)) && /no night before/.test(A.whyNone(1, 'i', 0)) && /one night before/.test(A.whyNone(1, 'i', 1)) && /No template of our own is shown/.test(A.whyNone(1, 'i', 3)) && /shown below/.test(A.whyNone(0, 'r', 5)));
  eq([A.gapText([]), A.gapText(undefined)], ['', '']);
  assert(/^A bright star 11″ north of the event is missing in the DP2 template/.test(A.gapText([[1.3, 10.6, 3]])) && /^Bright stars 13″ southeast and 10″ west of the event are missing/.test(A.gapText([[9.1, -9.7, 3.6], [-10, 0.5, 2]])), 'the gap in words: east is positive');
  { const j = S.C.edp2_fu_hnote, old = S.rows[0][j]; S.rows[0][j] = 'the catalogue source next to the event is a star (Gaia proper motion)';
    eq([/^The bright source beside the crosshair is a star/.test(A.starText(0, 0.86)), A.starText(0, 0.5), A.starText(0), A.starText(1, 0.9)], [true, '', '', '']); S.rows[0][j] = old; }
}
// ---- one sample only, without events on hold: the texts follow
{
  const a = load(['app.js', 'gif.js', 'anim.js', 'filters.js', 'object.js', 'sky.js', 'home.js', 'samples.js', 'about.js']), T = a.X.S, keep = grows.filter(r => /^gold-|^$/.test(r[at('edp2_fu')] || ''));
  T.meta = JSON.parse(JSON.stringify(gmeta)); Object.assign(T.meta.followup, { n: 2, n_samples: 2, levels: ['gold'], by_level: { gold: 2 }, by_cls: { 'gold-ok': 1, 'gold-look': 1 }, classes: ['gold-ok', 'gold-look'] });
  T.cols = gc2; T.rows = keep.map(r => r.filter((v, j) => gc2.includes(cols[j]))); T.N = keep.length; T.isPrivate = true; T.srcKeys = []; gc2.forEach((c, j) => { T.C[c] = j; });
  keep.forEach((r, i) => { T.byName.set(String(r[0]), i); T.rids[i] = []; T.search[i] = '|' + r[0] + '|'; T.nameKey[i] = a.X.U.tnsNameKey(r[0]); });
  T.nDp2Only = 0; T.nTns = keep.length; a.X.fitSampleText(); a.X.F.init(); a.X.views.about.init();
  const t = Object.values(a.app ? a.app.views : a.views).map(e => e.innerHTML).join('') + a.X.F.byId.fu.note + a.X.F.byId.fuhub.note + [0, 1].map(i => a.X.objectCards.fu(i) + a.X.samples.card(i)).join('');
  assert(!/Gold-R|gold_R|Wide|wide sample|three samples|on hold|>hold<|hold:/.test(t), 'one sample: ' + (t.match(/Gold-R|gold_R|Wide|wide sample|three samples|on hold|>hold<|hold:/) || [])[0]);
  assert(t.includes('DP2 supernova sample <span'));
}
console.log('DP2 samples UI: facets, deep links, sorting, object cards, hosts, points, residual, TiDES, Home and About, group layer pass');
