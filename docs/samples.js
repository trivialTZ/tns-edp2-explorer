/* TNS x EDP2 Explorer — Home with the DP2 samples on hand (team access or the private build).
 *
 * The DP2 supernova sample list (build/dp2_followup.py): one card per level, then for the chosen level, class
 * (level and status) or the Hubble set its numbers, redshift and x1-c distributions, a gallery of light curves and
 * the sky. Route: #/samples/<level | class | hubble>. #/ is the first level. Gallery cards come from the extra shards
 * that meta.followup.gallery lists (key "_gallery"), so a page of cards needs no object shard.
 * Without the samples Home is the TNS catalogue page (docs/home.js). Nothing here is a classification. */
(function () {
  'use strict';
  var X = window.TNSXApp, S = X.S, U = X.U, K = X.K;
  var $ = U.$, esc = U.esc, V = U.V;
  var PAGE = 24, BANDS = ['u', 'g', 'r', 'i', 'z', 'y'];
  var G = { key: null, sort: 'edp2_fu', page: 0, rows: [], cards: {}, loads: {}, built: false, y: null, mounted: false };
  var sky = X.skyPanel({ id: 'smp-sky', extra: skyChips, onOpen: function () { G.y = window.scrollY; } });
  var SORTS = [['edp2_fu', 'status, then typing score'], ['edp2_fu_s', 'typing score, high first'], ['edp2_salt_z', 'redshift, low first'],
    ['edp2_fu_snr', 'peak S/N, high first']];

  X.hasSamples = function () { return !!(S.meta.followup && U.has('edp2_fu')); };

  // ------------------------------------------------------------------ the samples
  // all: every list row. A sample is a level (gold ... unselected), one class (gold-ok ...) or "hubble" (gold, not on hold, spectroscopic host z).
  function build() {
    G.all = []; G.byLevel = {}; G.byClass = {}; G.hub = []; G.tides = [];
    K.FU_LEVELS.forEach(function (l) { G.byLevel[l] = []; });
    for (var i = 0; i < S.N; i++) {
      var c = X.fuClass(i), l = X.fuLevel(c);
      if (!l) continue;
      G.all.push(i); G.byLevel[l].push(i); (G.byClass[c] = G.byClass[c] || []).push(i);
      if (V(i, 'edp2_fu_hub') === true) G.hub.push(i);
      if (V(i, 'edp2_fu_tides')) G.tides.push(i);
    }
    G.levels = K.FU_LEVELS.filter(function (l) { return G.byLevel[l].length; });
    G.classes = {};
    G.levels.forEach(function (l) {
      G.classes[l] = Object.keys(G.byClass).filter(function (c) { return X.fuLevel(c) === l; }).sort(function (a, b) { return X.fuRank(a) - X.fuRank(b); });
    });
    G.built = true;
  }
  function resolve(arg) {
    var a = String(arg || '');
    if (G.byLevel[a] && G.byLevel[a].length) return { key: a, level: a, rows: G.byLevel[a], cls: null };
    if (G.byClass[a]) return { key: a, level: X.fuLevel(a), rows: G.byClass[a], cls: a };
    if (a === 'hubble' && G.hub.length) return { key: a, level: 'gold', rows: G.hub, cls: a };
    if (a === 'tides' && G.tides.length) return { key: a, level: 'gold', rows: G.tides, cls: a };
    var l = G.levels[0];
    return { key: l, level: l, rows: G.byLevel[l], cls: null };
  }
  function nameOf(s) { return s.cls === 'hubble' ? 'Gold · Hubble set' : s.cls === 'tides' ? 'Gold · TiDES additions' : s.cls ? X.fuName(s.cls) : K.FU_LEVEL_LABEL[s.level]; }
  // the same rows as an Explore filter; `sort` keeps the gallery's order, so previous / next on the object page follow it
  function query(s, sort) {
    var p = new URLSearchParams();
    if (s.cls === 'hubble') p.append('fuhub', '1');
    if (s.cls === 'tides') Object.keys(X.txt('tides') || {}).forEach(function (t) { p.append('futides', t); });
    (s.cls && s.cls !== 'hubble' && s.cls !== 'tides' ? [s.cls] : G.classes[s.level]).forEach(function (c) { p.append('fu', c); });
    if (sort) { p.append('sort', sort); p.append('dir', dirOf(sort) > 0 ? 'asc' : 'desc'); }
    return p.toString();
  }
  function dirOf(sort) { return sort === 'edp2_salt_z' ? 1 : X.F.naturalDir(sort); }
  function median(v) { var b = v.slice().sort(function (x, y) { return x - y; }), n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : null; }
  function nums(rows, get) { return rows.map(get).filter(U.isNum); }
  function saltZ(i) { return V(i, 'edp2_salt_z'); }

  // ------------------------------------------------------------------ page
  function render() {
    var root = document.getElementById('view-home'), m = S.meta.followup, one = X.oneSample();
    root.innerHTML = '<div class="wrap smp">' +
      '<header class="smp-hero"><p class="eyebrow">Rubin DP2 · team only</p><h1>' + (one ? 'A Type Ia supernova sample' : 'Type Ia supernova samples') + ' from Rubin DP2</h1>' +
      '<p class="lede">' + U.fint(m.n_samples) + ' events in ' + (one ? 'one sample' : 'three samples') + ' from the whole DP2 release, all refitted the same way. ' +
      (one ? 'The sample rests on light curves, a typing score, an image check and catalogue checks. It is not a classification. <a href="#/about">How the sample is set</a>.' :
        'The samples rest on light curves, a typing score, an image check and catalogue checks. They are not classifications. <a href="#/about">How the samples are set</a>.') + '</p></header>' +
      '<nav class="smp-tabs" id="smp-tabs" aria-label="Samples"' + (one ? ' hidden' : '') + '>' + G.levels.map(tabHtml).join('') + '</nav>' +
      '<section id="smp-panel" aria-live="off"></section>' + sky.html() + moreHtml() + '</div>';
    root.addEventListener('click', onClick);
    root.addEventListener('change', function (e) {
      if (e.target.id !== 'smp-sort') return;
      G.sort = e.target.value; G.page = 0; renderGallery();
    });
  }
  function tabHtml(l) {
    var rows = G.byLevel[l];
    return '<a class="card smp-tab" href="#/samples/' + l + '" data-level="' + l + '"><span class="v">' + U.fint(rows.length) + '</span>' +
      '<span class="t">' + esc(K.FU_LEVEL_LABEL[l]) + '</span><span class="d">' + esc(K.FU_LEVEL_SUB[l]) + '</span></a>';
  }
  function moreHtml() {
    var sa = S.meta.salt, h = '<section class="section" aria-labelledby="smp-more"><div class="section-head"><h2 id="smp-more">Where they come from</h2></div><div class="src-grid smp-more">';
    if (sa && sa.nested) {
      h += '<a class="card src-card" href="#/explore?salt=broad"><div class="top"><h3>September SALT candidates</h3></div><p>The first whole-DP2 search: every object with a good SALT3 fit, in nested fit-quality tiers. ' +
        (X.oneSample() ? 'Most are not in the sample.' : 'Most are in none of the samples.') + '</p><div class="nums"><div><b>' + U.fint(sa.nested.broad) + '</b><span>broad</span></div><div><b>' + U.fint(sa.nested.good) + '</b><span>good</span></div><div><b>' +
        U.fint(sa.nested.strict) + '</b><span>strict</span></div></div><span class="go">Explore them' + U.icon('arrow', 2) + '</span></a>';
    }
    if (S.meta.followup.n_tmpl) {
      h += '<a class="card src-card" href="#/explore?futmpl=1"><div class="top"><h3>Templates without supernova light</h3></div><p>For some events we built a template from DP2 visits before the supernova. Their pages show it beside the DP2 template, with the supernova light left in the latter.</p>' +
        '<div class="nums"><div><b>' + U.fint(S.meta.followup.n_tmpl) + '</b><span>events</span></div></div><span class="go">List them' + U.icon('arrow', 2) + '</span></a>';
    }
    h += '<a class="card src-card" href="#/tns"><div class="top"><h3>TNS catalogue</h3></div><p>Transients reported to TNS inside the Rubin footprint, with ZTF, Rubin alert, TNS and DP2 light curves, brokers’ classifications and spectra.</p>' +
      '<div class="nums"><div><b>' + U.fint(S.nTns) + '</b><span>transients</span></div><div><b>' + U.fint(S.nTyped) + '</b><span>typed on TNS</span></div></div><span class="go">Open the TNS page' + U.icon('arrow', 2) + '</span></a>';
    return h + '</div></section>';
  }
  function panel() {
    var s = G.cur, l = s.level, all = G.byLevel[l], lname = K.FU_LEVEL_LABEL[l];
    U.$all('#smp-tabs .smp-tab').forEach(function (a) { if (a.getAttribute('data-level') === l) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    var chip = function (key, label, n, tip) {
      return '<a class="tchip" href="#/samples/' + encodeURIComponent(key) + '"' + (key === s.key ? ' aria-current="true"' : '') + (tip ? ' title="' + esc(tip) + '"' : '') + '>' + esc(label) + '<span class="n">' + U.fint(n) + '</span></a>';
    };
    var chips = G.classes[l].length > 1 ? '<div class="tchips" role="group" aria-label="Part of ' + esc(lname) + '">' + chip(l, 'All ' + lname, all.length) +
      G.classes[l].map(function (c) { return chip(c, X.fuStatus(c), G.byClass[c].length, K.FU_STATUS[X.fuStatus(c)]); }).join('') +
      (l === 'gold' && G.hub.length ? chip('hubble', 'Hubble set', G.hub.length, K.FU_HUB) : '') + (l === 'gold' && G.tides.length ? chip('tides', 'TiDES additions', G.tides.length, X.txt('tides_note')) : '') + '</div>' : '';
    var desc = s.cls === 'tides' ? tidesDesc() : s.cls === 'hubble' ? 'Gold events that ' + (K.FU_STATUS.hold ? 'are not on hold and ' : '') + 'have a spectroscopic redshift of the host; the SALT3 fit is made at that redshift.' + (X.txt('hubble') ? ' ' + X.txt('hubble') : '') : s.cls ? X.fuTip(s.cls) : K.FU_LEVEL_DESC[l];
    $('#smp-panel').innerHTML = '<div class="section-head smp-head"><div><h2>' + esc(nameOf(s)) + '</h2><p>' + esc(desc || '') + '</p></div>' + chips + '</div>' +
      '<div class="smp-glance">' + factsHtml(s.rows) +
      '<figure class="card smp-fig"><figcaption>Redshift <span class="muted">of the SALT3 fit</span></figcaption><svg id="smp-z" role="img" aria-label="Histogram of SALT redshifts"></svg></figure>' +
      '<figure class="card smp-fig"><figcaption>Stretch x1 and colour c <span class="legend"><span class="li"><span class="dot" style="background:var(--dot-data)"></span>this sample</span>' +
      (G.all.length > s.rows.length ? '<span class="li"><span class="dot" style="background:var(--dot-none)"></span>rest of the list</span>' : '') + '</span></figcaption><svg id="smp-xc" role="img" aria-label="Scatter plot of SALT stretch against colour"></svg></figure></div>' +
      '<div class="smp-bar"><h3 id="smp-count"></h3><span class="smp-tools"><label class="sr-only" for="smp-sort">Order</label><select class="select" id="smp-sort">' +
      SORTS.filter(function (o) { return U.has(o[0]); }).map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === G.sort ? ' selected' : '') + '>Order: ' + esc(o[1]) + '</option>'; }).join('') + '</select>' +
      (U.has('edp2_fu_anim') ? X.anim.toggleHtml() : '') + '<a class="btn" id="smp-table" href="#/explore?' + esc(query(s)) + '">' + U.icon('columns', 1.8) + 'Open as a table</a></span></div>' +
      '<div class="smp-key"><span class="legend">' + BANDS.map(function (b) { return '<span class="li"><span class="dot" style="background:' + U.famColor(b) + '"></span>' + b + '</span>'; }).join('') + '</span>' +
      '<span class="muted">Nightly DP2 forced flux minus the fitted baseline, with the SALT3 model. × was clipped by the fit. Points with errors above half the model peak are not drawn. Days are rest-frame days from peak.</span></div>' +
      '<div class="smp-grid" id="smp-grid"></div><div class="pager smp-pager" id="smp-pager"></div>';
    drawZ(); drawXC(); renderGallery();
  }
  function tidesDesc() {
    var t = X.txt('tides') || {}, n = {};
    G.tides.forEach(function (i) { var k = V(i, 'edp2_fu_tides'); n[k] = (n[k] || 0) + 1; });
    return X.txt('tides_note') + ' Tiers: ' + Object.keys(t).map(function (k) { return k + ' = ' + t[k] + ' (' + (n[k] || 0) + ')'; }).join('; ') + '.';
  }
  function factsHtml(rows) {
    var n = rows.length, cnt = function (f) { return rows.filter(f).length; };
    var tns = cnt(function (i) { return !X.isDp2Only(i); }), sz = cnt(function (i) { return U.isNum(V(i, 'edp2_fu_specz')); });
    var typed = cnt(function (i) { return !!V(i, 'type'); }), spt = cnt(function (i) { return !!V(i, 'edp2_fu_sptype'); }), zm = median(nums(rows, saltZ)), snr = median(nums(rows, function (i) { return V(i, 'edp2_fu_snr'); }));
    var f = function (k, v) { return '<div><dt>' + esc(k) + '</dt><dd class="tabular">' + v + '</dd></div>'; };
    return '<div class="card smp-facts"><dl>' + f('Candidates', U.fint(n)) + f('Median redshift', U.isNum(zm) ? U.fx(zm, 2) : '—') + (U.isNum(snr) ? f('Median peak S/N', U.fx(snr, 0)) : '') +
      f('With a spectroscopic z', U.fint(sz)) + f('On a TNS transient', U.fint(tns)) + f('Typed on TNS', U.fint(typed)) + (spt ? f(X.txt('typed') || 'Typed', U.fint(spt)) : '') + '</dl></div>';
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
      U.hover.show('<div class="hc-t">' + esc(U.fullName(p[2])) + '</div><div class="hc-m">' + esc(X.fuName(X.fuClass(p[2]))) + ' · x1 ' + U.signed(V(p[2], 'edp2_salt_x1'), 2) + ' · c ' + U.signed(V(p[2], 'edp2_salt_c'), 2) + '</div>', e.clientX, e.clientY);
    };
    svg.onmouseleave = function () { U.hover.hide(); };
    svg.onclick = function (e) { var p = near(e); if (p) open(p[2]); };
  }
  // The sky card is the TNS page's, with two chips that follow the chosen sample
  function skyChips() {
    var s = G.cur, on = {}, hub = s.cls === 'hubble', td = s.cls === 'tides', mine = s.cls && !hub && !td ? [s.cls] : G.classes[s.level];
    s.rows.forEach(function (i) { on[i] = true; });
    var fu = function (cs) { return cs.map(function (c) { return ['fu', c]; }); };
    var every = [].concat.apply([], G.levels.map(function (l) { return G.classes[l]; }));
    var chips = [{ id: 'smp', label: 'This sample: ' + nameOf(s), priv: true, tip: 'The candidates chosen above', test: function (i) { return on[i] === true; },
      p: (hub ? [['fuhub', '1']] : td ? Object.keys(X.txt('tides') || {}).map(function (t) { return ['futides', t]; }) : []).concat(fu(mine)) },
    { id: 'smprest', label: 'Rest of the list', priv: true, tip: 'Events of the list outside this sample', test: function (i) { return !on[i] && !!X.fuLevel(X.fuClass(i)); },
      p: hub || td ? [[hub ? 'fuhub' : 'futides', '0']].concat(fu(every)) : fu(every.filter(function (c) { return mine.indexOf(c) < 0; })) }];
    return G.all.length > s.rows.length ? chips : chips.slice(0, 1);
  }

  // ------------------------------------------------------------------ gallery
  function renderGallery() {
    var s = G.cur, rows = G.rows = X.F.sortRows(s.rows, G.sort, dirOf(G.sort), null), n = rows.length, pages = Math.max(1, Math.ceil(n / PAGE));
    if (G.page >= pages) G.page = pages - 1;
    var a = G.page * PAGE, b = Math.min(n, a + PAGE);
    X.anim.clear();
    $('#smp-count').textContent = U.plural(n, 'candidate') + (pages > 1 ? ', ' + (a + 1) + '–' + b + ' shown' : '');
    $('#smp-grid').innerHTML = rows.slice(a, b).map(cardHtml).join('');
    $('#smp-pager').innerHTML = pages < 2 ? '' : '<span>Page ' + (G.page + 1) + ' of ' + pages + '</span><span class="pg"><button type="button" class="btn" data-gpage="' + (G.page - 1) + '"' + (G.page ? '' : ' disabled') + '>' + U.icon('left', 2) + 'Previous</button>' +
      '<button type="button" class="btn" data-gpage="' + (G.page + 1) + '"' + (G.page < pages - 1 ? '' : ' disabled') + '>Next' + U.icon('right', 2) + '</button></span>';
    load(s.level).then(fill);
  }
  function zHtml(i) {
    if (U.isNum(V(i, 'edp2_fu_specz'))) {
      var mk = X.fuZMark(i), src = V(i, 'edp2_fu_szsrc') || '';
      return '<span title="' + esc('Spectroscopic redshift: ' + src + (mk ? ' · ' + mk : '')) + '">z <b>' + U.fx(V(i, 'edp2_fu_specz'), 4) + '</b> ' + (mk ? '<span class="zpriv">spec, ' + esc(mk.split(',')[0]) + '</span>' : 'spec') + '</span>';
    }
    return U.isNum(V(i, 'edp2_salt_z')) ? '<span title="Photometric redshift of the SALT3 fit">z ≈ <b>' + U.fx(V(i, 'edp2_salt_z'), 2) + '</b></span>' : '';
  }
  function cardHtml(i) {
    var name = String(V(i, 'name')), dp2 = X.isDp2Only(i), type = V(i, 'type'), spt = V(i, 'edp2_fu_sptype'), sv = V(i, 'edp2_fu_s');
    return '<a class="card smp-card" data-i="' + i + '" href="#/object/' + encodeURIComponent(name) + '"><span class="top"><span class="nm' + (dp2 ? ' id' : '') + '"><span class="pfx">' + esc(V(i, 'prefix') || '') + '</span>' + esc(name) + '</span>' +
      '<span class="pill outline" title="' + esc(X.fuTip(X.fuClass(i)) + (V(i, 'edp2_fu_why') ? ' Reason: ' + V(i, 'edp2_fu_why') + '.' : '')) + '">' + esc(X.fuName(X.fuClass(i))) + '</span></span>' +
      '<span class="fig"><span class="im" data-im="' + i + '"><span class="sk"></span></span><span class="lc" data-lc="' + i + '"><span class="sk"></span></span></span>' +
      '<span class="ft">' + zHtml(i) + (U.isNum(sv) ? '<span title="Typing score: SN Ia versus core collapse, passes above ' + (S.meta.followup.s_pass || 2.79) + '">S <b>' + U.fx(sv, 1) + '</b></span>' : '') +
      (U.isNum(V(i, 'edp2_salt_x1')) ? '<span>x1 <b>' + U.signed(V(i, 'edp2_salt_x1'), 1) + '</b></span><span>c <b>' + U.signed(V(i, 'edp2_salt_c'), 2) + '</b></span>' : '') +
      (type ? '<span class="ty">' + esc(type) + ' <span class="muted">TNS</span></span>' : '') +
      (V(i, 'edp2_fu_tmpl') ? '<span class="ty tm" title="A template without supernova light was built for ' + esc(String(V(i, 'edp2_fu_tmpl')).split('').join(', ')) + '; see Images on its page">SN-free template <b>' + esc(V(i, 'edp2_fu_tmpl')) + '</b></span>' : '') +
      (spt ? '<span class="ty" title="' + esc('Type from a spectrum: ' + X.txt('sptype_note')) + '">' + esc(spt) + ' <span class="zpriv">' + esc(X.txt('sptype_note').split(',')[0]) + '</span></span>' : '') + '</span></a>';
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
      el.innerHTML = lcSvg(o, V(i, 'edp2_salt_t0'), V(i, 'edp2_salt_z')) || '<span class="none">No light curve</span>';
      var im = $('#smp-grid [data-im="' + i + '"]');
      im.innerHTML = typeof o.im === 'string' && /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(o.im) ? '<img src="' + o.im + '" width="104" height="104" alt="DP2 deep coadd around the candidate"><i></i>' : '<span class="none">No stamp</span>';
      X.anim.watch(im, i, el, o);
    });
    if (done) G.loads[G.cur.level].then(function () {       // cards the shards did not hold
      U.$all('#smp-grid [data-lc]:not([data-done]), #smp-grid [data-im] .sk').forEach(function (el) {
        var box = el.hasAttribute('data-lc') ? el : el.parentNode, i = +(box.getAttribute('data-lc') || box.getAttribute('data-im'));
        if (!G.cards[String(V(i, 'name'))]) box.innerHTML = '<span class="none">Not loaded</span>';
      });
    });
  }
  // Light curve of one card (build/dp2_followup.py _gallery_item): nightly points and model per band, zero = no supernova light.
  // Ticks in rest-frame days from peak, as the day on the animation.
  function lcSvg(o, peak, z) {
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
      var px = x(pk + t * (1 + (U.isNum(z) ? z : 0)));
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
    return '<svg viewBox="0 0 ' + W + ' ' + Hh + '" aria-hidden="true" data-map="' + [x0, x1, mt, ph, lo, hi].map(function (v) { return +v.toPrecision(7); }).join(',') + '">' + out + '<circle class="now" r="4.5" display="none"/></svg>';
  }

  // ------------------------------------------------------------------ events and view
  function open(i) {
    remember();
    X.go('#/object/' + encodeURIComponent(V(i, 'name')));
  }
  // previous / next on the object page step through the gallery, and Back returns to the same place
  function remember() {
    G.y = window.scrollY;
    if (X.setList) X.setList(query(G.cur, G.sort), { href: '#/samples/' + encodeURIComponent(G.cur.key), label: (X.oneSample() ? 'DP2 sample · ' : 'Samples · ') + nameOf(G.cur) });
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

  X.samples = { resolve: function (a) { if (!G.built) build(); return resolve(a); }, query: query, lcSvg: lcSvg, card: cardHtml, state: G, tab: tabHtml, sky: sky };   // for build/test_followup_ui.js
  X.views.home = {
    show: function (arg, prev) {
      if (!X.hasSamples()) { X.tnsHome.show(); return false; }
      document.title = (X.oneSample() ? 'DP2 sample' : 'DP2 samples') + ' · TNS EDP2 Explorer';
      if (!G.built) build();
      if (!$('#smp-tabs')) render();
      var s = resolve(arg), same = G.cur && G.cur.key === s.key;
      if (!same) { G.cur = s; G.page = 0; G.y = null; panel(); if (G.mounted) sky.refresh(); else { G.mounted = true; sky.mount(); } }
      sky.resize();
      if (same && prev === 'object' && G.y != null) { window.scrollTo(0, G.y); return true; }     // the router must not scroll to the top
      return false;
    },
    onTheme: function () { if (!X.hasSamples()) X.tnsHome.onTheme(); else if (G.cur) { panel(); sky.onTheme(); } }
  };
})();
