/* TNS x EDP2 Explorer — Home with the DP2 samples on hand (team access or the private build).
 *
 * The December follow-up list (build/dp2_followup.py) as samples: one card per level, then for the chosen level,
 * class or the core set its numbers, redshift and x1-c distributions, a gallery of light curves and the sky.
 * Route: #/samples/<level | class | core>; a class named like its level (P2, P3, P4, hold: the September part) is
 * <level>-sept. #/ is the first level. Gallery cards come from the extra shards that
 * meta.followup.gallery lists (key "_gallery"), so a page of cards needs no object shard.
 * Without the samples Home is the TNS catalogue page (docs/home.js). Nothing here is a classification. */
(function () {
  'use strict';
  var X = window.TNSXApp, S = X.S, U = X.U, K = X.K;
  var $ = U.$, esc = U.esc, V = U.V;
  var PAGE = 24, BANDS = ['u', 'g', 'r', 'i', 'z', 'y'];
  var G = { key: null, sort: 'edp2_fu', page: 0, rows: [], cards: {}, loads: {}, built: false, y: null, map: false };
  var SORTS = [['edp2_fu', 'class, then typing score'], ['edp2_fu_s', 'typing score, high first'], ['edp2_salt_z', 'redshift, low first'],
    ['edp2_fu_snr', 'peak S/N, high first']];

  X.hasSamples = function () { return !!(S.meta.followup && U.has('edp2_fu')); };

  // ------------------------------------------------------------------ the samples
  // all: every list row. A sample is a level (P1 ... hold), one class (P1a ...) or "core" (P1 and gold in the v11 refit).
  function build() {
    G.all = []; G.byLevel = {}; G.byClass = {}; G.core = [];
    K.FU_LEVELS.forEach(function (l) { G.byLevel[l] = []; });
    for (var i = 0; i < S.N; i++) {
      var c = X.fuClass(i), l = X.fuLevel(c);
      if (!l) continue;
      G.all.push(i); G.byLevel[l].push(i); (G.byClass[c] = G.byClass[c] || []).push(i);
      if (l === 'P1' && V(i, 'edp2_fu_core') === true) G.core.push(i);
    }
    G.levels = K.FU_LEVELS.filter(function (l) { return G.byLevel[l].length; });
    G.classes = {};
    G.levels.forEach(function (l) {
      G.classes[l] = Object.keys(G.byClass).filter(function (c) { return X.fuLevel(c) === l; }).sort(function (a, b) { return X.fuRank(a) - X.fuRank(b); });
    });
    G.built = true;
  }
  function classKey(c) { return G.byLevel[c] ? c + '-sept' : c; }
  function resolve(arg) {
    var a = String(arg || '');
    if (G.byLevel[a] && G.byLevel[a].length) return { key: a, level: a, rows: G.byLevel[a], cls: null };
    var c = a.replace(/-sept$/, '');
    if (G.byClass[c]) return { key: classKey(c), level: X.fuLevel(c), rows: G.byClass[c], cls: c };
    if (a === 'core' && G.core.length) return { key: 'core', level: 'P1', rows: G.core, cls: 'core' };
    var l = G.levels[0];
    return { key: l, level: l, rows: G.byLevel[l], cls: null };
  }
  // the same rows as an Explore filter; `sort` keeps the gallery's order, so previous / next on the object page follow it
  function query(s, sort) {
    var p = new URLSearchParams();
    if (s.cls === 'core') p.append('fucore', '1');
    (s.cls && s.cls !== 'core' ? [s.cls] : G.classes[s.level]).forEach(function (c) { p.append('fu', c); });
    if (sort) { p.append('sort', sort); p.append('dir', dirOf(sort) > 0 ? 'asc' : 'desc'); }
    return p.toString();
  }
  function dirOf(sort) { return sort === 'edp2_salt_z' ? 1 : X.F.naturalDir(sort); }
  function median(v) { var b = v.slice().sort(function (x, y) { return x - y; }), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : null; }
  function nums(rows, get) { return rows.map(get).filter(U.isNum); }
  function saltZ(i) { return X.hideSaltZ(i) ? null : V(i, 'edp2_salt_z'); }

  // ------------------------------------------------------------------ page
  function render() {
    var root = document.getElementById('view-home'), m = S.meta.followup;
    root.innerHTML = '<div class="wrap smp">' +
      '<header class="smp-hero"><p class="eyebrow">Rubin DP2 · team only</p><h1>Type Ia supernova candidates from Rubin DP2</h1>' +
      '<p class="lede">' + U.fint(m.n) + ' candidates from the December 2026 follow-up with the full DP2 release, sorted into samples for spectroscopic follow-up. ' +
      'The samples rest on light curves, an image check and host redshifts. They are priorities, not classifications. <a href="#/about">How the samples are set</a>.</p></header>' +
      '<nav class="smp-tabs" id="smp-tabs" aria-label="Samples">' + G.levels.map(tabHtml).join('') + '</nav>' +
      '<section id="smp-panel" aria-live="off"></section>' + moreHtml() + '</div>';
    root.addEventListener('click', onClick);
    root.addEventListener('change', function (e) {
      if (e.target.id !== 'smp-sort') return;
      G.sort = e.target.value; G.page = 0; renderGallery();
    });
  }
  function tabHtml(l) {
    var rows = G.byLevel[l];
    return '<a class="card smp-tab" href="#/samples/' + l + '" data-level="' + l + '"><span class="v">' + U.fint(rows.length) + '</span>' +
      '<span class="t">' + esc(l) + ' · ' + esc(K.FU_LEVEL_LABEL[l]) + '</span><span class="d">' + esc(K.FU_LEVEL_SUB[l]) + '</span></a>';
  }
  function moreHtml() {
    var sa = S.meta.salt, h = '<section class="section" aria-labelledby="smp-more"><div class="section-head"><h2 id="smp-more">Where they come from</h2></div><div class="src-grid smp-more">';
    if (sa && sa.nested) {
      h += '<a class="card src-card" href="#/explore?salt=broad"><div class="top"><h3>September SALT candidates</h3></div><p>The whole-DP2 search the follow-up started from: every object with a good SALT3 fit, in nested fit-quality tiers. ' +
        'Most are not on the December list.</p><div class="nums"><div><b>' + U.fint(sa.nested.broad) + '</b><span>broad</span></div><div><b>' + U.fint(sa.nested.good) + '</b><span>good</span></div><div><b>' +
        U.fint(sa.nested.strict) + '</b><span>strict</span></div></div><span class="go">Explore them' + U.icon('arrow', 2) + '</span></a>';
    }
    h += '<a class="card src-card" href="#/tns"><div class="top"><h3>TNS catalogue</h3></div><p>Transients reported to TNS inside the Rubin footprint, with ZTF, Rubin alert, TNS and DP2 light curves, brokers’ classifications and spectra.</p>' +
      '<div class="nums"><div><b>' + U.fint(S.nTns) + '</b><span>transients</span></div><div><b>' + U.fint(S.nTyped) + '</b><span>typed on TNS</span></div></div><span class="go">Open the TNS page' + U.icon('arrow', 2) + '</span></a>';
    return h + '</div></section>';
  }
  function panel() {
    var s = G.cur, l = s.level, all = G.byLevel[l], title = l + ' · ' + K.FU_LEVEL_LABEL[l];
    U.$all('#smp-tabs .smp-tab').forEach(function (a) { if (a.getAttribute('data-level') === l) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    var chip = function (key, label, n, tip) {
      return '<a class="tchip" href="#/samples/' + encodeURIComponent(key) + '"' + (key === s.key ? ' aria-current="true"' : '') + (tip ? ' title="' + esc(tip) + '"' : '') + '>' + esc(label) + '<span class="n">' + U.fint(n) + '</span></a>';
    };
    var chips = G.classes[l].length > 1 || (l === 'P1' && G.core.length) ? '<div class="tchips" role="group" aria-label="Part of ' + esc(l) + '">' + chip(l, 'All ' + l, all.length) +
      G.classes[l].map(function (c) { return chip(classKey(c), G.byLevel[c] ? c + ' · September' : /^N/.test(c) && G.byLevel[c.slice(1)] ? c + ' · new' : c, G.byClass[c].length, K.FU_CLASS[c]); }).join('') +
      (l === 'P1' && G.core.length ? chip('core', 'Core', G.core.length, 'P1 and gold in the independent v11 refit too: the cleanest set') : '') + '</div>' : '';
    var desc = s.cls === 'core' ? 'The cleanest set: P1 events that also reach the gold level in the independent v11 refit.' :
      s.cls ? K.FU_CLASS[s.cls] : K.FU_LEVEL_SUB[l].replace(/^./, function (c) { return c.toUpperCase(); }) + '.';
    $('#smp-panel').innerHTML = '<div class="section-head smp-head"><div><h2>' + esc(s.cls === 'core' ? 'P1 · Core' : s.cls ? s.cls + ' · ' + K.FU_LEVEL_LABEL[l] : title) + '</h2><p>' + esc(desc || '') + '</p></div>' + chips + '</div>' +
      '<div class="smp-glance">' + factsHtml(s.rows) +
      '<figure class="card smp-fig"><figcaption>Redshift <span class="muted">of the SALT3 fit</span></figcaption><svg id="smp-z" role="img" aria-label="Histogram of SALT redshifts"></svg></figure>' +
      '<figure class="card smp-fig"><figcaption>Stretch x1 and colour c <span class="legend"><span class="li"><span class="dot" style="background:var(--dot-data)"></span>this sample</span>' +
      '<span class="li"><span class="dot" style="background:var(--dot-none)"></span>rest of the list</span></span></figcaption><svg id="smp-xc" role="img" aria-label="Scatter plot of SALT stretch against colour"></svg></figure></div>' +
      '<div class="smp-bar"><h3 id="smp-count"></h3><span class="smp-tools"><label class="sr-only" for="smp-sort">Order</label><select class="select" id="smp-sort">' +
      SORTS.filter(function (o) { return U.has(o[0]); }).map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === G.sort ? ' selected' : '') + '>Order: ' + esc(o[1]) + '</option>'; }).join('') + '</select>' +
      '<a class="btn" id="smp-table" href="#/explore?' + esc(query(s)) + '">' + U.icon('columns', 1.8) + 'Open as a table</a></span></div>' +
      '<div class="smp-key"><span class="legend">' + BANDS.map(function (b) { return '<span class="li"><span class="dot" style="background:' + U.famColor(b) + '"></span>' + b + '</span>'; }).join('') + '</span>' +
      '<span class="muted">Nightly DP2 forced flux minus the fitted baseline, with the SALT3 model. × was clipped by the fit. Points with errors above half the model peak are not drawn. Days count from peak.</span></div>' +
      '<div class="smp-grid" id="smp-grid"></div><div class="pager smp-pager" id="smp-pager"></div>' +
      '<section class="section" aria-labelledby="smp-sky-h"><div class="section-head"><h2 id="smp-sky-h">On the sky</h2></div><div class="card map-card"><div class="map-head"><div class="legend">' +
      '<span class="li"><span class="dot" style="background:var(--dot-data)"></span>This sample · ' + U.fint(s.rows.length) + '</span>' +
      (G.all.length > s.rows.length ? '<span class="li"><span class="dot" style="background:var(--dot-none)"></span>Rest of the list · ' + U.fint(G.all.length - s.rows.length) + '</span>' : '') +
      '</div><span class="muted" style="font-size:12px">RA 0h at centre · dotted line: Galactic plane</span></div><div class="skymap" id="smp-sky" role="img" aria-label="Sky map of the sample"><div class="sk"></div></div></div></section>';
    drawZ(); drawXC(); renderGallery();
    X.ensurePlotly().then(drawSky).catch(function () {
      var el = $('#smp-sky');
      if (el) el.innerHTML = '<div class="lc-msg">The sky map needs Plotly from cdn.jsdelivr.net, which did not load.</div>';
    });
  }
  function factsHtml(rows) {
    var n = rows.length, cnt = function (f) { return rows.filter(f).length; };
    var tns = cnt(function (i) { return !X.isDp2Only(i); }), sz = cnt(function (i) { return U.isNum(V(i, 'edp2_fu_specz')); });
    var typed = cnt(function (i) { return !!V(i, 'type'); }), spt = cnt(function (i) { return !!V(i, 'edp2_fu_sptype'); }), zm = median(nums(rows, saltZ)), snr = median(nums(rows, function (i) { return V(i, 'edp2_fu_snr'); }));
    var f = function (k, v) { return '<div><dt>' + esc(k) + '</dt><dd class="tabular">' + v + '</dd></div>'; };
    return '<div class="card smp-facts"><dl>' + f('Candidates', U.fint(n)) + f('Median redshift', U.isNum(zm) ? U.fx(zm, 2) : '—') + (U.isNum(snr) ? f('Median peak S/N', U.fx(snr, 0)) : '') +
      f('With a spectroscopic z', U.fint(sz)) + f('On a TNS transient', U.fint(tns)) + f('Typed on TNS', U.fint(typed)) + (spt ? f('Typed, not public', U.fint(spt)) : '') + '</dl></div>';
  }

  // ------------------------------------------------------------------ the two small charts (one series each; grey is context)
  function drawZ() {
    var svg = $('#smp-z'); if (!svg) return;
    var W = Math.max(260, svg.clientWidth || 380), Hh = 190, ml = 30, mr = 6, mt = 10, mb = 24, n = 20, dz = 0.05, h = new Array(n).fill(0);
    nums(G.cur.rows, saltZ).forEach(function (z) { h[Math.max(0, Math.min(n - 1, Math.floor(z / dz + 1e-9)))]++; });
    var mx = Math.max.apply(null, h.concat([1])), st = mx > 60 ? 20 : mx > 25 ? 10 : mx > 10 ? 5 : mx > 4 ? 2 : 1, top = Math.ceil(mx / st) * st;
    var pw = W - ml - mr, ph = Hh - mt - mb, y = function (c) { return mt + ph - c / top * ph; }, bw = pw / n, out = '';
    for (var g = 0; g <= top; g += st) out += '<line class="' + (g ? 'grid' : 'axis') + '" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y(g).toFixed(1) + '" y2="' + y(g).toFixed(1) + '"/><text x="' + (ml - 6) + '" y="' + (y(g) + 4).toFixed(1) + '" text-anchor="end">' + g + '</text>';
    for (var k = 0; k < n; k++) {
      if (!h[k]) continue;
      var x0 = ml + k * bw + 1, w = Math.max(1, bw - 2), y0 = y(h[k]), r = Math.min(4, w / 2, mt + ph - y0), b = mt + ph;
      out += '<path class="bar" d="M' + x0.toFixed(1) + ' ' + b + 'V' + (y0 + r).toFixed(1) + 'q0 ' + (-r) + ' ' + r + ' ' + (-r) + 'h' + (w - 2 * r).toFixed(1) + 'q' + r + ' 0 ' + r + ' ' + r + 'V' + b + 'Z"/>' +
        '<rect class="hit" data-k="' + k + '" x="' + (ml + k * bw).toFixed(1) + '" y="' + mt + '" width="' + bw.toFixed(1) + '" height="' + ph + '"/>';
    }
    [0, 0.2, 0.4, 0.6, 0.8, 1].forEach(function (t) { out += '<text x="' + (ml + t / dz * bw).toFixed(1) + '" y="' + (Hh - 6) + '" text-anchor="' + (t === 1 ? 'end' : 'middle') + '">' + t + '</text>'; });
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh);
    svg.innerHTML = out;
    var range = function (k) { return (k * dz).toFixed(2) + ' – ' + ((k + 1) * dz).toFixed(2); };
    svg.onmousemove = function (e) {
      var b = e.target.closest('.hit'); if (!b) { U.hover.hide(); return; }
      var k = +b.getAttribute('data-k');
      U.hover.show('<div class="hc-t">' + U.plural(h[k], 'candidate') + '</div><div class="hc-m">SALT z ' + range(k) + '</div>', e.clientX, e.clientY);
    };
    svg.onmouseleave = function () { U.hover.hide(); };
    svg.onclick = function (e) {
      var b = e.target.closest('.hit'); if (!b) return;
      var k = +b.getAttribute('data-k');
      X.go('#/explore?' + query(G.cur) + '&sz=' + (k * dz).toFixed(2) + '..' + (k === n - 1 ? '' : ((k + 1) * dz).toFixed(2)));
    };
  }
  function drawXC() {
    var svg = $('#smp-xc'); if (!svg) return;
    var W = Math.max(260, svg.clientWidth || 380), Hh = 190, ml = 34, mr = 8, mt = 10, mb = 26, pw = W - ml - mr, ph = Hh - mt - mb;
    var xr = [-3.5, 4], yr = [-0.32, 0.82], x = function (v) { return ml + (v - xr[0]) / (xr[1] - xr[0]) * pw; }, y = function (v) { return mt + ph - (v - yr[0]) / (yr[1] - yr[0]) * ph; };
    var out = '', on = new Set(G.cur.rows), pts = [];
    [-0.2, 0, 0.2, 0.4, 0.6, 0.8].forEach(function (t) { out += '<line class="grid" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y(t).toFixed(1) + '" y2="' + y(t).toFixed(1) + '"/><text x="' + (ml - 6) + '" y="' + (y(t) + 4).toFixed(1) + '" text-anchor="end">' + String(t).replace('-', '−') + '</text>'; });
    [-3, -2, -1, 0, 1, 2, 3].forEach(function (t) { out += '<text x="' + x(t).toFixed(1) + '" y="' + (Hh - 8) + '" text-anchor="middle">' + String(t).replace('-', '−') + '</text>'; });
    out += '<text x="' + (W - mr) + '" y="' + (Hh - 8) + '" text-anchor="end">x1</text><text x="' + (ml + 6) + '" y="' + (mt + 8) + '">c</text>';
    [false, true].forEach(function (sel) {
      G.all.forEach(function (i) {
        if (on.has(i) !== sel) return;
        var a = V(i, 'edp2_salt_x1'), b = V(i, 'edp2_salt_c');
        if (!U.isNum(a) || !U.isNum(b)) return;
        var px = x(Math.max(xr[0], Math.min(xr[1], a))), py = y(Math.max(yr[0], Math.min(yr[1], b)));
        if (sel) pts.push([px, py, i]);
        out += '<circle class="' + (sel ? 'on' : 'off') + '" cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="' + (sel ? 3 : 2) + '"/>';
      });
    });
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh);
    svg.innerHTML = out;
    var near = function (e) {
      var r = svg.getBoundingClientRect(), mxp = (e.clientX - r.left) * W / r.width, myp = (e.clientY - r.top) * Hh / r.height, best = null, d = 144;
      pts.forEach(function (p) { var q = (p[0] - mxp) * (p[0] - mxp) + (p[1] - myp) * (p[1] - myp); if (q < d) { d = q; best = p; } });
      return best;
    };
    svg.onmousemove = function (e) {
      var p = near(e);
      svg.style.cursor = p ? 'pointer' : '';
      if (!p) { U.hover.hide(); return; }
      U.hover.show('<div class="hc-t">' + esc(U.fullName(p[2])) + '</div><div class="hc-m">' + esc(X.fuClass(p[2])) + ' · x1 ' + U.signed(V(p[2], 'edp2_salt_x1'), 2) + ' · c ' + U.signed(V(p[2], 'edp2_salt_c'), 2) + '</div>', e.clientX, e.clientY);
    };
    svg.onmouseleave = function () { U.hover.hide(); };
    svg.onclick = function (e) { var p = near(e); if (p) open(p[2]); };
  }
  function drawSky() {
    if (!window.Plotly || !$('#smp-sky') || S.view !== 'home') return;
    var on = new Set(G.cur.rows), rest = G.all.filter(function (i) { return !on.has(i); });
    X.skyMap($('#smp-sky'), [{ idx: rest, dot: '--dot-none', size: 4, opacity: 0.9 }, { idx: G.cur.rows, dot: '--dot-data', size: X.skySize(G.cur.rows.length), opacity: 0.92 }]);
    G.map = true;
  }

  // ------------------------------------------------------------------ gallery
  function renderGallery() {
    var s = G.cur, rows = G.rows = X.F.sortRows(s.rows, G.sort, dirOf(G.sort), null), n = rows.length, pages = Math.max(1, Math.ceil(n / PAGE));
    if (G.page >= pages) G.page = pages - 1;
    var a = G.page * PAGE, b = Math.min(n, a + PAGE);
    $('#smp-count').textContent = U.plural(n, 'candidate') + (pages > 1 ? ', ' + (a + 1) + '–' + b + ' shown' : '');
    $('#smp-grid').innerHTML = rows.slice(a, b).map(cardHtml).join('');
    $('#smp-pager').innerHTML = pages < 2 ? '' : '<span>Page ' + (G.page + 1) + ' of ' + pages + '</span><span class="pg"><button type="button" class="btn" data-gpage="' + (G.page - 1) + '"' + (G.page ? '' : ' disabled') + '>' + U.icon('left', 2) + 'Previous</button>' +
      '<button type="button" class="btn" data-gpage="' + (G.page + 1) + '"' + (G.page < pages - 1 ? '' : ' disabled') + '>Next' + U.icon('right', 2) + '</button></span>';
    load(s.level).then(fill);
  }
  function zHtml(i) {
    if (U.isNum(V(i, 'edp2_fu_specz')) && !X.hideSpecz(i)) {
      var pv = X.fuZPrivate(i), src = V(i, 'edp2_fu_szsrc') || '';
      return '<span title="' + esc('Spectroscopic redshift: ' + src + (pv ? '. Do not redistribute' : '')) + '">z <b>' + U.fx(V(i, 'edp2_fu_specz'), 4) + '</b> ' + (pv ? '<span class="zpriv">spec, not public</span>' : 'spec') + '</span>';
    }
    if (X.hideSpecz(i) && X.hideSaltZ(i)) return '<span>z ' + X.Z_MARK + '</span>';
    return U.isNum(V(i, 'edp2_salt_z')) ? '<span title="Photometric redshift of the SALT3 fit">z ≈ <b>' + U.fx(V(i, 'edp2_salt_z'), 2) + '</b></span>' : '';
  }
  function cardHtml(i) {
    var name = String(V(i, 'name')), dp2 = X.isDp2Only(i), type = V(i, 'type'), spt = V(i, 'edp2_fu_sptype'), sv = V(i, 'edp2_fu_s');
    return '<a class="card smp-card" data-i="' + i + '" href="#/object/' + encodeURIComponent(name) + '"><span class="top"><span class="nm' + (dp2 ? ' id' : '') + '"><span class="pfx">' + esc(V(i, 'prefix') || '') + '</span>' + esc(name) + '</span>' +
      '<span class="pill outline" title="' + esc(K.FU_CLASS[X.fuClass(i)] || '') + '">' + esc(X.fuClass(i)) + (V(i, 'edp2_fu_core') === true ? ' · core' : '') + '</span></span>' +
      '<span class="fig"><span class="im" data-im="' + i + '"><span class="sk"></span></span><span class="lc" data-lc="' + i + '"><span class="sk"></span></span></span>' +
      '<span class="ft">' + zHtml(i) + (U.isNum(sv) ? '<span title="Typing score: SN Ia versus core collapse, passes above ' + (S.meta.followup.s_pass || 2.79) + '">S <b>' + U.fx(sv, 1) + '</b></span>' : '') +
      (U.isNum(V(i, 'edp2_salt_x1')) ? '<span>x1 <b>' + U.signed(V(i, 'edp2_salt_x1'), 1) + '</b></span><span>c <b>' + U.signed(V(i, 'edp2_salt_c'), 2) + '</b></span>' : '') +
      (type ? '<span class="ty">' + esc(type) + ' <span class="muted">TNS</span></span>' : '') +
      (spt ? '<span class="ty" title="' + esc('Type from a spectrum: ' + X.fuSptypeSrc() + ', do not redistribute') + '">' + esc(spt) + ' <span class="zpriv">not public</span></span>' : '') + '</span></a>';
  }
  // Every card of a level, from its gallery shards; a shard that fails leaves its cards without a figure.
  function load(level) {
    if (G.loads[level]) return G.loads[level];
    var list = ((S.meta.followup.gallery || {})[level] || []);
    G.loads[level] = Promise.all(list.map(function (n) {
      return X.loadShard(n).then(function (d) {
        var g = (d || {})[K.GALLERY_KEY] || {};
        Object.keys(g).forEach(function (k) { G.cards[k] = g[k]; });
        if (G.cur && G.cur.level === level) fill();
      }).catch(function (e) { console.warn('gallery: ' + e.message); delete G.loads[level]; });
    }));
    return G.loads[level];
  }
  function fill() {
    var done = !!G.loads[G.cur.level];
    U.$all('#smp-grid [data-lc]').forEach(function (el) {
      var i = +el.getAttribute('data-lc'), o = G.cards[String(V(i, 'name'))];
      if (!o || el.getAttribute('data-done')) return;
      el.setAttribute('data-done', '1');
      el.innerHTML = lcSvg(o, V(i, 'edp2_salt_t0')) || '<span class="none">No light curve</span>';
      var im = $('#smp-grid [data-im="' + i + '"]');
      im.innerHTML = typeof o.im === 'string' && /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(o.im) ? '<img src="' + o.im + '" width="104" height="104" alt="DP2 deep coadd around the candidate"><i></i>' : '<span class="none">No stamp</span>';
    });
    if (done) G.loads[G.cur.level].then(function () {       // cards the shards did not hold
      U.$all('#smp-grid [data-lc]:not([data-done]), #smp-grid [data-im] .sk').forEach(function (el) {
        var box = el.hasAttribute('data-lc') ? el : el.parentNode, i = +(box.getAttribute('data-lc') || box.getAttribute('data-im'));
        if (!G.cards[String(V(i, 'name'))]) box.innerHTML = '<span class="none">Not loaded</span>';
      });
    });
  }
  // Light curve of one card (build/dp2_followup.py _gallery_item): nightly points and model per band, zero = no supernova light.
  function lcSvg(o, peak) {
    if (!o || !o.m || !o.p) return '';
    var W = 300, Hh = 128, mb = 16, mt = 4, bands = BANDS.filter(function (b) { return o.m[b] || o.p[b]; }), top = 0, lo = 0, n = 0;
    bands.forEach(function (b) { (o.m[b] || []).forEach(function (v) { if (v > top) top = v; }); n = Math.max(n, (o.m[b] || []).length); });
    if (!(top > 0) || !n) return '';
    var mt1 = (n - 1) * o.dt, x0 = -15, x1 = mt1 + 15, ph = Hh - mt - mb, hi = top, pts = [];
    bands.forEach(function (b) {
      (o.p[b] || []).forEach(function (p) {
        if (!U.isNum(p[1]) || !(p[2] <= 0.5 * top)) return;
        var v = Math.max(-0.35 * top, Math.min(1.6 * top, p[1]));          // a wild point is drawn at the edge
        pts.push([b, p[0], v, p[2], p[3]]);
        if (p[3]) { if (v > hi) hi = v; if (v < lo) lo = v; }
      });
    });
    lo = Math.min(lo, -0.08 * top); hi *= 1.05;
    var x = function (d) { return (d - x0) / (x1 - x0) * W; }, y = function (f) { return mt + ph - (Math.max(lo, Math.min(hi, f)) - lo) / (hi - lo) * ph; }, f1 = function (v) { return v.toFixed(1); };
    var out = '<line class="zero" x1="0" x2="' + W + '" y1="' + f1(y(0)) + '" y2="' + f1(y(0)) + '"/>';
    var pk = U.isNum(peak) ? peak - o.t0 : null;
    if (pk != null) [-40, -20, 0, 20, 40, 60, 80, 100].forEach(function (t) {
      var px = x(pk + t);
      if (px < 10 || px > W - 12) return;
      out += (t === 0 ? '<line class="peak" x1="' + f1(px) + '" x2="' + f1(px) + '" y1="' + mt + '" y2="' + (mt + ph) + '"/>' : '') + '<text x="' + f1(px) + '" y="' + (Hh - 3) + '" text-anchor="middle">' + (t === 0 ? 'peak' : (t > 0 ? '+' : '−') + Math.abs(t)) + '</text>';
    });
    bands.forEach(function (b) {
      var seg = '', pen = false;
      (o.m[b] || []).forEach(function (v, k) { if (!U.isNum(v)) { pen = false; return; } seg += (pen ? 'L' : 'M') + f1(x(k * o.dt)) + ' ' + f1(y(v)); pen = true; });
      if (seg) out += '<path d="' + seg + '" fill="none" stroke="' + U.famColor(b) + '" stroke-width="1.5" stroke-linejoin="round" opacity="0.8"/>';
    });
    pts.forEach(function (p) {
      var c = U.famColor(p[0]), px = x(p[1]), py = y(p[2]);
      if (!p[4]) { out += '<path d="M' + f1(px - 2.5) + ' ' + f1(py - 2.5) + 'l5 5m0 -5l-5 5" stroke="' + c + '" stroke-width="1.2" opacity="0.7"/>'; return; }
      out += '<line x1="' + f1(px) + '" x2="' + f1(px) + '" y1="' + f1(y(p[2] - p[3])) + '" y2="' + f1(y(p[2] + p[3])) + '" stroke="' + c + '" stroke-width="1" opacity="0.5"/><circle cx="' + f1(px) + '" cy="' + f1(py) + '" r="2.2" fill="' + c + '"/>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + Hh + '" aria-hidden="true">' + out + '</svg>';
  }

  // ------------------------------------------------------------------ events and view
  function open(i) {
    remember();
    X.go('#/object/' + encodeURIComponent(V(i, 'name')));
  }
  // previous / next on the object page step through the gallery, and Back returns to the same place
  function remember() {
    G.y = window.scrollY;
    if (X.setList) X.setList(query(G.cur, G.sort), { href: '#/samples/' + encodeURIComponent(G.cur.key), label: 'Samples · ' + (G.cur.cls || G.cur.level) });
  }
  function onClick(e) {
    var b = e.target.closest('[data-gpage]');
    if (b && !b.disabled) {
      G.page = +b.getAttribute('data-gpage'); renderGallery();
      $('.smp-bar').scrollIntoView({ block: 'start' });
      return;
    }
    if (e.target.closest('.smp-card')) remember();
  }
  var onResize = U.debounce(function () { if (S.view === 'home' && G.cur) { drawZ(); drawXC(); } }, 150);
  window.addEventListener('resize', onResize);

  X.samples = { resolve: function (a) { if (!G.built) build(); return resolve(a); }, query: query, lcSvg: lcSvg, card: cardHtml, state: G, tab: tabHtml };   // for build/test_followup_ui.js
  X.views.home = {
    show: function (arg, prev) {
      if (!X.hasSamples()) { X.tnsHome.show(); return false; }
      document.title = 'DP2 samples · TNS EDP2 Explorer';
      if (!G.built) build();
      if (!$('#smp-tabs')) render();
      var s = resolve(arg), same = G.cur && G.cur.key === s.key;
      if (!same) { G.cur = s; G.page = 0; G.y = null; panel(); } else if (window.Plotly && G.map) window.Plotly.Plots.resize($('#smp-sky'));
      if (same && prev === 'object' && G.y != null) { window.scrollTo(0, G.y); return true; }     // the router must not scroll to the top
      return false;
    },
    onTheme: function () { if (!X.hasSamples()) X.tnsHome.onTheme(); else if (G.cur) panel(); }
  };
})();
