/* DP2 supernova samples on the site (team layer): filters, deep links, sorting, the non-public redshift switch
 * (K.FU_PRIVATE_Z_IN_TABLES, both settings) and the object, Home and About renderers.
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
  'edp2_salt', 'edp2_salt_z', 'edp2_salt_zerr', 'edp2_salt_x1', 'edp2_salt_c', 'edp2_salt_dmu', 'edp2_salt_iac', 'edp2_salt_tns', 'edp2_salt_tnssep', 'edp2_salt_tnstype',
  'edp2_fu', 'edp2_fu_lvl', 'edp2_fu_st', 'edp2_fu_hub', 'edp2_fu_old', 'edp2_fu_why', 'edp2_fu_fail', 'edp2_fu_pre', 'edp2_fu_zfree', 'edp2_fu_pz', 'edp2_fu_pzlo', 'edp2_fu_pzhi', 'edp2_fu_pzsrc', 'edp2_fu_nochk', 'edp2_fu_orig', 'edp2_fu_nid', 'edp2_fu_id', 'edp2_fu_fit', 'edp2_fu_s', 'edp2_fu_ssp', 'edp2_fu_cc', 'edp2_fu_img',
  'edp2_fu_specz', 'edp2_fu_szpub', 'edp2_fu_szsrc', 'edp2_fu_sztier', 'edp2_fu_zalt', 'edp2_fu_flags', 'edp2_fu_recheck', 'edp2_fu_note', 'edp2_fu_snr',
  'edp2_fu_sptype'];
function row(o) { return cols.map(c => (c in o ? o[c] : null)); }
const base = { prefix: 'SN', ra: 10, dec: -40, type: 'SN Ia', group: 'G', disc_mjd: 60800, disc_mag: 20, region: 'WFD', shard: 0 };
const PRIV_Z = 0.31234, PRIV_SRC = 'SURVEY X (not public)';
const rows = [
  row({ ...base, name: '2025aa', z: 0.05, edp2_salt: 'strict', edp2_salt_z: 0.06, edp2_fu: 'gold-ok', edp2_fu_lvl: 'gold', edp2_fu_st: 'ok', edp2_fu_hub: true, edp2_fu_old: 'P1a', edp2_fu_orig: 'list',
    edp2_fu_fit: 'specz', edp2_fu_zfree: 0.06, edp2_fu_pre: '2+', edp2_fu_s: 40.2, edp2_fu_cc: 'Ib', edp2_fu_img: 'clean', edp2_fu_specz: 0.0512, edp2_fu_szpub: true, edp2_fu_szsrc: 'OzDES', edp2_fu_sztier: 'S1' }),
  row({ ...base, name: '2025ab', edp2_fu: 'gold-look', edp2_fu_lvl: 'gold', edp2_fu_st: 'look', edp2_fu_hub: false, edp2_fu_old: 'NP1b', edp2_fu_why: 'another redshift fits better', edp2_fu_orig: 'known_z', edp2_fu_nid: 'E001', edp2_fu_fit: null, edp2_fu_s: 5.5 }),
  row({ ...base, name: '2025ac', type: null, edp2_salt: 'good', edp2_salt_z: 0.4 }),                                   // September only
  row({ ...base, name: '2025ad', type: null }),                                                                        // not a candidate
  row({ ...base, name: '771000000000000001', prefix: 'DP2', type: null, shard: 10000, edp2_id: '771000000000000001', edp2_salt: 'broad', edp2_salt_z: PRIV_Z,
    edp2_fu: 'wide-ok', edp2_fu_lvl: 'wide', edp2_fu_st: 'ok', edp2_fu_hub: false, edp2_fu_old: 'P3', edp2_fu_fail: 'x1 error below 0.5', edp2_fu_zfree: 0.3377, edp2_fu_pz: 0.35, edp2_fu_pzlo: 0.31, edp2_fu_pzhi: 0.42, edp2_fu_pzsrc: 'DP2 (FlexZBoost)', edp2_fu_orig: 'extended', edp2_fu_fit: 'specz', edp2_fu_s: 9.1, edp2_fu_ssp: 12.0,
    edp2_fu_specz: PRIV_Z, edp2_fu_szpub: false, edp2_fu_szsrc: PRIV_SRC, edp2_fu_sztier: 'S1', edp2_fu_flags: 'peak_fit_only;large_offset', edp2_fu_recheck: 'two fits disagree',
    edp2_fu_zalt: 0.6, edp2_fu_img: 'nuclear', edp2_fu_sptype: 'Ia (secure)' }),
  row({ ...base, name: '771000000000000002', prefix: 'DP2', type: null, shard: 10000, edp2_id: '771000000000000002', edp2_salt_z: 0.2, edp2_salt_tns: 'AT 2025ad',
    edp2_fu: 'unselected', edp2_fu_lvl: 'unselected', edp2_fu_why: 'neither model fits', edp2_fu_nochk: 'image', edp2_fu_orig: 'uniform', edp2_fu_nid: 'N007', edp2_fu_fit: 'free', edp2_fu_s: 1.0, edp2_fu_specz: 0.25,
    edp2_fu_szpub: false, edp2_fu_szsrc: PRIV_SRC }),       // non-public spec-z, but a free-z fit: its SALT z is not the spec-z
];
const meta = { mode: 'private', team: true, sources: {}, followup: { n: 4, n_samples: 3, by_level: { gold: 2, gold_R: 0, wide: 1, supplement: 0, unselected: 1 }, by_cls: { 'gold-ok': 1, 'gold-look': 1, 'wide-ok': 1, unselected: 1 },
  classes: ['gold-ok', 'gold-look', 'wide-ok', 'unselected'], by_status: { ok: 2, look: 1 }, n_hubble: 1, n_hubble_public: 1, n_zalt: 1, n_new: 2, n_specz: 3, n_specz_public: 1, n_specz_private: 2, n_on_tns: 2, n_new_rows: 1,
  n_sptype: 1, sptype_src: 'SURVEY X spectrum (not public)', s_pass: 2.79, s_sp_pass: 6.38 } };

function setup(inTables) {
  const app = load(['app.js', 'filters.js', 'object.js', 'sky.js', 'home.js', 'samples.js', 'about.js']);
  const X = app.X, S = X.S;
  X.K.FU_PRIVATE_Z_IN_TABLES = inTables;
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

// ---- the owner's setting (2026-12-18): non-public redshifts in tables
assert.strictEqual(load(['app.js']).X.K.FU_PRIVATE_Z_IN_TABLES, true, 'switch is on in docs/app.js');

// ---- helpers and the class facet
let { X, S, F } = setup(false);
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
eq(names(S, run(F, 'fuorig=extended').result), ['771000000000000001'], 'origin filter');
assert.strictEqual(run(F, 'fu=__none__').result.length, 2, 'rows off the list');
eq(names(S, run(F, 'sort=edp2_fu').result).slice(0, 4), ['2025aa', '2025ab', '771000000000000001', '771000000000000002'], 'class sort, gold first');
eq(names(S, run(F, 'sort=edp2_fu_s').result).slice(0, 2), ['2025aa', '771000000000000001'], 'typing score sort, high first');
eq(Array.from(F.toParams(F.fromParams(new URLSearchParams('fu=gold-look&fuhub=0'))).entries()).filter(e => /^fu/.test(e[0])), [['fu', 'gold-look'], ['fuhub', '0']], 'URL round trip');

// every team filter of the list has a place in the Explore rail
const rail = fs.readFileSync(path.join(docs, 'explore.js'), 'utf8');
Object.keys(F.byId).filter(k => /^fu/.test(k)).forEach(k => assert(rail.includes("facetShell('" + k + "'") && rail.includes(k + ": '"), k + ' is in the rail and in the locked-link notice'));

// ---- switch off (default): non-public redshifts stay out of tables, filters and sorting
assert.strictEqual(X.K.FU_PRIVATE_Z_IN_TABLES, false);
assert(X.hideSpecz(4) && X.hideSaltZ(4), 'fixed at a non-public z: both hidden');
assert(X.hideSpecz(5) && !X.hideSaltZ(5), 'non-public spec-z, free-z fit: only the spec-z is hidden');
assert(!X.hideSpecz(0) && !X.hideSaltZ(0));
const sz = F.byId.sz;
assert.strictEqual(sz.get(4), null, 'left out of the SALT-z histogram and filter');
assert.strictEqual(sz.get(5), 0.2);
assert(!names(S, run(F, 'sz=0.3..0.32').result).includes('771000000000000001'), 'a z range cannot reveal it');
const zs = names(S, run(F, 'sort=edp2_salt_z&dir=asc').result);
assert.strictEqual(zs[zs.length - 1] === '771000000000000001' || zs.indexOf('771000000000000001') > zs.indexOf('2025ac'), true, 'sorted with the empty values');
const zz = names(S, run(F, 'sort=z&dir=desc').result);
assert(zz.indexOf('771000000000000001') > zz.indexOf('771000000000000002'), 'redshift sort skips the hidden SALT z');
assert(sz.bg.reduce((a, b) => a + b, 0) === 3, 'histogram counts only visible values');

// ---- object page: values always shown, with the hint
let card = X.objectCards.fu(4);
assert(card.includes('0.3123') && card.includes(PRIV_SRC) && card.includes('not public, do not redistribute'), 'sample card shows the non-public z with its label');
assert(card.includes('Typing score at the spectroscopic z') && card.includes('far from the chosen host') && card.includes('two fits disagree') && card.includes('Another redshift that fits') && card.includes('Redshift from the light curve alone') && card.includes('0.338') && card.includes('0.31 – 0.42') && card.includes('First gold rule not met'));
assert(card.includes('Near the host nucleus'));
assert(card.includes('Type from a spectrum') && card.includes('Ia (secure)') && card.includes('SURVEY X spectrum (not public), do not redistribute'), 'type from a spectrum, label from meta');
assert(card.includes('Wide · ok') && card.includes('silver reserve'), 'a spectrum type does not change the sample shown; the earlier class is given');
assert(!X.objectCards.fu(0).includes('Type from a spectrum'), 'no type, no fact');
S.meta.followup.sptype_src = undefined;
assert(X.objectCards.fu(4).includes('>spectrum (not public), do not redistribute'), 'neutral label when the data give none');
S.meta.followup.sptype_src = 'SURVEY X spectrum (not public)';
let salt = X.objectCards.salt(4);
assert(salt.includes('fixed at the spectroscopic z') && salt.includes('0.3123') && salt.includes('not public'), 'SALT card names the fit and the hint');
assert(salt.includes('never used to select'));
assert.strictEqual(X.objectCards.salt(1), '', 'a list row without a fit has no SALT card');
card = X.objectCards.fu(1);
assert(card.includes('Gold · look') && card.includes('another redshift fits better') && card.includes('no fit is shown'), 'fit-free card, with the reason of its status');
card = X.objectCards.fu(5);
assert(card.includes('Not selected') && card.includes('neither model fits') && card.includes('no status is given') && card.includes('Not checked') && !card.includes('>Status<'), 'outside the samples: checks, no status');
card = X.objectCards.fu(0);
assert(card.includes('OzDES') && card.includes('Hubble set') && !card.includes('not public'), 'public z has no hint');
assert(X.objectCards.salt(2).includes('Tier <b>Good</b>'), 'September-only rows keep the old card');
assert.strictEqual(X.objectCards.fu(2), '');
const hero = X.objectCards.hero(4);
assert(hero.includes('DP2 Wide · ok') && hero.includes('not public'), 'DP2 hero pill and z');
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
assert.strictEqual(P.resolve('nonsense').key, 'gold', 'unknown sample: the first level');
assert.strictEqual(P.resolve('P1').key, 'gold', 'an address of the earlier list opens the first sample');
assert.strictEqual(P.resolve(null).key, 'gold');
eq([P.resolve('unselected').rows.length, P.resolve('unselected').cls], [1, null]);
assert(P.tab('gold').includes('#/samples/gold"') && P.tab('gold').includes('gold light curve, typing passed') && !P.tab('gold').includes('undefined'));
// the sky card keeps every chip of the TNS page's and adds two that follow the sample
const sky = P.sky, tnsIds = X.skyPanel({ id: 't' }).chips().map(d => d.id);
for (const key of ['gold', 'gold-ok', 'hubble', 'wide', 'unselected']) {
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
assert(gc.includes('on page') && !gc.includes('0.3123') && gc.includes('Ia (secure)') && gc.includes('not public'), 'gallery card hides a non-public z with the switch off');
assert(P.card(0).includes('0.0512') && !P.card(0).includes('zpriv'), 'public spec-z on a card');
const item = { t0: 60790, dt: 2, m: { g: [0, 50, 100, 60, 20] }, p: { g: [[4, 98, 5, 1], [6, 300, 5, 0], [2, 40, 80, 1]] } };
const svg = P.lcSvg(item, 60794);
assert(svg.includes('<circle') && svg.includes('l5 5m0 -5l-5 5') && svg.includes('peak') && !/NaN|undefined/.test(svg), 'card light curve: point, clipped point, peak');
assert.strictEqual((svg.match(/<circle/g) || []).length, 1, 'a point with an error above half the model peak is not drawn');
assert.strictEqual(P.lcSvg({}, null), '', 'no fit: no curve');
assert.strictEqual(run(F, '').sortKey, 'edp2_fu', 'Explore lists the samples first by default');
eq(names(S, F.last.result).slice(0, 3), ['2025aa', '2025ab', '771000000000000001']);
const html1 = (function () { const a = setup(false); a.X.views.about.init(); return Object.values(a.app.views).map(e => e.innerHTML).join(''); })();
assert(html1.includes('no overall purity or completeness') && html1.includes('no AGN, TDE or SLSN') && html1.includes('never used to select'), 'About caveats');
assert(html1.includes('2 that are not public') && html1.includes('must not be passed on') && html1.includes('show “on page”'), 'About: non-public count and the marker');
assert(!/left out/i.test(html1) && !html1.includes('undefined'), 'nothing about left-out rows');
assert(html1.includes('1 list event also has a type read from a spectrum of the supernova that is not public'), 'About: spectrum types');
assert(html1.includes('<strong>Gold</strong> (2; ok 1, look 1, hold 0)') && html1.includes('<strong>Not selected</strong> (1)') && html1.includes('#/samples/hubble'), 'About: every level with its counts');
assert(html1.indexOf('<h2>DP2 supernova samples') < html1.indexOf('How to use it') && html1.split('<h2>DP2 supernova samples').length === 2, 'About: the samples come first, once');

// ---- switch on: values everywhere
({ X, S, F } = setup(true));
assert(!X.hideSpecz(4) && !X.hideSaltZ(4));
assert.strictEqual(F.byId.sz.get(4), PRIV_Z);
assert(X.samples.card(4).includes('0.3123') && X.samples.card(4).includes('spec, not public') && X.samples.card(4).includes('Do not redistribute'), 'gallery card shows the non-public z with its label');
eq(names(S, run(F, 'sz=0.3..0.32').result), ['771000000000000001'], 'filterable when the switch is on');
const html2 = (function () { const a = setup(true); a.X.views.about.init(); return Object.values(a.app.views).map(e => e.innerHTML).join(''); })();
assert(html2.includes('must not be passed on') && !html2.includes('show “on page”'));
console.log('DP2 samples UI: facets, deep links, sorting, switch off and on, object cards, Home and About pass');
