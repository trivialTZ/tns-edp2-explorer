/* TNS x EDP2 Explorer — shared sky map (Plotly scattergeo, Mollweide) for Home, the TNS page and Explore, and the
 * filterable card around it on the first two. */
(function () {
  'use strict';
  var X = window.TNSXApp, S = X.S, U = X.U, K = X.K;
  var esc = U.esc, gp = null;

  function lonOf(ra) { return ((-ra % 360) + 540) % 360 - 180; }   // RA 0h at centre, east to the left
  function galacticPlane() {
    if (gp) return gp;
    var r = Math.PI / 180, raG = 192.85948 * r, decG = 27.12825 * r, lN = 122.93192 * r, lon = [], lat = [], prev = null;
    for (var l = 0; l <= 360; l += 2) {
      var dl = lN - l * r;
      var dec = Math.asin(Math.cos(decG) * Math.cos(dl));
      var ra = raG + Math.atan2(Math.sin(dl), -Math.sin(decG) * Math.cos(dl));
      var lo = lonOf((ra / r + 360) % 360);
      if (prev !== null && Math.abs(lo - prev) > 180) { lon.push(null); lat.push(null); }
      lon.push(lo); lat.push(dec / r); prev = lo;
    }
    gp = { lon: lon, lat: lat };
    return gp;
  }
  function hoverHtml(i) {
    var t = U.V(i, 'type'), db = U.V(i, 'debass'), rg = U.V(i, 'region');
    var pts = S.srcKeys.filter(function (s) { return U.V(i, 'n_' + s) > 0; }).map(function (s) { return U.srcShort(s); });
    var tags = [];
    if (rg && rg !== 'WFD') tags.push(U.regionLabel(rg));
    if (db) tags.push('DEBASS · ' + (X.K.DEBASS_LABEL[db] || db));
    return '<div class="hc-t"><span class="pfx">' + esc(U.V(i, 'prefix') || '') + '</span>' + esc(U.V(i, 'name')) + '</div>' +
      '<div class="hc-r">' + (t ? esc(t) + ' · ' : '') + esc(U.niceDate(U.V(i, 'disc_mjd'))) + '</div>' +
      (tags.length ? '<div class="hc-r">' + esc(tags.join(' · ')) + '</div>' : '') +
      '<div class="hc-m">' + (pts.length ? esc(pts.join(' · ')) : 'no photometry') + '</div>';
  }

  // Draw catalogue rows on `el` in layers, bottom to top:
  //   [{idx: [row indices], dot: CSS colour token, size: px, opacity}]
  // Hovering a dot shows the transient; clicking opens it.
  X.skyMap = function (el, layers, onOpen) {
    if (!el || !window.Plotly) return;
    var sk = el.querySelector(':scope > .sk');
    if (sk) sk.remove();
    var jra = S.C.ra, jdec = S.C.dec;
    var line = U.cssVar('--line'), strong = U.cssVar('--line-strong'), muted = U.cssVar('--muted');
    var g = galacticPlane(), labLon = [], labLat = [], labTxt = [];
    [0, 4, 8, 16, 20].forEach(function (h) { labLon.push(lonOf(h * 15)); labLat.push(3); labTxt.push(h + 'h'); });
    [-60, -30, 30, 60].forEach(function (d) { labLon.push(4); labLat.push(d); labTxt.push((d > 0 ? '+' : '−') + Math.abs(d) + '°'); });
    var traces = [
      { type: 'scattergeo', mode: 'lines', lon: g.lon, lat: g.lat, line: { color: muted, width: 1, dash: 'dot' }, hoverinfo: 'skip', connectgaps: false },
      { type: 'scattergeo', mode: 'text', lon: labLon, lat: labLat, text: labTxt, textfont: { family: 'Inter, sans-serif', size: 10, color: muted }, hoverinfo: 'skip', textposition: 'middle right' }
    ];
    layers.forEach(function (L) {
      var n = L.idx.length, lon = new Array(n), lat = new Array(n);
      for (var k = 0; k < n; k++) { var r = S.rows[L.idx[k]]; lon[k] = lonOf(r[jra]); lat[k] = r[jdec]; }
      traces.push({ type: 'scattergeo', mode: 'markers', lon: lon, lat: lat, customdata: L.idx, hoverinfo: 'none',
        marker: { size: L.size, color: U.cssVar(L.dot), opacity: L.opacity, line: { width: 0 } } });
    });
    var layout = {
      margin: { l: 0, r: 0, t: 0, b: 0 }, paper_bgcolor: 'rgba(0,0,0,0)', showlegend: false, dragmode: false,
      geo: { projection: { type: 'mollweide' }, bgcolor: 'rgba(0,0,0,0)', showland: false, showcoastlines: false, showocean: false,
        showlakes: false, showrivers: false, showcountries: false, showsubunits: false, showframe: true, framecolor: strong, framewidth: 1,
        lonaxis: { showgrid: true, gridcolor: line, gridwidth: 1, dtick: 30 }, lataxis: { showgrid: true, gridcolor: line, gridwidth: 1, dtick: 30 } },
      font: { family: 'Inter, sans-serif' }
    };
    window.Plotly.react(el, traces, layout, { displayModeBar: false, responsive: true, scrollZoom: false });
    if (el.getAttribute('data-sky-wired')) return;
    el.setAttribute('data-sky-wired', '1');
    el.on('plotly_hover', function (ev) {
      var p = ev.points && ev.points[0];
      if (!p || p.customdata == null) return;
      U.hover.show(hoverHtml(p.customdata), ev.event.clientX, ev.event.clientY);
      el.style.cursor = 'pointer';
    });
    el.on('plotly_unhover', function () { U.hover.hide(); el.style.cursor = ''; });
    el.on('plotly_click', function (ev) {
      var p = ev.points && ev.points[0];
      if (!p || p.customdata == null) return;
      if (onOpen) onOpen();
      X.go('#/object/' + encodeURIComponent(U.V(p.customdata, 'name')));
    });
  };
  // Marker size for the highlighted layer: small selections get bigger dots so they stand out.
  X.skySize = function (n) { return n < 60 ? 7.5 : n < 400 ? 5.6 : 4.4; };

  // ------------------------------------------------------------------ the sky card: survey region + "has" chips
  var REGIONS = [['', 'All'], ['WFD', 'WFD'], ['DDF', 'DDF']];
  function hasData(i) {
    for (var a = 0; a < S.srcKeys.length; a++) if (U.V(i, 'n_' + S.srcKeys[a]) > 0) return true;
    return false;
  }
  var defs = null;
  function skyDefs() {
    if (defs) return defs;
    var d = [], team = S.isPrivate, offer = !S.isPrivate && !!S.meta.team_access;
    var ek = S.srcKeys.filter(function (k) { return /^edp2_/.test(k); });
    if (U.has('alert_ids')) d.push({ id: 'rid', label: 'Rubin alert diaObjectId', test: function (i) { return X.hasRid(i, 'alert'); }, p: [['rid', 'yes']] });
    // A per-object flag, not an outline: the map never draws the dp2.CoaddPatches polygons
    var coaddTip = 'TNS transients whose position lies inside a DP2 deep-coadd patch (dp2.CoaddPatches). ' +
      'The map shows these transients, not the patch outlines, so patches with no TNS transient stay empty. DP2-only candidates carry no coadd flag.';
    if (team && U.has('edp2_coadd')) d.push({ id: 'coadd', label: 'Inside EDP2 deep coadd', tip: coaddTip, priv: true, test: function (i) { return U.V(i, 'edp2_coadd') === true; }, p: [['ecov', '1']] });
    else if (offer) d.push({ id: 'coadd', label: 'Inside EDP2 deep coadd', locked: true });
    if (team && U.has('edp2_id')) d.push({ id: 'dp2', label: 'DP2 diaObjectId', priv: true, test: X.F.isMatched, p: [['em', '1']] });
    else if (offer) d.push({ id: 'dp2', label: 'DP2 diaObjectId', locked: true });
    if (team && ek.length) {
      d.push({ id: 'edp2', label: 'EDP2 photometry', priv: true, test: function (i) { return ek.some(function (k) { return U.V(i, 'n_' + k) > 0; }); },
        p: ek.map(function (k) { return ['src', k]; }).concat([['srcmode', 'any']]) });
    } else if (offer) d.push({ id: 'edp2', label: 'EDP2 photometry', locked: true });
    if (team && U.has('edp2_salt')) d.push({ id: 'salt', label: 'DP2 SALT candidates', priv: true, test: function (i) { return !!X.saltTier(i); },
      p: [['salt', 'broad']] });
    if (team && U.has('edp2_salt')) {
      // SALT tiers are nested (choosing good gives strict + good); TNS / not-TNS splits the candidates by whether the site's TNS list has them
      d.push({ id: 'saltS', label: 'SALT strict', priv: true, test: function (i) { return X.saltTier(i) === 'strict'; }, p: [['salt', 'strict']] },
        { id: 'saltG', label: 'SALT good or better', priv: true, test: function (i) { var t = X.saltTier(i); return t === 'strict' || t === 'good'; }, p: [['salt', 'good']] },
        { id: 'tns', label: 'In the TNS list', priv: true, test: function (i) { return !X.isDp2Only(i); },
          p: X.F.tnsPrefixes.map(function (v) { return ['pre', v]; }) },
        { id: 'notns', label: 'Not in TNS (DP2 only)', priv: true, test: X.isDp2Only, p: [['pre', 'DP2']] });
    }
    if (team && U.has('edp2_fu')) {
      // DP2 samples: gold, and the three samples together (the list also holds events outside them)
      var fuP = function (ls) { return [].concat.apply([], ls.map(function (l) { return ((X.F.fuByLevel || {})[l] || []).map(function (c) { return ['fu', c]; }); })); };
      d.push({ id: 'fuG', label: 'DP2 gold sample', priv: true, test: function (i) { return X.fuLevel(X.fuClass(i)) === 'gold'; }, p: fuP(['gold']) },
        { id: 'fu', label: 'All three DP2 samples', priv: true, test: function (i) { return K.FU_SAMPLES.indexOf(X.fuLevel(X.fuClass(i))) >= 0; }, p: fuP(K.FU_SAMPLES) });
      if (X.oneSample()) d.pop();
    }
    if (U.has('debass')) d.push({ id: 'debass', label: 'DEBASS target', test: function (i) { return !!U.V(i, 'debass'); }, p: [['debass', 'FINISHED'], ['debass', 'YES']] });
    d.push({ id: 'ia', label: 'SN Ia', test: function (i) { return U.classGroup(U.V(i, 'type')) === 'Ia'; }, p: [['cg', 'Ia']] });
    d.push({ id: 'lc', label: 'Lightcurve data', test: hasData, p: S.srcKeys.map(function (k) { return ['src', k]; }).concat([['srcmode', 'any']]) });
    defs = d;
    return d;
  }
  function isWfd(i) { return (U.V(i, 'region') || 'WFD') === 'WFD'; }

  // "The sky" card: survey region (all / WFD / DDF), "has" chips that AND together, legend and map. The TNS page and the
  // DP2 samples page each hold one. Chips map onto Explore facets, so "Open in Explore" carries the selection over.
  //   o.id     id of the map element; o.extra() -> more chips, listed first; o.onOpen() runs before a dot opens its object
  X.skyPanel = function (o) {
    var P = { reg: '', on: {}, drawn: false };
    function el(sel) { return document.querySelector('#' + o.id + '-card ' + sel); }
    function all(sel) { return U.$all('#' + o.id + '-card ' + sel); }
    function chips() { return (o.extra ? o.extra() : []).concat(skyDefs()); }
    // One pass: the selection, and what each chip and region option would give if chosen.
    function evaluate() {
      var ds = chips().filter(function (d) { return !d.locked; });
      var on = ds.filter(function (d) { return P.on[d.id]; }), reg = U.has('region') ? P.reg : '';
      var sel = [], other = [], chipN = {}, regN = { '': 0, WFD: 0, DDF: 0 };
      ds.forEach(function (d) { chipN[d.id] = 0; });
      for (var i = 0; i < S.N; i++) {
        var ok = true;
        for (var a = 0; a < on.length && ok; a++) ok = on[a].test(i);
        var w = isWfd(i), inReg = !reg || (reg === 'WFD') === w;
        if (ok) {
          regN['']++; regN[w ? 'WFD' : 'DDF']++;
          if (inReg) for (var b = 0; b < ds.length; b++) if (P.on[ds[b].id] || ds[b].test(i)) chipN[ds[b].id]++;
        }
        if (ok && inReg) sel.push(i); else other.push(i);
      }
      return { sel: sel, other: other, chipN: chipN, regN: regN, active: on.length > 0 || !!reg };
    }
    function link() {
      var p = new URLSearchParams(), on = chips().filter(function (d) { return P.on[d.id] && !d.locked; });
      var edp2 = on.some(function (d) { return d.id === 'edp2'; });   // EDP2 photometry already implies lightcurve data
      var has = function (d, k) { return d.p.some(function (kv) { return kv[0] === k; }); };
      on.forEach(function (d) {
        if (d.id === 'lc' && edp2) return;
        d.p.forEach(function (kv) {
          if (kv[0] === 'srcmode' && p.has('srcmode')) return;
          // values of one facet add up in Explore, while chips AND: keep the classes every list chip allows
          if (kv[0] === 'fu' && !on.every(function (e) { return !has(e, 'fu') || e.p.some(function (x) { return x[0] === 'fu' && x[1] === kv[1]; }); })) return;
          if (kv[0] === 'fu' && p.getAll('fu').indexOf(kv[1]) >= 0) return;
          if (kv[0] === 'salt' && on.some(function (e) { return e.id === 'saltS' && e !== d || e.id === 'saltG' && d.id === 'salt'; })) return;   // nested tiers: the narrowest
          p.append(kv[0], kv[1]);
        });
      });
      if (P.reg === 'WFD') p.append('reg', 'WFD');
      else if (P.reg === 'DDF') (X.F.ddfFields || []).forEach(function (f) { p.append('reg', f); });
      return '#/explore?' + p.toString();
    }
    function tools() {
      var h = '';
      if (U.has('region')) {
        h += '<span class="seg sm" role="radiogroup" aria-label="Survey region">' + REGIONS.map(function (r) {
          return '<label title="' + (r[0] === 'DDF' ? 'LSST Deep Drilling Fields: ' + esc((X.F.ddfFields || []).join(', ')) : r[0] === 'WFD' ? 'Outside the Deep Drilling Fields' : 'Every region') + '">' +
            '<input type="radio" name="' + o.id + '-reg" value="' + r[0] + '"' + (P.reg === r[0] ? ' checked' : '') + '><span>' + r[1] +
            '<b class="n" data-regn="' + (r[0] || 'all') + '"></b></span></label>';
        }).join('') + '</span>';
      }
      h += '<span class="tchips" role="group" aria-label="Only transients with">' + chips().map(function (d) {
        if (d.locked) return '<button type="button" class="tchip locked" data-sky-lock title="Unlock team access to filter by Rubin DP2 data">' + U.icon('lock', 2) + esc(d.label) + '</button>';
        return '<button type="button" class="tchip' + (d.priv ? ' priv' : '') + '" data-sky="' + d.id + '"' + (d.tip ? ' title="' + esc(d.tip) + '"' : '') + ' aria-pressed="' + (P.on[d.id] ? 'true' : 'false') + '">' +
          esc(d.label) + '<span class="n"></span></button>';
      }).join('') + '</span>';
      el('.sky-tools').innerHTML = h;
    }
    function draw() {
      var ev = evaluate(), legend, layers;
      all('[data-sky]').forEach(function (b) {
        var n = ev.chipN[b.getAttribute('data-sky')] || 0;
        b.querySelector('.n').textContent = U.fint(n);
        b.classList.toggle('zero', !n && b.getAttribute('aria-pressed') !== 'true');
      });
      all('[data-regn]').forEach(function (b) { var k = b.getAttribute('data-regn'); b.textContent = U.fint(ev.regN[k === 'all' ? '' : k]); });
      if (ev.active) {
        legend = '<span class="li"><span class="dot" style="background:var(--dot-data)"></span>Selected · ' + U.fint(ev.sel.length) + '</span>' +
          '<span class="li"><span class="dot" style="background:var(--dot-none)"></span>Other transients · ' + U.fint(ev.other.length) + '</span>' +
          (ev.sel.length ? '<a class="li go" href="' + esc(link()) + '">Open ' + U.fint(ev.sel.length) + ' in Explore' + U.icon('arrow', 2) + '</a>' : '') +
          '<button type="button" class="linkbtn" data-sky-clear>Clear</button>' +
          (P.on.coadd ? '<span class="muted" style="font-size:12px">Coadd: transients inside DP2 deep-coadd patches, not the patch outlines</span>' : '');
        layers = [{ idx: ev.other, dot: '--dot-none', size: 3.2, opacity: 0.9 }, { idx: ev.sel, dot: '--dot-data', size: X.skySize(ev.sel.length), opacity: 0.92 }];
      } else {
        var yes = [], no = [];
        for (var i = 0; i < S.N; i++) (hasData(i) ? yes : no).push(i);
        legend = '<span class="li"><span class="dot" style="background:var(--dot-data)"></span>With lightcurve data · ' + U.fint(yes.length) + '</span>' +
          '<span class="li"><span class="dot" style="background:var(--dot-none)"></span>No photometry in this build · ' + U.fint(no.length) + '</span>';
        layers = [{ idx: no, dot: '--dot-none', size: 3.4, opacity: 0.95 }, { idx: yes, dot: '--dot-data', size: 4.4, opacity: 0.9 }];
      }
      el('.legend').innerHTML = legend;
      if (!window.Plotly) return;
      X.skyMap(el('.skymap'), layers, o.onOpen);
      P.drawn = true;
    }
    function wire() {
      el('.sky-tools').addEventListener('change', function (e) { if (e.target.name === o.id + '-reg') { P.reg = e.target.value; draw(); } });
      el('.sky-tools').addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b) return;
        if (b.hasAttribute('data-sky-lock')) { if (X.team && X.team.openDialog) X.team.openDialog(); return; }
        var id = b.getAttribute('data-sky');
        if (P.on[id]) delete P.on[id]; else P.on[id] = true;
        b.setAttribute('aria-pressed', P.on[id] ? 'true' : 'false');
        draw();
      });
      el('.legend').addEventListener('click', function (e) {
        if (!e.target.closest('[data-sky-clear]')) return;
        P.reg = ''; P.on = {};
        tools(); draw();
      });
    }
    P.html = function () {
      return '<section class="section" id="' + o.id + '-card" aria-labelledby="' + o.id + '-h"><div class="section-head"><h2 id="' + o.id + '-h">The sky</h2>' +
        '<p>Every transient on a Mollweide projection of the celestial sphere, east to the left. Narrow it by survey region or by what an object has; click a dot to open its lightcurve.</p></div>' +
        '<div class="card map-card"><div class="sky-tools"></div>' +
        '<div class="map-head"><div class="legend"></div><span class="muted" style="font-size:12px">RA 0h at centre · dotted line: Galactic plane</span></div>' +
        '<div class="skymap" id="' + o.id + '" role="img" aria-label="Sky map of transients"><div class="sk"></div></div></div></section>';
    };
    P.refresh = function () { tools(); draw(); };                  // the extra chips changed
    P.mount = function () {
      wire(); P.refresh();
      X.ensurePlotly().then(draw).catch(function () {
        if (el('.skymap')) el('.skymap').innerHTML = '<div class="lc-msg">The sky map needs Plotly from cdn.jsdelivr.net, which did not load.</div>';
      });
    };
    P.resize = function () { if (window.Plotly && P.drawn) window.Plotly.Plots.resize(el('.skymap')); };
    P.onTheme = function () { if (P.drawn) draw(); };
    P.chips = chips; P.evaluate = evaluate; P.link = link;         // for build/test_followup_ui.js
    return P;
  };
})();
